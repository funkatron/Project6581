import XCTest
@testable import MidiCodec

final class MidiBytesTests: XCTestCase {
    func testChannelVoiceWordsBecomeThreeByteMessages() {
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x20903C64]), [[0x90, 0x3C, 0x64]])   // note on
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x20803C00]), [[0x80, 0x3C, 0x00]])   // note off
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x20B9077F]), [[0xB9, 0x07, 0x7F]])   // control change, channel 10
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x20E00040]), [[0xE0, 0x00, 0x40]])   // pitch bend, centre
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x20A03C10]), [[0xA0, 0x3C, 0x10]])   // poly pressure
    }

    func testProgramChangeAndChannelPressureAreTwoBytes() {
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x20C00500]), [[0xC0, 0x05]])
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x20D34000]), [[0xD3, 0x40]])
    }

    func testSystemWordsBecomeMessagesOfTheRightLength() {
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x10F80000]), [[0xF8]])               // timing clock
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x10FA0000]), [[0xFA]])               // start
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x10FB0000]), [[0xFB]])               // continue
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x10FC0000]), [[0xFC]])               // stop
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x10F21008]), [[0xF2, 0x10, 0x08]])   // song position
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x10F30300]), [[0xF3, 0x03]])         // song select
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x10F17100]), [[0xF1, 0x71]])         // quarter frame
    }

    func testTheGroupDoesNotChangeTheBytes() {
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x2F903C64]), [[0x90, 0x3C, 0x64]])
    }

    func testSeveralMessagesInOnePacketKeepTheirOrder() {
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x20903C64, 0x10F80000, 0x20803C00]),
                       [[0x90, 0x3C, 0x64], [0xF8], [0x80, 0x3C, 0x00]])
    }

    func testOtherMessageTypesAreSkippedByTheirFullLength() {
        // Utility (1 word), MIDI 2.0 channel voice (2), data (4), flex data (4),
        // each followed by a note on that must still be found.
        let noteOn: UInt32 = 0x20903C64
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x00000000, noteOn]), [[0x90, 0x3C, 0x64]])
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x40903C00, 0x20903C64, noteOn]), [[0x90, 0x3C, 0x64]])
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x50000000, noteOn, noteOn, noteOn, noteOn]), [[0x90, 0x3C, 0x64]])
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0xD0000000, 0, 0, 0, noteOn]), [[0x90, 0x3C, 0x64]])
    }

    func testMalformedWordsGiveNothing() {
        XCTAssertEqual(MidiBytes.bytes(fromWords: []), [])
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x20F80000]), [])   // system status in a channel voice word
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x10903C64]), [])   // channel status in a system word
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x10F40000]), [])   // reserved status
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x20103C64]), [])   // not a status byte
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x30062090]), [])   // a sysex packet cut short
    }

    func testBytesBecomeOneWordPerMessage() {
        XCTAssertEqual(MidiBytes.words(fromBytes: [0x90, 0x3C, 0x64]), [0x20903C64])
        XCTAssertEqual(MidiBytes.words(fromBytes: [0xC0, 0x05]), [0x20C00500])
        XCTAssertEqual(MidiBytes.words(fromBytes: [0xF8]), [0x10F80000])
        XCTAssertEqual(MidiBytes.words(fromBytes: [0xF2, 0x10, 0x08]), [0x10F21008])
        XCTAssertEqual(MidiBytes.words(fromBytes: [0x90, 0x3C, 0x64], group: 3), [0x23903C64])
        XCTAssertEqual(MidiBytes.words(fromBytes: [0x90, 0x3C, 0x64, 0xF8, 0x80, 0x3C, 0x00]),
                       [0x20903C64, 0x10F80000, 0x20803C00])
        XCTAssertEqual(MidiBytes.words(fromBytes: []), [])
    }

    func testBytesThatAreNotWholeMessagesAreRefused() {
        XCTAssertNil(MidiBytes.words(fromBytes: [0x3C, 0x64]))               // no status byte
        XCTAssertNil(MidiBytes.words(fromBytes: [0x90, 0x3C]))               // cut short
        XCTAssertNil(MidiBytes.words(fromBytes: [0x90, 0x3C, 0x64, 0x3E, 0x64]))   // running status
        XCTAssertNil(MidiBytes.words(fromBytes: [0x90, 0x3C, 0x90]))         // a status where data belongs
        XCTAssertNil(MidiBytes.words(fromBytes: [0xF0, 0x7E, 0x7F]))         // sysex with no end
        XCTAssertNil(MidiBytes.words(fromBytes: [0xF0, 0x7E, 0x90, 0xF7]))   // a status inside sysex
        XCTAssertNil(MidiBytes.words(fromBytes: [0xF7]))                     // an end with no start
        XCTAssertNil(MidiBytes.words(fromBytes: [0xF4]))                     // reserved status
        XCTAssertNil(MidiBytes.words(fromBytes: [0x90, 0x3C, 0x64], group: 16))
    }

    func testRoundTripKeepsEveryMessage() {
        let messages: [[UInt8]] = [
            [0x80, 0x00, 0x00], [0x9F, 0x7F, 0x7F], [0xA1, 0x40, 0x01], [0xB9, 0x07, 0x7F], [0xC2, 0x7F],
            [0xD0, 0x00], [0xE5, 0x7F, 0x7F], [0xF1, 0x23], [0xF2, 0x7F, 0x7F], [0xF3, 0x7F], [0xF6],
            [0xF8], [0xFA], [0xFB], [0xFC], [0xFE], [0xFF]
        ]
        for message in messages {
            let words = MidiBytes.words(fromBytes: message)
            XCTAssertEqual(words?.count, 1, "\(message)")
            XCTAssertEqual(MidiBytes.bytes(fromWords: words ?? []), [message])
        }
        let joined = messages.flatMap { $0 }
        XCTAssertEqual(MidiBytes.bytes(fromWords: MidiBytes.words(fromBytes: joined) ?? []), messages)
    }

    // MARK: - Sysex

    private func sysex(_ payload: [UInt8]) -> [UInt8] {
        return [0xF0] + payload + [0xF7]
    }

    private func payload(ofLength length: Int) -> [UInt8] {
        return (0..<length).map { UInt8(($0 * 7 + 1) % 128) }
    }

    func testAShortSysexIsOneWholePacket() {
        // Identity request: F0 7E 7F 06 01 F7.
        XCTAssertEqual(MidiBytes.words(fromBytes: [0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7]), [0x30047E7F, 0x06010000])
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x30047E7F, 0x06010000]), [[0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7]])
        XCTAssertEqual(MidiBytes.words(fromBytes: [0xF0, 0xF7]), [0x30000000, 0x00000000])
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x30000000, 0x00000000]), [[0xF0, 0xF7]])
    }

    func testALongSysexIsStartMiddleAndEndPackets() {
        let thirteen: [UInt8] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
        XCTAssertEqual(MidiBytes.sysexWords(payload: thirteen),
                       [0x30160102, 0x03040506, 0x30260708, 0x090A0B0C, 0x30310D00, 0x00000000])
        XCTAssertEqual(MidiBytes.sysexWords(payload: Array(thirteen.prefix(12))),
                       [0x30160102, 0x03040506, 0x30360708, 0x090A0B0C])
        XCTAssertEqual(MidiBytes.sysexWords(payload: Array(thirteen.prefix(7)), group: 2),
                       [0x32160102, 0x03040506, 0x32310700, 0x00000000])
    }

    func testSysexOfEveryEdgeLengthSplitsAndReassembles() {
        for length in [0, 1, 5, 6, 7, 11, 12, 13, 100] {
            let message = sysex(payload(ofLength: length))
            guard let words = MidiBytes.words(fromBytes: message) else { return XCTFail("length \(length)") }
            XCTAssertEqual(words.count, 2 * max(1, (length + 5) / 6), "length \(length)")
            XCTAssertEqual(MidiBytes.bytes(fromWords: words), [message], "length \(length)")
            // The same packets arriving one at a time, as separate Core MIDI packets.
            var decoder = MidiBytes.Decoder()
            var received: [[UInt8]] = []
            for start in stride(from: 0, to: words.count, by: 2) {
                received += decoder.messages(fromWords: Array(words[start..<(start + 2)]))
            }
            XCTAssertEqual(received, [message], "length \(length)")
        }
    }

    func testSysexAndOtherMessagesKeepTheirOrder() {
        let bytes: [UInt8] = [0x90, 0x3C, 0x64] + sysex(payload(ofLength: 8)) + [0x80, 0x3C, 0x00]
        let words = MidiBytes.words(fromBytes: bytes) ?? []
        XCTAssertEqual(words.count, 1 + 4 + 1)
        XCTAssertEqual(MidiBytes.bytes(fromWords: words), [[0x90, 0x3C, 0x64], sysex(payload(ofLength: 8)), [0x80, 0x3C, 0x00]])
    }

    func testTimingClockMayArriveInsideASysex() {
        var decoder = MidiBytes.Decoder()
        let words = MidiBytes.sysexWords(payload: payload(ofLength: 8))
        XCTAssertEqual(decoder.messages(fromWords: Array(words[0..<2]) + [0x10F80000]), [[0xF8]])
        XCTAssertEqual(decoder.messages(fromWords: Array(words[2..<4])), [sysex(payload(ofLength: 8))])
    }

    func testASysexPartWithNoStartIsIgnored() {
        var decoder = MidiBytes.Decoder()
        XCTAssertEqual(decoder.messages(fromWords: [0x30260708, 0x090A0B0C]), [])   // middle
        XCTAssertEqual(decoder.messages(fromWords: [0x30310D00, 0x00000000]), [])   // end
        XCTAssertEqual(decoder.messages(fromWords: [0x30047E7F, 0x06010000]), [[0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7]])
    }

    func testANewStartReplacesAnUnfinishedSysex() {
        var decoder = MidiBytes.Decoder()
        XCTAssertEqual(decoder.messages(fromWords: [0x30160102, 0x03040506]), [])
        XCTAssertEqual(decoder.messages(fromWords: MidiBytes.sysexWords(payload: payload(ofLength: 7))), [sysex(payload(ofLength: 7))])
    }

    func testAnIncomingSysexAtTheSizeLimitIsKeptAndOneByteMoreIsDropped() {
        let atLimit = sysex(payload(ofLength: MidiBytes.maximumSysexBytes - 2))
        XCTAssertEqual(atLimit.count, MidiBytes.maximumSysexBytes)
        XCTAssertEqual(MidiBytes.bytes(fromWords: MidiBytes.words(fromBytes: atLimit) ?? []), [atLimit])

        var decoder = MidiBytes.Decoder()
        let tooLong = sysex(payload(ofLength: MidiBytes.maximumSysexBytes - 1))
        XCTAssertEqual(decoder.messages(fromWords: MidiBytes.words(fromBytes: tooLong) ?? []), [])
        // The decoder still works afterwards.
        XCTAssertEqual(decoder.messages(fromWords: [0x30047E7F, 0x06010000]), [[0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7]])
    }

    func testContainsSysex() {
        XCTAssertTrue(MidiBytes.containsSysex([0x90, 0x3C, 0x64, 0xF0, 0x01, 0xF7]))
        XCTAssertFalse(MidiBytes.containsSysex([0x90, 0x3C, 0x64, 0xF8]))
    }

    // MARK: - Chunks

    func testChunksNeverCutAMessageInTwo() {
        let noteOn: UInt32 = 0x20903C64
        let sysexWords = MidiBytes.sysexWords(payload: payload(ofLength: 12))   // two packets of two words
        // Limit 4: note (1) + packet (2) fit; the next packet (2) would make 5, so it starts a new chunk.
        XCTAssertEqual(MidiBytes.chunks(ofWords: [noteOn] + sysexWords + [noteOn], limit: 4),
                       [[noteOn] + Array(sysexWords[0..<2]), Array(sysexWords[2..<4]) + [noteOn]])
        XCTAssertEqual(MidiBytes.chunks(ofWords: [], limit: 64), [])
        XCTAssertEqual(MidiBytes.chunks(ofWords: [noteOn, noteOn, noteOn], limit: 2), [[noteOn, noteOn], [noteOn]])
        // A message longer than the limit still goes out whole, alone.
        XCTAssertEqual(MidiBytes.chunks(ofWords: [noteOn] + Array(sysexWords[0..<2]), limit: 1), [[noteOn], Array(sysexWords[0..<2])])
    }

    func testChunksOfALongSysexJoinBackToTheSameWords() {
        let words = MidiBytes.sysexWords(payload: payload(ofLength: 1000))
        let chunks = MidiBytes.chunks(ofWords: words, limit: 64)
        XCTAssertTrue(chunks.allSatisfy { $0.count <= 64 && $0.count % 2 == 0 })
        XCTAssertEqual(chunks.flatMap { $0 }, words)
    }
}
