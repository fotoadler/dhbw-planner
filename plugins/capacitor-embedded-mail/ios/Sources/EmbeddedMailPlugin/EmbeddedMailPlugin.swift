import Capacitor
import UIKit
import WebKit

public protocol EmbeddedMailAppearanceDelegate: AnyObject {
    func embeddedMailBackgroundDidChange(_ color: UIColor?)
}

private final class MailNavigationMessageHandler: NSObject, WKScriptMessageHandler {
    weak var plugin: EmbeddedMailPlugin?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        plugin?.receiveNavigation(message)
    }
}

private final class MailPageBackground: UIView {
    var onSafeAreaChange: (() -> Void)?

    override func safeAreaInsetsDidChange() {
        super.safeAreaInsetsDidChange()
        onSafeAreaChange?()
    }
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

    private static let darkBackground = UIColor(white: 0.075, alpha: 1)
    private static let darkOwaScript = loadScript("owa-dark")
    private static let navigationScript = loadScript("owa-navigation")
    private static let destinations = ["inbox", "calendar", "people"]
    private static let navigationMessage = "plannerOwaNavigation"

    private static func loadScript(_ name: String) -> String? {
        guard let bundleURL = Bundle(for: EmbeddedMailPlugin.self)
            .url(forResource: "DhbwEmbeddedMailAssets", withExtension: "bundle"),
            let scriptURL = Bundle(url: bundleURL)?.url(forResource: name, withExtension: "js")
        else { return nil }
        return try? String(contentsOf: scriptURL, encoding: .utf8)
    }

    private static func isRavensburgOwa(_ url: URL?) -> Bool {
        guard let url, url.scheme == "https", url.port == nil || url.port == 443 else { return false }
        return url.host == "webmail1.dhbw-ravensburg.de" || url.host == "webmail.dhbw-ravensburg.de"
    }

    private var navigationHosts = Set<String>()
    private var dark = false
    private var mailWebView: WKWebView?
    private let pageBackground = MailPageBackground()
    private var safeViewportBottom: NSLayoutConstraint?
    private var edgeViewportBottom: NSLayoutConstraint?
    private var keyboardLimit: NSLayoutConstraint?
    private var previousKeyboardSafeArea: Bool?
    private var dockedKeyboardVisible = false
    private var edgeContent = false
    private var lastBottomOverlay: Int?
    private let navigationContainer = UIView()
    private let navigationControl = UISegmentedControl(items: ["Postfach", "Kalender", "Kontakte"])
    private var navigationHeight: NSLayoutConstraint?
    private var navigationDestination: String?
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
        let dark = call.getBool("dark") == true

