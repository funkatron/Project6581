// swift-tools-version: 5.9
import PackageDescription

// The pure MIDI byte conversion of the iPad app, as a package so its tests run with
// `swift test` on any Mac, with no simulator. The Xcode project compiles the same source file
// straight into the App target (see MidiBytes.swift in the project navigator); the app does
// not depend on this package.
let package = Package(
    name: "MidiCodec",
    targets: [
        .target(name: "MidiCodec"),
        .testTarget(name: "MidiCodecTests", dependencies: ["MidiCodec"])
    ]
)
