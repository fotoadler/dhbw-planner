import Capacitor
import SwiftUI
import UIKit

struct PlannerUIModel: Decodable {
    struct Tabs: Decodable {
        let selected: String?
        let visible: Bool
        let mailLabel: String?
        let blocked: Bool
    }

    struct Header: Decodable, Equatable {
        struct HiddenModules: Decodable, Equatable {
            let count: Int
            let showing: Bool
        }
        struct Profile: Decodable, Equatable {
            let id: String
            let label: String
            let primary: Bool
            let selected: Bool
        }
        let title: String
        let subtitle: String?
        let back: Bool
        let today: Bool
        let share: Bool
        let showSettings: Bool
        let hiddenModules: HiddenModules?
        let profiles: [Profile]?
    }

    let theme: String
    let header: Header?
    let tabs: Tabs
    let settings: PlannerSettingsModel?
    let modules: PlannerModulesModel?
    let settingsPreviewVisible: Bool?
}

@objc(NativePlannerUIPlugin)
final class NativePlannerUIPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "NativePlannerUIPlugin"
    let jsName = "NativePlannerUI"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "render", returnType: CAPPluginReturnPromise)]

    @objc func render(_ call: CAPPluginCall) {
        guard let body = call.getString("model"),
              let model = try? JSONDecoder().decode(PlannerUIModel.self, from: Data(body.utf8)) else {
            call.reject("Invalid planner UI model")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self, let shell = self.bridge?.viewController?.parent as? PlannerShellController else {
                call.reject("Native planner shell unavailable")
                return
            }
            guard self.hasListeners("plannerAction") else {
                call.reject("Native planner actions unavailable")
                return
            }
            shell.render(model) { [weak self] action, value in
                var data: [String: Any] = ["action": action]
                if let value { data["value"] = value }
                self?.notifyListeners("plannerAction", data: data)
            }
            call.resolve()
        }
    }
}

final class PlannerShellController: UIViewController, UITabBarDelegate {
    private struct WebInsets: Equatable {
        let system: UIEdgeInsets
        let content: UIEdgeInsets
    }

    private let content: ViewController
    private let navigationBar = UINavigationBar()
    private let navigationItemModel = UINavigationItem()
    private var renderedHeader: PlannerUIModel.Header?
    private let tabBar = UITabBar()
    private let calendar = UITabBarItem(title: "Kalender", image: UIImage(systemName: "calendar"), tag: 0)
    private let dualis = UITabBarItem(title: "Dualis", image: UIImage(systemName: "graduationcap"), tag: 1)
    private let mail = UITabBarItem(title: "Mail", image: UIImage(systemName: "envelope"), tag: 2)
    private var tabHeight: NSLayoutConstraint!
    private var reservesNavigationSpace = false
    private var reservesTabSpace = false
    private var chromeCovered = false
    private var publishedInsets: WebInsets?
    private var mailStyle: UIUserInterfaceStyle = .unspecified
    private var chromeStyle: UIUserInterfaceStyle = .unspecified
    private var sendAction: ((String, Any?) -> Void)?
    private var settingsController: UINavigationController?
    private var settingsStore: PlannerSettingsStore?
    private var modulesStore: PlannerModulesStore?
    private var closingSettings = false
    private var desiredSettings: PlannerSettingsModel?
    private var desiredModules: PlannerModulesModel?
    private var settingsPreviewVisible = false

    init(content: ViewController) {
        self.content = content
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("Use init(content:)") }

    override var childForStatusBarStyle: UIViewController? { chromeStyle == .unspecified ? content : nil }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        chromeStyle == .dark ? .lightContent : .darkContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        addChild(content)
        view.addSubview(content.view)
        content.didMove(toParent: self)

        navigationBar.tintColor = .systemRed
        let appearance = UINavigationBarAppearance()
        appearance.configureWithTransparentBackground()
        navigationBar.standardAppearance = appearance
        navigationBar.scrollEdgeAppearance = appearance
        navigationBar.compactAppearance = appearance
        navigationBar.compactScrollEdgeAppearance = appearance
        navigationBar.isTranslucent = true
        navigationBar.items = [navigationItemModel]
        navigationBar.isHidden = true
        view.addSubview(navigationBar)

        tabBar.delegate = self
        tabBar.tintColor = .systemRed
        tabBar.isHidden = true
        tabBar.setItems([calendar, dualis], animated: false)
        view.addSubview(tabBar)

