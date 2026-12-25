// Converts between MIDI 1.0 bytes, as Web MIDI uses them, and Universal MIDI Packet (UMP) words,
// as Core MIDI delivers them. Pure Swift: no Core MIDI, so it is tested with `swift test`.
//
// The message types a MIDI 1.0 device produces:
//   type 0x1  system common and real-time   0x1G SS D1 D2                    (1 word)
//   type 0x2  MIDI 1.0 channel voice        0x2G SS D1 D2                    (1 word)
//   type 0x3  sysex, up to 6 bytes a packet 0x3G FN B0 B1  B2 B3 B4 B5       (2 words)
// G is the group, SS the status byte. In a sysex packet F says whether it is a whole message (0),
// the start (1), a middle part (2) or the end (3), and N is how many of the six bytes are used.
// Sysex bytes in packets leave out the 0xF0 that starts a message and the 0xF7 that ends it.

enum MidiBytes {
    static let sysexStart: UInt8 = 0xF0
    static let sysexEnd: UInt8 = 0xF7
    /// The longest incoming sysex message kept, counting its 0xF0 and 0xF7. A longer one is dropped.
    static let maximumSysexBytes = 64 * 1024
    /// Sysex bytes carried by one packet.
    static let sysexBytesPerPacket = 6

    fileprivate static let systemType: UInt32 = 0x1
    fileprivate static let channelVoiceType: UInt32 = 0x2
    fileprivate static let sysexType: UInt32 = 0x3

    /// Which part of a sysex message a packet carries (the F in the layout above).
    fileprivate enum SysexPart: UInt32 {
        case whole = 0, start = 1, middle = 2, end = 3
    }

    /// How many 32-bit words a UMP of each message type (the top 4 bits) occupies.
    fileprivate static let wordsPerMessageType: [Int] = [1, 1, 1, 2, 2, 4, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4]

    /// The length in bytes of a MIDI 1.0 message with this status byte, or nil if the status is
    /// not one a fixed-length message can start with (a data byte, sysex, or a reserved status).
    static func messageLength(status: UInt8) -> Int? {
        switch status {
        case 0x80...0xBF, 0xE0...0xEF: return 3   // note off/on, poly pressure, control change, pitch bend
        case 0xC0...0xDF: return 2                // program change, channel pressure
        case 0xF1, 0xF3: return 2                 // time code quarter frame, song select
        case 0xF2: return 3                       // song position
        case 0xF6, 0xF8, 0xFA, 0xFB, 0xFC, 0xFE, 0xFF: return 1   // tune request and real-time
        default: return nil
        }
    }

    /// The MIDI 1.0 messages in one self-contained run of UMP words, one byte array per message.
    /// For a stream, where a sysex message may span several runs, keep a `Decoder` instead.
    static func bytes(fromWords words: [UInt32]) -> [[UInt8]] {
        var decoder = Decoder()
        return decoder.messages(fromWords: words)
    }

    /// The UMP words for a run of complete MIDI 1.0 messages: one word per fixed-length message,
    /// and two words for every six bytes of a sysex message.
    /// Returns nil if the bytes are not whole messages: running status, a stray data byte,
    /// a message cut short, a data byte above 0x7F, a sysex with no end, or a group above 15.
    static func words(fromBytes bytes: [UInt8], group: UInt8 = 0) -> [UInt32]? {
        guard group <= 0x0F else { return nil }
        var words: [UInt32] = []
        var index = 0
        while index < bytes.count {
            let status = bytes[index]
            if status == sysexStart {
                guard let end = bytes[index...].firstIndex(of: sysexEnd) else { return nil }
                let payload = Array(bytes[(index + 1)..<end])
                guard payload.allSatisfy({ $0 <= 0x7F }) else { return nil }
                words.append(contentsOf: sysexWords(payload: payload, group: group))
                index = end + 1
                continue
            }
            guard let length = messageLength(status: status), index + length <= bytes.count else { return nil }
            let data = bytes[(index + 1)..<(index + length)]
            guard data.allSatisfy({ $0 <= 0x7F }) else { return nil }
            let type = status >= 0xF0 ? systemType : channelVoiceType
            var word = (type << 28) | (UInt32(group) << 24) | (UInt32(status) << 16)
            if length > 1 { word |= UInt32(bytes[index + 1]) << 8 }
            if length > 2 { word |= UInt32(bytes[index + 2]) }
            words.append(word)
            index += length
        }
        return words
    }

    /// True if the bytes hold a sysex message. Web MIDI needs permission to send one.
    static func containsSysex(_ bytes: [UInt8]) -> Bool {
        return bytes.contains(sysexStart)
    }

