import Foundation
import Capacitor
import CoreMIDI

/// Core MIDI for the page. An iPad web view has no Web MIDI, so `src/platform/ipad-midi.js`
/// builds `navigator.requestMIDIAccess` on top of this plugin (`Capacitor.Plugins.Midi`).
///
/// Methods:
///   open()  starts Core MIDI once, connects every source, resolves {inputs, outputs}
///   now()   resolves {t}: the host clock in milliseconds, the same clock message times use
/// Events:
///   midiMessage  {id, messages: [{t, d}]}  messages from the source with that unique ID
///   portsChanged {inputs, outputs}         the port lists after a device came or went
@objc(MidiPlugin)
public class MidiPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MidiPlugin"
    public let jsName = "Midi"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "now", returnType: CAPPluginReturnPromise)
    ]

    private static let clientName = "Project6581"
    private static let inputPortName = "in"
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
    /// Sources this port is connected to, by unique ID.
    private var connectedSources: [MIDIUniqueID: MIDIEndpointRef] = [:]

    // MARK: - Methods the page calls

    @objc func open(_ call: CAPPluginCall) {
        queue.async {
            if let failure = self.startIfNeeded() {
                call.reject(failure)
                return
            }
            self.connectSources()
            call.resolve(self.portLists())
        }
    }

    @objc func now(_ call: CAPPluginCall) {
        call.resolve(["t": MidiPlugin.hostTimeMs(mach_absolute_time())])
    }

    // MARK: - Core MIDI

    /// Creates the client and the input port the first time. Returns what failed, or nil.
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
        client = newClient
        inputPort = newPort
        return nil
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
        var messages: [[String: Any]] = []
        for packet in eventList.unsafeSequence() {
            let count = min(Int(packet.pointee.wordCount), MidiPlugin.maximumWords)
            let time = MidiPlugin.hostTimeMs(packet.pointee.timeStamp)
            // Read only the words the packet says it has: packets in a list are packed end to end.
            let first = UnsafeRawPointer(packet).advanced(by: MidiPlugin.wordsOffset).assumingMemoryBound(to: UInt32.self)
            let words = Array(UnsafeBufferPointer(start: first, count: count))
            for bytes in MidiBytes.bytes(fromWords: words) {
                messages.append(["t": time, "d": bytes.map { Int($0) }])
            }
        }
        guard !messages.isEmpty else { return }
        let data: [String: Any] = ["id": String(id), "messages": messages]
        // Capacitor's listener table is not thread-safe, and it evaluates JavaScript on the main
        // queue anyway. The time stamp was taken above, so this hop does not change it.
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
        var outputs: [[String: Any]] = []
        for index in 0..<MIDIGetNumberOfDestinations() {
            let destination = MIDIGetDestination(index)
            if destination != 0 { outputs.append(MidiPlugin.describe(destination)) }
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
