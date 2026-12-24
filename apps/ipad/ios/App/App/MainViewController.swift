import UIKit
import Capacitor

/// The app's one view controller: Capacitor's web view, plus the plugins that live in this app
/// rather than in an npm package.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MidiPlugin())
    }
}