        content.view.translatesAutoresizingMaskIntoConstraints = false
        navigationBar.translatesAutoresizingMaskIntoConstraints = false
        tabBar.translatesAutoresizingMaskIntoConstraints = false
        tabHeight = tabBar.heightAnchor.constraint(equalToConstant: 0)
        NSLayoutConstraint.activate([
            content.view.topAnchor.constraint(equalTo: view.topAnchor),
            navigationBar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            navigationBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            navigationBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            navigationBar.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
            content.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            content.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            content.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            tabBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            tabBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            tabBar.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            tabHeight,
        ])
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        updateTabHeight()
        updateWebInsets()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        reconcileSettings()
    }

    private func updateTabHeight() {
        let fitted = tabBar.sizeThatFits(CGSize(width: view.bounds.width, height: 0)).height
        let newHeight = reservesTabSpace ? max(fitted, 49 + view.safeAreaInsets.bottom) : 0
        if tabHeight.constant != newHeight { tabHeight.constant = newHeight }
    }

    private func updateWebInsets(force: Bool = false) {
        guard view.window != nil, view.bounds.height > 0 else { return }
        let system = view.safeAreaInsets
        let top = reservesNavigationSpace ? max(system.top, navigationBar.frame.maxY) : system.top
        let bottom = max(system.bottom, tabHeight.constant)
        let safeContent = UIEdgeInsets(top: top, left: system.left, bottom: bottom, right: system.right)

        // Native children such as the Mail web view use the same safe viewport as the app.
        let additional = chromeCovered ? .zero : UIEdgeInsets(
            top: top - system.top, left: 0, bottom: bottom - system.bottom, right: 0
        )
        if content.additionalSafeAreaInsets != additional { content.additionalSafeAreaInsets = additional }

        // Reserve the bars' space in the app layout, while modal overlays use only the system safe area.
        let insets = WebInsets(system: system, content: safeContent)
        guard force || publishedInsets != insets else { return }
        publishedInsets = insets
        content.webView?.evaluateJavaScript("""
            (() => {
                const root = document.documentElement;
                root.dataset.plannerIosFullscreen = '';
                root.style.setProperty('--planner-content-insets', '\(top)px \(system.right)px \(bottom)px \(system.left)px');
                root.style.setProperty('--planner-system-top', '\(system.top)px');
                root.style.setProperty('--planner-system-right', '\(system.right)px');
                root.style.setProperty('--planner-system-bottom', '\(system.bottom)px');
                root.style.setProperty('--planner-system-left', '\(system.left)px');
            })();
            """, completionHandler: nil)
    }

    func updateMailBackground(_ background: UIColor?) {
        if let background {
            let color = background.resolvedColor(with: view.traitCollection)
            var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, white: CGFloat = 0
            if color.getWhite(&white, alpha: nil) {
                mailStyle = white >= 0.5 ? .light : .dark
            } else if color.getRed(&red, green: &green, blue: &blue, alpha: nil) {
                mailStyle = (0.21 * red + 0.72 * green + 0.07 * blue) >= 0.5 ? .light : .dark
            } else {
                mailStyle = .unspecified
            }
        } else {
            mailStyle = .unspecified
        }
        updateChromeStyle()
    }

    private func updateChromeStyle() {
        let style: UIUserInterfaceStyle = tabBar.selectedItem == mail && !chromeCovered ? mailStyle : .unspecified
        guard style != chromeStyle else { return }
        chromeStyle = style
        navigationBar.overrideUserInterfaceStyle = style
        tabBar.overrideUserInterfaceStyle = style
        setNeedsStatusBarAppearanceUpdate()
    }

    func render(_ model: PlannerUIModel, sendAction: @escaping (String, Any?) -> Void) {
        self.sendAction = sendAction
        overrideUserInterfaceStyle = model.theme == "dark" ? .dark : model.theme == "light" ? .light : .unspecified
        settingsController?.overrideUserInterfaceStyle = overrideUserInterfaceStyle
        renderHeader(model.header)
        reservesNavigationSpace = model.header != nil
        reservesTabSpace = model.tabs.visible
        chromeCovered = model.tabs.blocked
        navigationBar.isHidden = !reservesNavigationSpace || chromeCovered
        navigationBar.isUserInteractionEnabled = !chromeCovered
        let items = model.tabs.mailLabel == nil ? [calendar, dualis] : [calendar, dualis, mail]
        mail.accessibilityLabel = model.tabs.mailLabel
        if tabBar.items != items { tabBar.setItems(items, animated: false) }
        switch model.tabs.selected {
        case "calendar": tabBar.selectedItem = calendar
        case "dualis": tabBar.selectedItem = dualis
        case "mail": tabBar.selectedItem = items.contains(mail) ? mail : nil
        default: tabBar.selectedItem = nil
        }
        tabBar.isHidden = !reservesTabSpace || chromeCovered
        tabBar.isUserInteractionEnabled = !chromeCovered
        updateChromeStyle()
        updateTabHeight()
        view.layoutIfNeeded()
        updateWebInsets(force: true)
        desiredSettings = model.settings
        desiredModules = model.modules
        settingsPreviewVisible = model.settingsPreviewVisible == true
        if desiredSettings == nil { closingSettings = false }
        reconcileSettings()
    }

    private func renderHeader(_ header: PlannerUIModel.Header?) {
        guard renderedHeader != header else { return }
        renderedHeader = header
        guard let header else { return }
        navigationItemModel.title = header.title
        if #available(iOS 26.0, *) {
            navigationItemModel.subtitle = header.subtitle
        } else if let subtitle = header.subtitle {
            let titleView = UILabel()
            titleView.font = .preferredFont(forTextStyle: .headline)
            titleView.text = header.title
            let subtitleView = UILabel()
            subtitleView.font = .preferredFont(forTextStyle: .caption1)
            subtitleView.textColor = .secondaryLabel
            subtitleView.text = subtitle
            let stack = UIStackView(arrangedSubviews: [titleView, subtitleView])
            stack.axis = .vertical
            stack.alignment = .center
            navigationItemModel.titleView = stack
        } else {
            navigationItemModel.titleView = nil
        }

        var leading: [UIBarButtonItem] = []
        if header.back { leading.append(button("Zurück", symbol: "chevron.backward", action: "headerBack")) }
        if header.today { leading.append(button("Heute", action: "today")) }
        navigationItemModel.leftBarButtonItems = leading

        var trailing: [UIBarButtonItem] = []
        if header.showSettings { trailing.append(button("Einstellungen", symbol: "gearshape", action: "openSettings")) }
        if header.share { trailing.append(button("Stundenplan teilen", symbol: "square.and.arrow.up", action: "shareCalendar")) }
        if let profiles = header.profiles { trailing.append(profileMenu(profiles)) }
        if let modules = header.hiddenModules {
            let label = modules.showing ? "Ausgeblendete Module ausblenden" : "\(modules.count) ausgeblendete Module anzeigen"
            let symbol = modules.showing ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle"
            trailing.append(button(label, symbol: symbol, action: "toggleHiddenModules"))
        }
        navigationItemModel.rightBarButtonItems = trailing
    }

    private func button(_ title: String, symbol: String? = nil, action: String) -> UIBarButtonItem {
        let item = UIBarButtonItem(primaryAction: UIAction(title: title, image: symbol.flatMap(UIImage.init(systemName:))) { [weak self] _ in
            self?.sendAction?(action, nil)
        })
        item.accessibilityLabel = title
        return item
    }

    private func profileMenu(_ profiles: [PlannerUIModel.Header.Profile]) -> UIBarButtonItem {
        let selection = profiles.map { profile in
            UIAction(title: profile.primary ? "\(profile.label) · Hauptprofil" : profile.label,
                     state: profile.selected ? .on : .off) { [weak self] _ in
                self?.sendAction?("viewProfile", profile.id)
            }
        }
        let management = profiles.filter { !$0.primary }.map { profile in
            UIMenu(title: profile.label, children: [
                UIAction(title: "Als Hauptprofil festlegen", image: UIImage(systemName: "star")) { [weak self] _ in
                    self?.sendAction?("makePrimary", profile.id)
                },
                UIAction(title: "Profil löschen", image: UIImage(systemName: "trash"), attributes: .destructive) { [weak self] _ in
                    self?.sendAction?("removeProfile", profile.id)
                },
            ])
        }
        var children: [UIMenuElement] = [UIMenu(options: .displayInline, children: selection)]
        if !management.isEmpty { children.append(UIMenu(title: "Profile verwalten", children: management)) }
        children.append(UIAction(title: "Profil erstellen", image: UIImage(systemName: "plus")) { [weak self] _ in
            self?.sendAction?("addCourse", nil)
        })
        let item = UIBarButtonItem(image: UIImage(systemName: "rectangle.on.rectangle"), menu: UIMenu(children: children))
        item.accessibilityLabel = "Kursprofile"
        return item
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        switch item.tag {
        case 0: sendAction?("tab", "calendar")
        case 1: sendAction?("tab", "dualis")
        case 2: sendAction?("tab", "mail")
        default: break
        }
    }

    private func reconcileSettings() {
        guard viewIfLoaded?.window != nil else { return }
        if let model = desiredSettings, !closingSettings {
            if let store = settingsStore, let controller = settingsController {
                if store.model != model { store.model = model }
                // Keep the form and its scroll position while a preview covers it.
                if controller.view.isHidden != settingsPreviewVisible {
                    controller.view.isHidden = settingsPreviewVisible
                    if !settingsPreviewVisible { UIAccessibility.post(notification: .screenChanged, argument: nil) }
                }
                reconcileModules(in: controller, animated: true)
                return
            }
            let store = PlannerSettingsStore(model: model) { [weak self] name, value in
                self?.sendAction?(name, value)
            }
            let sheet = UIHostingController(rootView: PlannerSettingsForm(store: store))
            sheet.title = "Einstellungen"
            sheet.navigationItem.largeTitleDisplayMode = .always
            sheet.navigationItem.rightBarButtonItem = UIBarButtonItem(
                title: "Fertig", style: .done, target: self, action: #selector(closeSettings)
            )
            let navigation = UINavigationController(rootViewController: sheet)
            navigation.navigationBar.prefersLargeTitles = true
            navigation.overrideUserInterfaceStyle = overrideUserInterfaceStyle
            navigation.view.tintColor = .systemRed
            navigation.view.backgroundColor = .systemGroupedBackground
            navigation.view.accessibilityViewIsModal = true
            navigation.view.isHidden = settingsPreviewVisible
            settingsStore = store
            settingsController = navigation
            reconcileModules(in: navigation, animated: false)

            // Settings sends actions to the web app. Keep the WKWebView attached to
            // the window so WebKit can process them while the native form is open.
            addChild(navigation)
            navigation.beginAppearanceTransition(true, animated: false)
            navigation.view.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(navigation.view)
            NSLayoutConstraint.activate([
                navigation.view.topAnchor.constraint(equalTo: view.topAnchor),
                navigation.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                navigation.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                navigation.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            ])
            navigation.didMove(toParent: self)
            navigation.endAppearanceTransition()
            UIAccessibility.post(notification: .screenChanged, argument: nil)
        } else if let controller = settingsController {
            controller.willMove(toParent: nil)
            controller.beginAppearanceTransition(false, animated: false)
            controller.view.removeFromSuperview()
            controller.endAppearanceTransition()
            controller.removeFromParent()
            settingsStore = nil
            settingsController = nil
            modulesStore = nil
            UIAccessibility.post(notification: .screenChanged, argument: nil)
        }
    }

    private func reconcileModules(in navigation: UINavigationController, animated: Bool) {
        if let model = desiredModules {
            if let store = modulesStore {
                if store.model != model { store.model = model }
                return
            }
            let store = PlannerModulesStore(model: model) { [weak self] action, value in
                self?.sendAction?(action, value)
            }
            modulesStore = store
            let page = UIHostingController(rootView: PlannerModulesForm(store: store))
            page.title = "Module und Wahlkurse"
            page.navigationItem.largeTitleDisplayMode = .always
            let back = UIBarButtonItem(image: UIImage(systemName: "chevron.backward"), style: .plain,
                                       target: self, action: #selector(closeModules))
            back.accessibilityLabel = "Zurück"
            page.navigationItem.leftBarButtonItem = back
            navigation.pushViewController(page, animated: animated)
        } else if modulesStore != nil {
            navigation.popToRootViewController(animated: animated)
            modulesStore = nil
        }
    }

    @objc private func closeModules() {
        settingsController?.view.endEditing(true)
        sendAction?("headerBack", nil)
    }

    @objc private func closeSettings() {
        settingsStore?.finishReminderEditing()
        settingsController?.view.endEditing(true)
        closingSettings = true
        reconcileSettings()
        sendAction?("closeSettings", nil)
    }
}
