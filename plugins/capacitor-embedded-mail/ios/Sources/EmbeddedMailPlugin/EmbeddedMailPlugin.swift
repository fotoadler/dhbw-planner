import Capacitor
import UIKit
import WebKit

public protocol EmbeddedMailAppearanceDelegate: AnyObject {
    func embeddedMailBackgroundDidChange(_ color: UIColor?)
}

@objc(EmbeddedMailPlugin)
public class EmbeddedMailPlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate, WKUIDelegate {
    public let identifier = "EmbeddedMailPlugin"
    public let jsName = "EmbeddedMail"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "move", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise)
    ]

    private var mailWebView: WKWebView?
    private let pageBackground = UIView()
    private var viewportConstraints: [NSLayoutConstraint] = []
    private var backgroundObservation: NSKeyValueObservation?
    private var presentationFraction: CGFloat = 1
    private var presentationActive = false
    private var pageReady = false
    private weak var appearanceDelegate: EmbeddedMailAppearanceDelegate?

    /// Sicherheitsnetz: Lädt die Seite nie fertig, wird die WebView trotzdem
    /// eingeblendet — sonst bliebe der Ladehinweis der App stehen, obwohl die
    /// Seite vielleicht längst eine Meldung anzeigt.
    private static let revealTimeout: TimeInterval = 8
    private var revealWorkItem: DispatchWorkItem?

    @objc func open(_ call: CAPPluginCall) {
        guard
            let rawURL = call.getString("url"),
            let url = URL(string: rawURL)
        else {
            call.reject("Missing mail URL")
            return
        }

        let requestedInset = call.getDouble("bottomInset") ?? 58
        let bottomInset = CGFloat(requestedInset.isFinite && requestedInset >= 0 ? requestedInset : 58)
        let extendsBackground = call.getBool("extendsBackground") == true

        DispatchQueue.main.async { [weak self] in
            guard let self, let host = self.bridge?.viewController?.view else {
                call.reject("Unable to attach embedded mail view")
                return
            }

            if self.mailWebView == nil {
                let configuration = WKWebViewConfiguration()
                // .default() persists cookies and website data across WebView
                // instances and complete app restarts. Never use .nonPersistent().
                configuration.websiteDataStore = .default()
                let webView = WKWebView(frame: .zero, configuration: configuration)
                webView.navigationDelegate = self
                webView.uiDelegate = self
                webView.allowsBackForwardNavigationGestures = true
                webView.backgroundColor = .white
                webView.isOpaque = true
                webView.isHidden = true
                webView.scrollView.contentInsetAdjustmentBehavior = .never
                self.mailWebView = webView
                self.backgroundObservation = webView.observe(\.underPageBackgroundColor) { [weak self] _, _ in
                    DispatchQueue.main.async { [weak self] in self?.updatePageBackground() }
                }
            }

            guard let webView = self.mailWebView else {
                call.reject("Unable to create embedded mail view")
                return
            }

            self.detachViewport()
            self.appearanceDelegate = self.bridge?.viewController as? EmbeddedMailAppearanceDelegate
            self.attach(webView, to: host, bottomInset: bottomInset, extendsBackground: extendsBackground)
            host.layoutIfNeeded()

            // Bis zum ersten gezeichneten Bild bliebe die WebView weiß und würde
            // den Ladehinweis der App verdecken — sie bleibt deshalb verborgen.
            self.hideWebView()
            webView.load(URLRequest(url: url))
            call.resolve()
        }
    }

    @objc func move(_ call: CAPPluginCall) {
        let fraction = call.getDouble("fraction") ?? 1
        let active = call.getBool("active") == true
        DispatchQueue.main.async {
            if self.presentationActive && !active {
                self.mailWebView?.endEditing(true)
                self.appearanceDelegate?.embeddedMailBackgroundDidChange(nil)
            }
            self.presentationFraction = CGFloat(fraction.isFinite ? min(1, max(0, fraction)) : 1)
            self.presentationActive = active
            self.applyPresentation()
            call.resolve()
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.revealWorkItem?.cancel()
            self.revealWorkItem = nil
            self.mailWebView?.stopLoading()
            self.pageReady = false
            self.detachViewport()
            call.resolve()
        }
    }

    private func hideWebView() {
        pageReady = false
        applyPresentation()
        revealWorkItem?.cancel()

        let work = DispatchWorkItem { [weak self] in self?.revealWebView() }
        revealWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.revealTimeout, execute: work)
    }

    private func revealWebView() {
        guard mailWebView?.superview != nil else { return }
        revealWorkItem?.cancel()
        revealWorkItem = nil
        pageReady = true
        applyPresentation()
    }

    private func applyPresentation() {
        guard let webView = mailWebView, let host = webView.superview else { return }
        webView.transform = CGAffineTransform(translationX: presentationFraction * host.bounds.width, y: 0)
        webView.isHidden = !pageReady || (!presentationActive && presentationFraction >= 1)
        webView.isUserInteractionEnabled = presentationActive
        webView.accessibilityElementsHidden = !presentationActive
        if pageBackground.superview === host {
            pageBackground.isHidden = !pageReady || !presentationActive
            if !pageBackground.isHidden { host.bringSubviewToFront(pageBackground) }
        }
        if !webView.isHidden { host.bringSubviewToFront(webView) }
        if presentationActive { updatePageBackground() }
    }

    // didFinish meldet die fertig geladene Seite. Die Fehlerfälle sind nur
    // Rückfallebenen, damit die Ansicht nie verborgen hängen bleibt.
    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        revealWebView()
    }

    public func webView(
        _ webView: WKWebView,
        didFailProvisionalNavigation navigation: WKNavigation!,
        withError error: Error
    ) {
        revealWebView()
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        revealWebView()
    }

    deinit {
        revealWorkItem?.cancel()
        mailWebView?.stopLoading()
        mailWebView?.navigationDelegate = nil
        mailWebView?.uiDelegate = nil
    }

    private func attach(_ webView: WKWebView, to host: UIView, bottomInset: CGFloat, extendsBackground: Bool) {
        if extendsBackground {
            // Extend the page color without putting login fields or fixed mail controls underneath the bars.
            pageBackground.isHidden = true
            pageBackground.isUserInteractionEnabled = false
            pageBackground.frame = host.bounds
            pageBackground.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            host.addSubview(pageBackground)
        }

        webView.translatesAutoresizingMaskIntoConstraints = false
        host.addSubview(webView)
        let safe = host.safeAreaLayoutGuide
        let bottom = webView.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -bottomInset)
        bottom.priority = .defaultHigh
        viewportConstraints = [
            webView.topAnchor.constraint(equalTo: safe.topAnchor),
            webView.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            bottom,
            webView.bottomAnchor.constraint(lessThanOrEqualTo: host.keyboardLayoutGuide.topAnchor),
        ]
        NSLayoutConstraint.activate(viewportConstraints)
    }

    private func updatePageBackground() {
        guard pageBackground.superview != nil, !pageBackground.isHidden, let webView = mailWebView else { return }
        let color = webView.underPageBackgroundColor ?? .white
        pageBackground.backgroundColor = color
        appearanceDelegate?.embeddedMailBackgroundDidChange(color)
    }

    private func detachViewport() {
        NSLayoutConstraint.deactivate(viewportConstraints)
        viewportConstraints = []
        mailWebView?.endEditing(true)
        mailWebView?.removeFromSuperview()
        pageBackground.removeFromSuperview()
        appearanceDelegate?.embeddedMailBackgroundDidChange(nil)
        appearanceDelegate = nil
    }

    public func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if navigationAction.targetFrame == nil {
            webView.load(navigationAction.request)
        }
        return nil
    }
}
