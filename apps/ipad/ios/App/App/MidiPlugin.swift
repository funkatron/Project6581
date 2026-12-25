import Foundation
import Capacitor
import CoreAudioKit
import CoreMIDI
import UIKit

/// Core MIDI for the page. An iPad web view has no Web MIDI, so `src/platform/ipad-midi.js`
/// builds `navigator.requestMIDIAccess` on top of this plugin (`Capacitor.Plugins.Midi`).
///
/// Methods:
///   open({sysex})     starts Core MIDI once, connects every source, resolves {inputs, outputs}
///   now()             resolves {t}: the host clock in milliseconds, the clock message times use
///   send({id, data})  sends whole MIDI 1.0 messages, sysex included, to the destination with
///                     that unique ID, at once. No result: a failure is logged
///   showBluetooth({title})  shows the system's Bluetooth MIDI devices sheet; resolves once it
///                     is on screen. A device paired there becomes an ordinary source
///
/// The app also has a virtual port: a Core MIDI destination named "Project6581" that other
/// apps on the iPad can send to. The page sees it as one more input, marked `virtual: true`.
/// Events:
///   midiMessage  {id, messages: [{t, d}]}  messages from the source with that unique ID
///   portsChanged {inputs, outputs}         the port lists after a device came or went
@objc(MidiPlugin)
public class MidiPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MidiPlugin"
    public let jsName = "Midi"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "now", returnType: CAPPluginReturnPromise),
        // No promise: pad lights follow the sequencer, and a result per message would be waste.
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnNone),
        CAPPluginMethod(name: "showBluetooth", returnType: CAPPluginReturnPromise)
    ]

    private static let clientName = "Project6581"
    private static let inputPortName = "in"
    private static let outputPortName = "out"
    /// The name other apps show for the virtual port.
    private static let virtualPortName = "Project6581"
    /// Where the virtual port's unique ID is kept between launches (UserDefaults).
    private static let virtualPortIDKey = "midi.virtualPortUniqueID"
    private static let messageEvent = "midiMessage"
    private static let portsEvent = "portsChanged"
    private static let millisecondsPerNanosecond = 1.0 / 1_000_000.0
    /// Where `words` starts in a MIDIEventPacket: after the 8-byte time stamp and 4-byte count.
    private static let wordsOffset = MemoryLayout<MIDIEventPacket>.offset(of: \MIDIEventPacket.words) ?? 12
    /// The most words one MIDIEventPacket holds.
    private static let maximumWords = 64

    /// Mach host ticks to nanoseconds.
    private static let timebase: mach_timebase_info_data_t = {
        var info = mach_timebase_info_data_t()
        mach_timebase_info(&info)
        return info
    }()

    /// Guards the Core MIDI state below. Core MIDI calls back on its own threads.
    private let queue = DispatchQueue(label: "com.funkatron.project6581.midi")
    private var client = MIDIClientRef()
    private var inputPort = MIDIPortRef()
    private var outputPort = MIDIPortRef()
    /// True once the page has opened MIDI with sysex. Until then a sysex send is refused.
    private var sysexAllowed = false
    /// Sources this port is connected to, by unique ID.
    private var connectedSources: [MIDIUniqueID: MIDIEndpointRef] = [:]
    /// One decoder per source, so a sysex message split over packets is joined. Used only inside
    /// the receive block, which Core MIDI calls for one event list at a time.
    private var decoders: [MIDIUniqueID: MidiBytes.Decoder] = [:]
    /// The virtual port other apps send to, and its unique ID. 0 until it exists.
    private var virtualPort = MIDIEndpointRef()
    private var virtualPortID: MIDIUniqueID = 0
    /// The virtual port's own decoder, apart from `decoders`: its block may not run on the same
    /// thread as the input port's block, and a dictionary must not change on two threads at once.
    private var virtualPortDecoder = MidiBytes.Decoder()

    // MARK: - Methods the page calls

    @objc func open(_ call: CAPPluginCall) {
        let wantsSysex = call.getBool("sysex", false)
        queue.async {
            if let failure = self.startIfNeeded() {
                call.reject(failure)
                return
            }
            if wantsSysex { self.sysexAllowed = true }
            self.connectSources()
            call.resolve(self.portLists())
        }
    }

    @objc func now(_ call: CAPPluginCall) {
        call.resolve(["t": MidiPlugin.hostTimeMs(mach_absolute_time())])
    }

    @objc func send(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let values = call.getArray("data") else {
            CAPLog.print("MIDI send: needs an id and data.")
            return
        }
        var bytes: [UInt8] = []
        for value in values {
            guard let number = value as? NSNumber, (0...255).contains(number.intValue) else {
                CAPLog.print("MIDI send: data must be bytes.")
                return
            }
            bytes.append(number.uint8Value)
        }
        queue.async {
            if let failure = self.send(bytes, toDestinationWithID: id) {
                CAPLog.print("MIDI send: \(failure)")
            }
        }
    }

    @objc func showBluetooth(_ call: CAPPluginCall) {
        let title = call.getString("title")
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("The app has no window to show Bluetooth devices in.")
                return
            }
            guard presenter.presentedViewController == nil else {
                call.resolve()
                return
            }
            // The system's own list of Bluetooth MIDI devices. It scans, pairs and connects; a
            // connected device then appears as a Core MIDI source like any other.
            let devices = CABTMIDICentralViewController()
            devices.title = title
            devices.navigationItem.rightBarButtonItem = UIBarButtonItem(
                barButtonSystemItem: .done, target: self, action: #selector(self.closeBluetooth))
            let navigation = UINavigationController(rootViewController: devices)
            navigation.modalPresentationStyle = .formSheet
            presenter.present(navigation, animated: true) { call.resolve() }
        }
    }

    @objc private func closeBluetooth() {
        bridge?.viewController?.dismiss(animated: true)
    }

    // MARK: - Core MIDI

    /// Sends whole MIDI 1.0 messages to one destination now. Returns what failed, or nil.
    /// Runs on `queue`, so messages leave in the order the page sent them.
    private func send(_ bytes: [UInt8], toDestinationWithID id: String) -> String? {
        guard outputPort != 0 else { return "MIDI is not open." }
        if MidiBytes.containsSysex(bytes) && !sysexAllowed { return "sysex was not asked for when MIDI was opened." }
        guard let words = MidiBytes.words(fromBytes: bytes) else { return "the data is not whole MIDI messages." }
        guard let endpoint = findDestination(withID: id) else { return "no output has the ID \(id)." }
        let port = outputPort
        let listSize = MemoryLayout<MIDIEventList>.size
        var list = MIDIEventList()
        // One Core MIDI packet holds 64 words, so a long sysex goes out as several lists in order.
        for chunk in MidiBytes.chunks(ofWords: words, limit: MidiPlugin.maximumWords) {
            let status: OSStatus = withUnsafeMutablePointer(to: &list) { listPointer in
                let packet = MIDIEventListInit(listPointer, ._1_0)
                // Time 0 means now.
                _ = MIDIEventListAdd(listPointer, numericCast(listSize), packet, 0, numericCast(chunk.count), chunk)
                return MIDISendEventList(port, endpoint, listPointer)
            }
            guard status == noErr else { return "MIDISendEventList \(status)." }
        }
        return nil
    }

    private func findDestination(withID id: String) -> MIDIEndpointRef? {
        for index in 0..<MIDIGetNumberOfDestinations() {
            let endpoint = MIDIGetDestination(index)
            // Never the app's own virtual port: what it receives comes back in as input.
            if endpoint != 0 && !isVirtualPort(endpoint) && String(MidiPlugin.uniqueID(of: endpoint)) == id { return endpoint }
        }
        return nil
    }

    /// Creates the client and its two ports the first time. Returns what failed, or nil.
    private func startIfNeeded() -> String? {
        guard client == 0 else { return nil }
        var newClient = MIDIClientRef()
        var status = MIDIClientCreateWithBlock(MidiPlugin.clientName as CFString, &newClient) { [weak self] notification in
            guard notification.pointee.messageID == .msgSetupChanged else { return }
            self?.queue.async { self?.setupChanged() }
        }
        guard status == noErr else { return "Core MIDI could not start (MIDIClientCreateWithBlock \(status))." }
        var newPort = MIDIPortRef()
        status = MIDIInputPortCreateWithProtocol(newClient, MidiPlugin.inputPortName as CFString, ._1_0, &newPort) { [weak self] eventList, sourceRefCon in
            self?.received(eventList, sourceRefCon)
        }
        guard status == noErr else {
            MIDIClientDispose(newClient)
            return "Core MIDI could not open an input port (MIDIInputPortCreateWithProtocol \(status))."
        }
        var newOutputPort = MIDIPortRef()
        status = MIDIOutputPortCreate(newClient, MidiPlugin.outputPortName as CFString, &newOutputPort)
        guard status == noErr else {
            MIDIClientDispose(newClient)
            return "Core MIDI could not open an output port (MIDIOutputPortCreate \(status))."
        }
        client = newClient
        inputPort = newPort
        outputPort = newOutputPort
        createVirtualPort()
        return nil
    }

    /// Creates the destination other apps on the iPad can send to. MIDI works without it, so a
    /// failure is only logged. Runs on `queue`, after `client` is set.
    private func createVirtualPort() {
        var endpoint = MIDIEndpointRef()
        let status = MIDIDestinationCreateWithProtocol(client, MidiPlugin.virtualPortName as CFString, ._1_0, &endpoint) { [weak self] eventList, _ in
            self?.receivedOnVirtualPort(eventList)
        }
        guard status == noErr else {
            CAPLog.print("MIDI: no virtual port (MIDIDestinationCreateWithProtocol \(status)).")
            return
        }
        // Core MIDI gives a new endpoint a new unique ID. The page remembers ports by ID, so
        // ask for last launch's ID back. If another endpoint has taken it, the new one stays.
        let defaults = UserDefaults.standard
        if let saved = defaults.object(forKey: MidiPlugin.virtualPortIDKey) as? Int, let savedID = MIDIUniqueID(exactly: saved) {
            MIDIObjectSetIntegerProperty(endpoint, kMIDIPropertyUniqueID, savedID)
        }
        virtualPortID = MidiPlugin.uniqueID(of: endpoint)
        defaults.set(Int(virtualPortID), forKey: MidiPlugin.virtualPortIDKey)
        virtualPort = endpoint
    }

    private func isVirtualPort(_ endpoint: MIDIEndpointRef) -> Bool {
        return virtualPort != 0 && (endpoint == virtualPort || MidiPlugin.uniqueID(of: endpoint) == virtualPortID)
    }

    /// Connects sources that are new and forgets ones that have gone. Runs on `queue`.
    private func connectSources() {
        var present: [MIDIUniqueID: MIDIEndpointRef] = [:]
        for index in 0..<MIDIGetNumberOfSources() {
            let source = MIDIGetSource(index)
            guard source != 0 else { continue }
            let id = MidiPlugin.uniqueID(of: source)
            present[id] = source
            guard connectedSources[id] != source else { continue }
            // The unique ID rides along as the connection's reference value, so the receive
            // block knows the source without looking anything up.
            let refCon = UnsafeMutableRawPointer(bitPattern: Int(id))
            if MIDIPortConnectSource(inputPort, source, refCon) == noErr {
                connectedSources[id] = source
            }
        }
        connectedSources = connectedSources.filter { present[$0.key] == $0.value }
    }

    /// A device came or went. Runs on `queue`.
    private func setupChanged() {
        connectSources()
        let lists = portLists()
        DispatchQueue.main.async { [weak self] in
            self?.notifyListeners(MidiPlugin.portsEvent, data: lists)
        }
    }

    /// Core MIDI's receive block: one event list from one source, on a Core MIDI thread.
    private func received(_ eventList: UnsafePointer<MIDIEventList>, _ sourceRefCon: UnsafeMutableRawPointer?) {
        let id = MIDIUniqueID(truncatingIfNeeded: Int(bitPattern: sourceRefCon))
        let messages = MidiPlugin.messages(in: eventList, decoder: &decoders[id, default: MidiBytes.Decoder()])
        deliver(messages, fromPortWithID: id)
    }

    /// The virtual port's receive block: one event list from another app, on a Core MIDI thread.
    private func receivedOnVirtualPort(_ eventList: UnsafePointer<MIDIEventList>) {
        let messages = MidiPlugin.messages(in: eventList, decoder: &virtualPortDecoder)
        deliver(messages, fromPortWithID: virtualPortID)
    }

    /// The MIDI 1.0 messages in one event list, each with its time stamp, as the page takes them.
    private static func messages(in eventList: UnsafePointer<MIDIEventList>, decoder: inout MidiBytes.Decoder) -> [[String: Any]] {
        var messages: [[String: Any]] = []
        for packet in eventList.unsafeSequence() {
            let count = min(Int(packet.pointee.wordCount), maximumWords)
            let time = hostTimeMs(packet.pointee.timeStamp)
            // Read only the words the packet says it has: packets in a list are packed end to end.
            let first = UnsafeRawPointer(packet).advanced(by: wordsOffset).assumingMemoryBound(to: UInt32.self)
            let words = Array(UnsafeBufferPointer(start: first, count: count))
            for bytes in decoder.messages(fromWords: words) {
                messages.append(["t": time, "d": bytes.map { Int($0) }])
            }
        }
        return messages
    }

    private func deliver(_ messages: [[String: Any]], fromPortWithID id: MIDIUniqueID) {
        guard !messages.isEmpty else { return }
        let data: [String: Any] = ["id": String(id), "messages": messages]
        // Capacitor's listener table is not thread-safe, and it evaluates JavaScript on the main
        // queue anyway. The time stamps were taken before this hop, so it does not change them.
        DispatchQueue.main.async { [weak self] in
            self?.notifyListeners(MidiPlugin.messageEvent, data: data)
        }
    }

    // MARK: - Describing ports

    private func portLists() -> [String: Any] {
        var inputs: [[String: Any]] = []
        for index in 0..<MIDIGetNumberOfSources() {
            let source = MIDIGetSource(index)
            if source != 0 { inputs.append(MidiPlugin.describe(source)) }
        }
        // To the page the virtual port is an input: other apps send to it, the app listens.
        if virtualPort != 0 {
            var description = MidiPlugin.describe(virtualPort)
            description["virtual"] = true
            inputs.append(description)
        }
        var outputs: [[String: Any]] = []
        for index in 0..<MIDIGetNumberOfDestinations() {
            let destination = MIDIGetDestination(index)
            if destination != 0 && !isVirtualPort(destination) { outputs.append(MidiPlugin.describe(destination)) }
        }
        return ["inputs": inputs, "outputs": outputs]
    }

    private static func describe(_ endpoint: MIDIEndpointRef) -> [String: Any] {
        return [
            "id": String(uniqueID(of: endpoint)),
            "name": stringProperty(kMIDIPropertyDisplayName, of: endpoint),
            "manufacturer": stringProperty(kMIDIPropertyManufacturer, of: endpoint)
        ]
    }

    private static func uniqueID(of object: MIDIObjectRef) -> MIDIUniqueID {
        var id: MIDIUniqueID = 0
        MIDIObjectGetIntegerProperty(object, kMIDIPropertyUniqueID, &id)
        return id
    }

    private static func stringProperty(_ property: CFString, of object: MIDIObjectRef) -> String {
        var value: Unmanaged<CFString>?
        guard MIDIObjectGetStringProperty(object, property, &value) == noErr, let value = value else { return "" }
        return value.takeRetainedValue() as String
    }

    /// Mach host ticks as milliseconds. Core MIDI uses 0 to mean "now".
    private static func hostTimeMs(_ ticks: UInt64) -> Double {
        let hostTicks = ticks == 0 ? mach_absolute_time() : ticks
        let nanoseconds = Double(hostTicks) * Double(timebase.numer) / Double(timebase.denom)
        return nanoseconds * millisecondsPerNanosecond
    }
}
