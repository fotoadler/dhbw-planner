import Capacitor
import EmbeddedMailPlugin
import UIKit

/**
 * PlannerShellController legt die WebView über das ganze Fenster und hält
 * bedienbare Inhalte mit den Safe Areas aus den Systemleisten heraus.
 */
final class ViewController: CAPBridgeViewController, EmbeddedMailAppearanceDelegate {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SupporterIconPlugin())
        bridge?.registerPluginInstance(ScheduleWidgetsPlugin())
        bridge?.registerPluginInstance(NativePlannerUIPlugin())
    }
    override var prefersStatusBarHidden: Bool { false }

    // .default follows the current iOS interface style: dark content on a
    // light surface and light content on a dark surface.
    override var preferredStatusBarStyle: UIStatusBarStyle { .default }

    override var prefersHomeIndicatorAutoHidden: Bool { false }

    func embeddedMailBackgroundDidChange(_ color: UIColor?) {
        (parent as? PlannerShellController)?.updateMailBackground(color)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
    }

    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        setNeedsStatusBarAppearanceUpdate()
    }
}
