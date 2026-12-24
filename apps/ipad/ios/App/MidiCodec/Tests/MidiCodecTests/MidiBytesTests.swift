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
        // Utility (1 word), sysex (2), MIDI 2.0 channel voice (2), data (4), flex data (4),
        // each followed by a note on that must still be found.
        let noteOn: UInt32 = 0x20903C64
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x00000000, noteOn]), [[0x90, 0x3C, 0x64]])
        XCTAssertEqual(MidiBytes.bytes(fromWords: [0x30062090, 0x3C640000, noteOn]), [[0x90, 0x3C, 0x64]])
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
        XCTAssertNil(MidiBytes.words(fromBytes: [0xF0, 0x7E, 0xF7]))         // sysex: not yet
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
}