    /// The packets for one sysex message, given its bytes between 0xF0 and 0xF7.
    static func sysexWords(payload: [UInt8], group: UInt8 = 0) -> [UInt32] {
        var words: [UInt32] = []
        var index = 0
        repeat {
            let count = min(sysexBytesPerPacket, payload.count - index)
            let isFirst = index == 0
            let isLast = index + count >= payload.count
            let part: SysexPart = isFirst ? (isLast ? .whole : .start) : (isLast ? .end : .middle)
            var packed: UInt64 = 0
            for offset in 0..<sysexBytesPerPacket {
                let byte: UInt8 = offset < count ? payload[index + offset] : 0
                packed = (packed << 8) | UInt64(byte)
            }
            let header = (sysexType << 28) | (UInt32(group) << 24) | (part.rawValue << 20) | (UInt32(count) << 16)
            words.append(header | UInt32(packed >> 32))
            words.append(UInt32(packed & 0xFFFF_FFFF))
            index += count
        } while index < payload.count
        return words
    }

    /// Splits words into runs of at most `limit` words without cutting a message in two, so each
    /// run fits one Core MIDI packet. A message longer than `limit` gets a run of its own.
    static func chunks(ofWords words: [UInt32], limit: Int) -> [[UInt32]] {
        var chunks: [[UInt32]] = []
        var current: [UInt32] = []
        var index = 0
        while index < words.count {
            let length = min(wordsPerMessageType[Int(words[index] >> 28)], words.count - index)
            if !current.isEmpty && current.count + length > limit {
                chunks.append(current)
                current = []
            }
            current.append(contentsOf: words[index..<(index + length)])
            index += length
        }
        if !current.isEmpty { chunks.append(current) }
        return chunks
    }

    /// Turns the UMP words from one source into MIDI 1.0 messages, joining a sysex message that
    /// arrives over several packets. Keep one per source.
    struct Decoder {
        /// The sysex message being collected, from its 0xF0 on; nil when none is under way.
        private var sysex: [UInt8]?

        init() {}

        /// The messages completed by these words, in order. Words of other message types are
        /// skipped, each by its full length.
        mutating func messages(fromWords words: [UInt32]) -> [[UInt8]] {
            var messages: [[UInt8]] = []
            var index = 0
            while index < words.count {
                let word = words[index]
                let type = word >> 28
                let length = MidiBytes.wordsPerMessageType[Int(type)]
                defer { index += length }
                guard index + length <= words.count else { break }
                if type == MidiBytes.sysexType {
                    if let message = sysexMessage(first: word, second: words[index + 1]) { messages.append(message) }
                    continue
                }
                guard type == MidiBytes.systemType || type == MidiBytes.channelVoiceType else { continue }
                let status = UInt8((word >> 16) & 0xFF)
                let isSystem = status >= 0xF0
                // A system status in a channel voice word, or the reverse, is malformed.
                guard isSystem == (type == MidiBytes.systemType),
                      let byteCount = MidiBytes.messageLength(status: status) else { continue }
                let data = [status, UInt8((word >> 8) & 0x7F), UInt8(word & 0x7F)]
                messages.append(Array(data.prefix(byteCount)))
            }
            return messages
        }

        /// Adds one sysex packet. Returns the whole message, 0xF0 to 0xF7, when this packet ends it.
        private mutating func sysexMessage(first: UInt32, second: UInt32) -> [UInt8]? {
            guard let part = SysexPart(rawValue: (first >> 20) & 0xF) else { return nil }
            let count = min(Int((first >> 16) & 0xF), MidiBytes.sysexBytesPerPacket)
            let packed = (UInt64(first & 0xFFFF) << 32) | UInt64(second)
            var bytes: [UInt8] = []
            for offset in 0..<count {
                let shift = UInt64(8 * (MidiBytes.sysexBytesPerPacket - 1 - offset))
                bytes.append(UInt8((packed >> shift) & 0x7F))
            }
            switch part {
            case .whole:
                sysex = nil
                return [MidiBytes.sysexStart] + bytes + [MidiBytes.sysexEnd]
            case .start:
                sysex = [MidiBytes.sysexStart] + bytes
                return nil
            case .middle, .end:
                // No start seen, or the message was dropped for its length: ignore the rest of it.
                guard var collected = sysex else { return nil }
                collected.append(contentsOf: bytes)
                let finalCount = collected.count + (part == .end ? 1 : 0)
                guard finalCount <= MidiBytes.maximumSysexBytes else {
                    sysex = nil
                    return nil
                }
                if part == .middle {
                    sysex = collected
                    return nil
                }
                sysex = nil
                return collected + [MidiBytes.sysexEnd]
            }
        }
    }
}
