// Converts between MIDI 1.0 bytes, as Web MIDI uses them, and Universal MIDI Packet (UMP) words,
// as Core MIDI delivers them. Pure Swift: no Core MIDI, so it is tested with `swift test`.
//
// Only the two message types a MIDI 1.0 device produces as single words are handled here:
//   type 0x1  system common and real-time   0x1G SS D1 D2
//   type 0x2  MIDI 1.0 channel voice        0x2G SS D1 D2
// (G is the group, SS the status byte.) Sysex, type 0x3, is added with the output step.

enum MidiBytes {
    /// UMP message types this file converts.
    private static let systemType: UInt32 = 0x1
    private static let channelVoiceType: UInt32 = 0x2

    /// How many 32-bit words a UMP of each message type (the top 4 bits) occupies.
    private static let wordsPerMessageType: [Int] = [1, 1, 1, 2, 2, 4, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4]

    /// The length in bytes of a MIDI 1.0 message with this status byte, or nil if the status is
    /// not one a complete message can start with (a data byte, sysex, or a reserved status).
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

    /// The MIDI 1.0 messages in a run of UMP words, one byte array per message, in order.
    /// Words of other message types are skipped, each by its full length.
    static func bytes(fromWords words: [UInt32]) -> [[UInt8]] {
        var messages: [[UInt8]] = []
        var index = 0
        while index < words.count {
            let word = words[index]
            let type = word >> 28
            index += wordsPerMessageType[Int(type)]
            guard type == systemType || type == channelVoiceType else { continue }
            let status = UInt8((word >> 16) & 0xFF)
            let isSystem = status >= 0xF0
            // A system status in a channel voice word, or the reverse, is malformed.
            guard isSystem == (type == systemType), let length = messageLength(status: status) else { continue }
            let data = [status, UInt8((word >> 8) & 0x7F), UInt8(word & 0x7F)]
            messages.append(Array(data.prefix(length)))
        }
        return messages
    }

    /// The UMP words for a run of complete MIDI 1.0 messages, one word per message.
    /// Returns nil if the bytes are not whole messages: running status, a stray data byte,
    /// a message cut short, a data byte above 0x7F, sysex, or a group above 15.
    static func words(fromBytes bytes: [UInt8], group: UInt8 = 0) -> [UInt32]? {
        guard group <= 0x0F else { return nil }
        var words: [UInt32] = []
        var index = 0
        while index < bytes.count {
            let status = bytes[index]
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
}