        DispatchQueue.main.async { [weak self] in
            guard let self, let host = self.bridge?.viewController?.view else {
                call.reject("Unable to attach embedded mail view")
                return
            }

            self.navigationHosts = Set(call.getArray("navigationHosts", String.self) ?? [])
            if let host = url.host { self.navigationHosts.insert(host.lowercased()) }
            if self.mailWebView == nil {
                let configuration = WKWebViewConfiguration()
                // .default() persists cookies and website data across WebView
                // instances and complete app restarts. Never use .nonPersistent().
                configuration.websiteDataStore = .default()
                let navigationHandler = MailNavigationMessageHandler()
                navigationHandler.plugin = self
                configuration.userContentController.add(navigationHandler, contentWorld: .defaultClient,
                                                        name: Self.navigationMessage)
                let webView = WKWebView(frame: .zero, configuration: configuration)
                webView.navigationDelegate = self
                webView.uiDelegate = self
                webView.allowsBackForwardNavigationGestures = true
                webView.isOpaque = false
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

            let scripts = webView.configuration.userContentController
            scripts.removeAllUserScripts()
            self.dark = dark
            self.navigationDestination = nil
            if let source = Self.navigationScript, Self.isRavensburgOwa(url) {
                scripts.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart,
                                                  forMainFrameOnly: true, in: .defaultClient))
            }
            if dark, let source = Self.darkOwaScript {
                scripts.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart,
                                                  forMainFrameOnly: false, in: .defaultClient))
            }
            webView.overrideUserInterfaceStyle = dark ? .dark : .light
            webView.backgroundColor = dark ? Self.darkBackground : .white
            webView.scrollView.backgroundColor = webView.backgroundColor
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
            pageBackground.transform = webView.transform
            pageBackground.isHidden = webView.isHidden
            if !pageBackground.isHidden {
                pageBackground.backgroundColor = currentPageColor(webView)
                host.bringSubviewToFront(pageBackground)
            }
        }
        if !webView.isHidden { host.bringSubviewToFront(webView) }
        navigationContainer.transform = webView.transform
        navigationContainer.isHidden = webView.isHidden || navigationDestination == nil
        navigationContainer.isUserInteractionEnabled = presentationActive
        navigationContainer.accessibilityElementsHidden = !presentationActive
        if !navigationContainer.isHidden { host.bringSubviewToFront(navigationContainer) }
        if presentationActive { updatePageBackground() }
        updateViewportBottom()
    }

    fileprivate func receiveNavigation(_ message: WKScriptMessage) {
        guard message.webView === mailWebView, message.frameInfo.isMainFrame,
              Self.isRavensburgOwa(message.frameInfo.request.url),
              let destination = message.body as? String else { return }
        let fillsViewport = destination.hasSuffix(":edge")
        let area = fillsViewport ? String(destination.dropLast(5)) : destination
        setNavigation(Self.destinations.contains(area) ? area : nil, edge: fillsViewport)
    }

    private func setNavigation(_ destination: String?, edge: Bool = false) {
        let fillsViewport = destination != nil && edge
        guard destination != navigationDestination || fillsViewport != edgeContent else { return }
        navigationDestination = destination
        edgeContent = fillsViewport
        if destination == nil { lastBottomOverlay = nil }
        navigationHeight?.constant = destination == nil ? 0 : max(51, navigationControl.intrinsicContentSize.height + 14)
        navigationControl.selectedSegmentIndex = Self.destinations.firstIndex(of: destination ?? "") ?? UISegmentedControl.noSegment
        applyPresentation()
    }

    @objc private func selectNavigation() {
        let index = navigationControl.selectedSegmentIndex
        guard Self.destinations.indices.contains(index), let webView = mailWebView,
              Self.isRavensburgOwa(webView.url), navigationDestination != nil else { return }
        webView.evaluateJavaScript("window.dhbwOwaNavigation?.select('\(Self.destinations[index])')",
                                   in: nil, in: .defaultClient, completionHandler: nil)
    }

    public func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        setNavigation(nil)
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
            pageBackground.transform = .identity
            pageBackground.frame = host.bounds
            pageBackground.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            host.addSubview(pageBackground)
            pageBackground.onSafeAreaChange = { [weak self] in self?.updateViewportBottom() }
        }

        webView.translatesAutoresizingMaskIntoConstraints = false
        host.addSubview(webView)
        let safe = host.safeAreaLayoutGuide

        navigationContainer.translatesAutoresizingMaskIntoConstraints = false
        navigationContainer.clipsToBounds = true
        navigationContainer.backgroundColor = dark ? Self.darkBackground : .white
        navigationContainer.overrideUserInterfaceStyle = dark ? .dark : .light
        host.addSubview(navigationContainer)
        if navigationControl.superview == nil {
            navigationControl.translatesAutoresizingMaskIntoConstraints = false
            navigationControl.accessibilityLabel = "Outlook-Bereiche"
            navigationControl.addTarget(self, action: #selector(selectNavigation), for: .valueChanged)
            navigationContainer.addSubview(navigationControl)
            NSLayoutConstraint.activate([
                navigationControl.leadingAnchor.constraint(equalTo: navigationContainer.leadingAnchor, constant: 16),
                navigationControl.trailingAnchor.constraint(equalTo: navigationContainer.trailingAnchor, constant: -16),
                navigationControl.centerYAnchor.constraint(equalTo: navigationContainer.centerYAnchor),
                navigationControl.heightAnchor.constraint(greaterThanOrEqualToConstant: 36)
            ])
        }
        let navigationHeight = navigationContainer.heightAnchor.constraint(equalToConstant: 0)
        self.navigationHeight = navigationHeight
        let bottom = webView.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -bottomInset)
        bottom.priority = .defaultHigh
        safeViewportBottom = bottom
        if extendsBackground && bottomInset == 0 {
            let edge = webView.bottomAnchor.constraint(equalTo: host.bottomAnchor)
            edge.priority = .defaultHigh
            edgeViewportBottom = edge
        }
        if #available(iOS 17.0, *) {
            previousKeyboardSafeArea = host.keyboardLayoutGuide.usesBottomSafeArea
            host.keyboardLayoutGuide.usesBottomSafeArea = false
        }
        let keyboard = webView.bottomAnchor.constraint(lessThanOrEqualTo: host.keyboardLayoutGuide.topAnchor)
        keyboardLimit = keyboard
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardWillChangeFrame),
                                               name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
        viewportConstraints = [
            navigationContainer.topAnchor.constraint(equalTo: safe.topAnchor),
            navigationContainer.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            navigationContainer.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            navigationHeight,
            webView.topAnchor.constraint(equalTo: navigationContainer.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            keyboard,
        ]
        NSLayoutConstraint.activate(viewportConstraints)
        updateViewportBottom()
    }

    @objc private func keyboardWillChangeFrame(_ notification: Notification) {
        guard let host = mailWebView?.superview, let window = host.window,
              let endFrame = notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect else { return }
        let frame = host.convert(endFrame, from: window.screen.coordinateSpace)
        dockedKeyboardVisible = frame.maxY >= host.bounds.maxY - 1 && frame.minY < host.bounds.maxY - host.safeAreaInsets.bottom
        updateViewportBottom()
    }

    private func updateViewportBottom() {
        guard let webView = mailWebView, let host = webView.superview, let safe = safeViewportBottom else { return }
        let fillsViewport = edgeContent && edgeViewportBottom != nil
        if fillsViewport {
            safe.isActive = false
            edgeViewportBottom?.isActive = true
        } else {
            edgeViewportBottom?.isActive = false
            safe.isActive = true
        }
        // Before iOS 17 an idle keyboard guide stops at the bottom safe area.
        if #unavailable(iOS 17.0) {
            keyboardLimit?.constant = fillsViewport && !dockedKeyboardVisible ? host.safeAreaInsets.bottom : 0
        }
        guard navigationDestination != nil else { return }
        let overlay = fillsViewport && !dockedKeyboardVisible ? Int(ceil(host.safeAreaInsets.bottom)) : 0
        guard lastBottomOverlay != overlay else { return }
        lastBottomOverlay = overlay
        webView.evaluateJavaScript("window.dhbwOwaNavigation?.setBottomOverlay(\(overlay))",
                                   in: nil, in: .defaultClient, completionHandler: nil)
    }

    private func updatePageBackground() {
        guard pageBackground.superview != nil, !pageBackground.isHidden, let webView = mailWebView else { return }
        let color = currentPageColor(webView)
        pageBackground.backgroundColor = color
        if presentationActive { appearanceDelegate?.embeddedMailBackgroundDidChange(color) }
    }

    private func currentPageColor(_ webView: WKWebView) -> UIColor {
        if dark && Self.isRavensburgOwa(webView.url) { return Self.darkBackground }
        return webView.underPageBackgroundColor ?? (dark ? Self.darkBackground : .white)
    }

    private func detachViewport() {
        NSLayoutConstraint.deactivate(viewportConstraints)
        viewportConstraints = []
        safeViewportBottom?.isActive = false
        edgeViewportBottom?.isActive = false
        safeViewportBottom = nil
        edgeViewportBottom = nil
        keyboardLimit = nil
        if #available(iOS 17.0, *), let previousKeyboardSafeArea {
            mailWebView?.superview?.keyboardLayoutGuide.usesBottomSafeArea = previousKeyboardSafeArea
        }
        previousKeyboardSafeArea = nil
        NotificationCenter.default.removeObserver(self, name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
        dockedKeyboardVisible = false
        edgeContent = false
        lastBottomOverlay = nil
        mailWebView?.endEditing(true)
        mailWebView?.removeFromSuperview()
        pageBackground.removeFromSuperview()
        navigationContainer.removeFromSuperview()
        navigationHeight = nil
        navigationDestination = nil
        appearanceDelegate?.embeddedMailBackgroundDidChange(nil)
        appearanceDelegate = nil
    }

    public func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        // A nil target is a new window. Only internal requests may reach createWebViewWith.
        guard navigationAction.targetFrame?.isMainFrame != false,
              let url = navigationAction.request.url, let scheme = url.scheme?.lowercased(),
              scheme == "https" || scheme == "http" else {
            decisionHandler(.allow)
            return
        }
        if scheme == "https", url.port == nil || url.port == 443,
           let host = url.host, navigationHosts.contains(host.lowercased()) {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        UIApplication.shared.open(url)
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
