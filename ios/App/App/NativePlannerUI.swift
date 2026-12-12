import Capacitor
import SwiftUI
import UIKit

struct PlannerUIModel: Decodable {
    struct Tabs: Decodable {
        let selected: String?
        let visible: Bool
        let mailLabel: String?
        let feedEnabled: Bool?
        let feedAccountOpen: Bool?
        let blocked: Bool
    }

    struct Header: Decodable, Equatable {
        struct HiddenModules: Decodable, Equatable {
            let count: Int
            let showing: Bool
        }
        let title: String
        let subtitle: String?
        let back: Bool
        let today: Bool
        let share: Bool
        let showSettings: Bool
        let showFeedAccount: Bool?
        let hiddenModules: HiddenModules?
        let profiles: [PlannerCourseProfileOption]?
    }

    let theme: String
    let textScale: CGFloat?
    let header: Header?
    let tabs: Tabs
    let settings: PlannerSettingsModel?
    let modules: PlannerModulesModel?
    let settingsPreviewVisible: Bool?
}

enum PlannerSegmentSlot: String { case calendar, feed, dualis }

struct PlannerSegmentLayout: Decodable {
    struct Frame: Decodable {
        let x: CGFloat
        let y: CGFloat
        let width: CGFloat
        let height: CGFloat
    }
    let label: String
    let items: [String]
    let selected: Int
    let frame: Frame
    let viewportWidth: CGFloat
    let moving: Bool
}

@objc(NativePlannerUIPlugin)
final class NativePlannerUIPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "NativePlannerUIPlugin"
    let jsName = "NativePlannerUI"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "render", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "layoutSegments", returnType: CAPPluginReturnPromise),
    ]

    @objc func render(_ call: CAPPluginCall) {
        guard let body = call.getString("model"),
              let model = try? JSONDecoder().decode(PlannerUIModel.self, from: Data(body.utf8)) else {
            call.reject("Invalid planner UI model")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self, let shell = (self.bridge?.viewController as? ViewController)?.plannerShell else {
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

    @objc func layoutSegments(_ call: CAPPluginCall) {
        guard let value = call.getString("slot"), let slot = PlannerSegmentSlot(rawValue: value) else {
            call.reject("Invalid planner segment slot")
            return
        }
        let layout: PlannerSegmentLayout?
        if let payload = call.getObject("layout") {
            guard let data = try? JSONSerialization.data(withJSONObject: payload),
                  let decoded = try? JSONDecoder().decode(PlannerSegmentLayout.self, from: data),
                  decoded.items.indices.contains(decoded.selected), decoded.items.count >= 2 else {
                call.reject("Invalid planner segment layout")
                return
            }
            layout = decoded
        } else {
            layout = nil
        }
        DispatchQueue.main.async { [weak self] in
            guard let shell = (self?.bridge?.viewController as? ViewController)?.plannerShell else {
                call.reject("Native planner shell unavailable")
                return
            }
            shell.layoutSegments(slot: slot, layout: layout)
            call.resolve()
        }
    }
}

// A single Capacitor controller follows the selected native destination. Moving it
// between hosts keeps the running web session, DOM and planner state intact.
private final class PlannerTabPage: UIViewController {
    var layoutChanged: (() -> Void)?

    override func viewDidLoad() {
        super.viewDidLoad()
        if #available(iOS 17.0, *) {
            registerForTraitChanges([UITraitHorizontalSizeClass.self]) { (page: PlannerTabPage, _) in
                page.updateTitleLayout()
            }
        }
    }

    override func viewIsAppearing(_ animated: Bool) {
        super.viewIsAppearing(animated)
        updateTitleLayout()
    }

    private func updateTitleLayout() {
        let large = traitCollection.userInterfaceIdiom == .pad && traitCollection.horizontalSizeClass == .regular
        navigationController?.navigationBar.prefersLargeTitles = large
        navigationItem.largeTitleDisplayMode = large ? .always : .never
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        layoutChanged?()
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        layoutChanged?()
    }
}

final class PlannerShellController: UIViewController, UITabBarDelegate, UITabBarControllerDelegate, UINavigationControllerDelegate {
    private struct WebInsets: Equatable {
        let system: UIEdgeInsets
        let content: UIEdgeInsets
        let calendarCaption: Bool
    }

    private let content: ViewController
    private let navigationBar = UINavigationBar()
    private let legacyNavigationItem = UINavigationItem()
    private var plannerTabs: UITabBarController?
    private var activePage: PlannerTabPage?
    private var navigationItemModel: UINavigationItem { activePage?.navigationItem ?? legacyNavigationItem }
    private var renderedHeader: PlannerUIModel.Header?
    private var selectedDestination: String?
    private let segmentControl = UISegmentedControl()
    private var segmentModel: (slot: PlannerSegmentSlot, layout: PlannerSegmentLayout)?
    private var segmentTitles: [String] = []
    private var segmentTextScale: CGFloat = 1
    private let tabBar = UITabBar()
    private let calendar = UITabBarItem(title: "Kalender", image: UIImage(systemName: "calendar"), tag: 0)
    private let dualis = UITabBarItem(title: "Dualis", image: UIImage(systemName: "graduationcap"), tag: 1)
    private let mail = UITabBarItem(title: "Mail", image: UIImage(systemName: "envelope"), tag: 2)
    private let feed = UITabBarItem(title: "Feed", image: UIImage(systemName: "newspaper"), tag: 3)
    private var tabHeight: NSLayoutConstraint!
    private var reservesNavigationSpace = false
    private var reservesTabSpace = false
    private var chromeCovered = false
    private var publishedInsets: WebInsets?
    private var visibleTabBottom: (size: CGSize, inset: CGFloat)?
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
        content.plannerShell = self
        if #available(iOS 17.0, *) {
            traitOverrides.preferredContentSizeCategory = .large
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("Use init(content:)") }

    override var childForStatusBarStyle: UIViewController? {
        chromeStyle == .unspecified ? (plannerTabs ?? (content as UIViewController)) : nil
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        chromeStyle == .dark ? .lightContent : .darkContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        if #available(iOS 26.0, *) {
            installSystemTabs()
        } else {
            installLegacyBars()
        }
        segmentControl.addTarget(self, action: #selector(segmentChanged), for: .valueChanged)
    }

    private func installLegacyBars() {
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
        navigationBar.items = [legacyNavigationItem]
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

    @available(iOS 26.0, *)
    private func installSystemTabs() {
        let controller = UITabBarController()
        plannerTabs = controller
        controller.mode = .tabSidebar
        controller.tabBarMinimizeBehavior = .never
        controller.view.tintColor = .systemRed
        controller.delegate = self

        addChild(controller)
        view.addSubview(controller.view)
        controller.view.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            controller.view.topAnchor.constraint(equalTo: view.topAnchor),
            controller.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            controller.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            controller.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        controller.didMove(toParent: self)
        renderSystemTabs(items: [calendar, dualis], selected: nil, hideTabs: true)
    }

    private func configureNavigation(_ navigation: UINavigationController) {
        let appearance = UINavigationBarAppearance()
        appearance.configureWithTransparentBackground()
        navigation.navigationBar.standardAppearance = appearance
        navigation.navigationBar.scrollEdgeAppearance = appearance
        navigation.navigationBar.compactAppearance = appearance
        navigation.navigationBar.compactScrollEdgeAppearance = appearance
        navigation.navigationBar.tintColor = .systemRed
        navigation.setNavigationBarHidden(true, animated: false)
    }

    @available(iOS 26.0, *)
    private func renderSystemTabs(items: [UITabBarItem], selected: String?, hideTabs: Bool) {
        guard let plannerTabs else { return }
        let identifiers = items.compactMap { destination(for: $0.tag) }
        if plannerTabs.tabs.map(\.identifier) != identifiers {
            let tabs = zip(items, identifiers).map { item, identifier in
                if let tab = plannerTabs.tab(forIdentifier: identifier) { return tab }
                return UITab(title: item.title ?? "", image: item.image, identifier: identifier) { [weak self] _ in
                    let page = PlannerTabPage()
                    page.layoutChanged = { [weak self, weak page] in
                        guard let self, self.activePage === page else { return }
                        self.updateWebInsets()
                    }
                    let navigation = UINavigationController(rootViewController: page)
                    self?.configureNavigation(navigation)
                    return navigation
                }
            }
            plannerTabs.setTabs(tabs, animated: false)
        }

        if let next = selected.flatMap({ plannerTabs.tab(forIdentifier: $0) }) ?? plannerTabs.tabs.first,
           plannerTabs.selectedTab !== next {
            plannerTabs.selectedTab = next
        }
        if plannerTabs.isTabBarHidden != hideTabs {
            plannerTabs.setTabBarHidden(hideTabs, animated: false)
        }
        mountContentInSelectedTab()
    }

    private func mountContentInSelectedTab() {
        guard let navigation = plannerTabs?.selectedViewController as? UINavigationController,
              let page = navigation.viewControllers.first as? PlannerTabPage, activePage !== page else { return }

        if content.parent != nil {
            content.willMove(toParent: nil)
            content.view.removeFromSuperview()
            content.removeFromParent()
        }
        activePage = page
        renderedHeader = nil
        page.addChild(content)
        page.view.addSubview(content.view)
        content.view.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            content.view.topAnchor.constraint(equalTo: page.view.topAnchor),
            content.view.leadingAnchor.constraint(equalTo: page.view.leadingAnchor),
            content.view.trailingAnchor.constraint(equalTo: page.view.trailingAnchor),
            content.view.bottomAnchor.constraint(equalTo: page.view.bottomAnchor),
        ])
        content.didMove(toParent: page)
    }

    @available(iOS 18.0, *)
    func tabBarController(_ tabBarController: UITabBarController, shouldSelectTab tab: UITab) -> Bool {
        !chromeCovered && !tabBarController.isTabBarHidden
    }

    @available(iOS 18.0, *)
    func tabBarController(_ tabBarController: UITabBarController, didSelectTab selectedTab: UITab, previousTab: UITab?) {
        mountContentInSelectedTab()
        sendAction?("tab", selectedTab.identifier)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        updateTabHeight()
        updateWebInsets()
        reconcileSegments()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        reconcileSettings()
    }

    private func updateTabHeight() {
        guard plannerTabs == nil else { return }
        let fitted = tabBar.sizeThatFits(CGSize(width: view.bounds.width, height: 0)).height
        let newHeight = reservesTabSpace ? max(fitted, 49 + view.safeAreaInsets.bottom) : 0
        if tabHeight.constant != newHeight { tabHeight.constant = newHeight }
    }

    private func updateWebInsets(force: Bool = false) {
        guard let contentView = content.viewIfLoaded, let window = contentView.window,
              contentView.bounds.height > 0 else { return }
        let system: UIEdgeInsets
        var safeContent: UIEdgeInsets
        let calendarCaption: Bool
        if #available(iOS 26.0, *), let plannerTabs {
            guard let activePage else { return }
            let tabSafeArea = contentView.convert(plannerTabs.contentLayoutGuide.layoutFrame, from: plannerTabs.view)
            let pageSafeArea = contentView.convert(activePage.view.safeAreaLayoutGuide.layoutFrame, from: activePage.view)
            let allowed = pageSafeArea.intersection(tabSafeArea)
            let systemFrame = contentView.convert(window.safeAreaLayoutGuide.layoutFrame, from: window)
            system = insets(from: systemFrame, in: contentView.bounds)
            safeContent = allowed.isEmpty ? contentView.safeAreaInsets : insets(from: allowed, in: contentView.bounds)
            let size = contentView.bounds.size
            if reservesTabSpace && !chromeCovered && !plannerTabs.isTabBarHidden {
                visibleTabBottom = (size, safeContent.bottom)
            } else if reservesTabSpace && chromeCovered,
                      let visibleTabBottom, visibleTabBottom.size == size {
                // Hiding the tabs for a sheet must not resize the calendar underneath it.
                safeContent.bottom = max(safeContent.bottom, visibleTabBottom.inset)
            }
            calendarCaption = activePage.traitCollection.userInterfaceIdiom == .pad
                && activePage.traitCollection.horizontalSizeClass == .regular
                && plannerTabs.sidebar.isHidden && !plannerTabs.isTabBarHidden
        } else {
            calendarCaption = false
            system = view.safeAreaInsets
            let top = reservesNavigationSpace ? max(system.top, navigationBar.frame.maxY) : system.top
            let bottom = max(system.bottom, tabHeight.constant)
            safeContent = UIEdgeInsets(top: top, left: system.left, bottom: bottom, right: system.right)
            let additional = chromeCovered ? .zero : UIEdgeInsets(
                top: top - system.top, left: 0, bottom: bottom - system.bottom, right: 0
            )
            if content.additionalSafeAreaInsets != additional { content.additionalSafeAreaInsets = additional }
        }

        // Reserve the bars' space in the app layout, while modal overlays use only the system safe area.
        let insets = WebInsets(system: system, content: safeContent, calendarCaption: calendarCaption)
        guard force || publishedInsets != insets else { return }
        publishedInsets = insets
        content.webView?.evaluateJavaScript("""
            (() => {
                const root = document.documentElement;
                root.dataset.plannerIosFullscreen = '';
                root.toggleAttribute('data-planner-calendar-caption', \(calendarCaption));
                root.style.setProperty('--planner-content-insets', '\(safeContent.top)px \(safeContent.right)px \(safeContent.bottom)px \(safeContent.left)px');
                root.style.setProperty('--planner-content-bottom', '\(safeContent.bottom)px');
                root.style.setProperty('--planner-system-top', '\(system.top)px');
                root.style.setProperty('--planner-system-right', '\(system.right)px');
                root.style.setProperty('--planner-system-bottom', '\(system.bottom)px');
                root.style.setProperty('--planner-system-left', '\(system.left)px');
                window.dispatchEvent(new Event('planner-segments-layout'));
            })();
            """, completionHandler: nil)
    }

    private func insets(from safeArea: CGRect, in bounds: CGRect) -> UIEdgeInsets {
        UIEdgeInsets(
            top: max(0, safeArea.minY - bounds.minY), left: max(0, safeArea.minX - bounds.minX),
            bottom: max(0, bounds.maxY - safeArea.maxY), right: max(0, bounds.maxX - safeArea.maxX)
        )
    }

    func contentSafeAreaDidChange() {
        guard plannerTabs != nil else { return }
        // UIKit updates the child and the tab guide in separate layout passes.
        DispatchQueue.main.async { [weak self] in self?.updateWebInsets() }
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
        let style: UIUserInterfaceStyle = selectedDestination == "mail" && !chromeCovered ? mailStyle : .unspecified
        activePage?.navigationController?.navigationBar.overrideUserInterfaceStyle = style
        plannerTabs?.tabBar.overrideUserInterfaceStyle = style
        guard style != chromeStyle else { return }
        chromeStyle = style
        navigationBar.overrideUserInterfaceStyle = style
        tabBar.overrideUserInterfaceStyle = style
        setNeedsStatusBarAppearanceUpdate()
    }

    func render(_ model: PlannerUIModel, sendAction: @escaping (String, Any?) -> Void) {
        self.sendAction = sendAction
        let textScale = model.textScale ?? 1
        if textScale != segmentTextScale {
            segmentTextScale = textScale
            let font = textScale > 1 ? UIFont.systemFont(ofSize: 13 * textScale) : nil
            let attributes = font.map { [NSAttributedString.Key.font: $0] }
            segmentControl.setTitleTextAttributes(attributes, for: .normal)
            segmentControl.setTitleTextAttributes(attributes, for: .selected)
        }
        overrideUserInterfaceStyle = model.theme == "dark" ? .dark : model.theme == "light" ? .light : .unspecified
        settingsController?.overrideUserInterfaceStyle = overrideUserInterfaceStyle
        reservesNavigationSpace = model.header != nil
        reservesTabSpace = model.tabs.visible
        chromeCovered = model.tabs.blocked
        let accountOpen = model.tabs.feedAccountOpen == true
        let hideTabs = !reservesTabSpace || chromeCovered || accountOpen
        selectedDestination = model.tabs.selected
        var items = [calendar]
        if model.tabs.feedEnabled == true { items.append(feed) }
        items.append(dualis)
        if model.tabs.mailLabel != nil { items.append(mail) }
        mail.accessibilityLabel = model.tabs.mailLabel

        if #available(iOS 26.0, *) {
            renderSystemTabs(items: items, selected: selectedDestination, hideTabs: hideTabs)
            let navigation = activePage?.navigationController
            let hideHeader = !reservesNavigationSpace
            if let navigation, navigation.isNavigationBarHidden != hideHeader {
                navigation.setNavigationBarHidden(hideHeader, animated: false)
            }
        } else {
            if tabBar.items != items { tabBar.setItems(items, animated: false) }
            tabBar.selectedItem = items.first { destination(for: $0.tag) == selectedDestination }
            tabBar.isHidden = hideTabs
            navigationBar.isHidden = !reservesNavigationSpace
        }
        renderHeader(model.header)
        let headerBar = activePage?.navigationController?.navigationBar ?? navigationBar
        headerBar.isUserInteractionEnabled = !chromeCovered && !accountOpen
        headerBar.accessibilityElementsHidden = chromeCovered || accountOpen
        headerBar.alpha = chromeCovered || accountOpen ? 0.62 : 1
        updateChromeStyle()
        updateTabHeight()
        view.layoutIfNeeded()
        updateWebInsets(force: true)
        desiredSettings = model.settings
        desiredModules = model.modules
        settingsPreviewVisible = model.settingsPreviewVisible == true
        if desiredSettings == nil { closingSettings = false }
        reconcileSettings()
        reconcileSegments()
    }

    func layoutSegments(slot: PlannerSegmentSlot, layout: PlannerSegmentLayout?) {
        if let layout {
            segmentModel = (slot, layout)
        } else if segmentModel?.slot == slot {
            segmentModel = nil
        }
        reconcileSegments()
    }

    private func reconcileSegments() {
        guard let (slot, layout) = segmentModel, reservesTabSpace, !chromeCovered,
              selectedDestination == slot.rawValue, let host = content.viewIfLoaded,
              let webView = content.webView, webView.window != nil, layout.viewportWidth > 0 else {
            segmentControl.isHidden = true
            return
        }
        let scale = webView.bounds.width / layout.viewportWidth
        let frame = layout.frame
        let rect = webView.convert(CGRect(x: frame.x * scale, y: frame.y * scale,
                                         width: frame.width * scale, height: frame.height * scale), to: host)
        guard !rect.isEmpty, rect.intersects(webView.convert(webView.bounds, to: host)) else {
            segmentControl.isHidden = true
            return
        }
        if segmentControl.superview !== host { host.addSubview(segmentControl) }
        if segmentTitles != layout.items {
            segmentTitles = layout.items
            segmentControl.removeAllSegments()
            for (index, title) in segmentTitles.enumerated() {
                segmentControl.insertSegment(withTitle: title, at: index, animated: false)
            }
        }
        segmentControl.accessibilityLabel = layout.label
        if segmentControl.selectedSegmentIndex != layout.selected {
            segmentControl.selectedSegmentIndex = layout.selected
        }
        let height = min(rect.height, max(36, segmentControl.intrinsicContentSize.height))
        segmentControl.frame = CGRect(x: rect.minX, y: rect.midY - height / 2, width: rect.width, height: height)
        segmentControl.isUserInteractionEnabled = !layout.moving
        segmentControl.accessibilityElementsHidden = layout.moving
        segmentControl.isHidden = false
    }

    @objc private func segmentChanged() {
        let index = segmentControl.selectedSegmentIndex
        guard let (slot, layout) = segmentModel, !segmentControl.isHidden, layout.items.indices.contains(index) else { return }
        // The WebView owns the pager state. Use its existing action.
        content.webView?.evaluateJavaScript("""
            document.querySelector('[data-ios-segments="\(slot.rawValue)"] [data-segment-index="\(index)"]')?.click()
            """, completionHandler: nil)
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
            let normalText = UITraitCollection(preferredContentSizeCategory: .large)
            titleView.font = .preferredFont(forTextStyle: .headline, compatibleWith: normalText)
            titleView.text = header.title
            let subtitleView = UILabel()
            subtitleView.font = .preferredFont(forTextStyle: .caption1, compatibleWith: normalText)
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
        if header.today { leading.append(button("Heute", symbol: plannerTabs == nil ? nil : "calendar.badge.clock", action: "today")) }
        navigationItemModel.leftBarButtonItems = leading

        var trailing: [UIBarButtonItem] = []
        if header.showSettings {
            let settings = button("Einstellungen", symbol: "gearshape", action: "openSettings")
            if #available(iOS 26.0, *) { settings.sharesBackground = false }
            trailing.append(settings)
        }
        if header.showFeedAccount == true {
            let account = button("Feed-Konto", symbol: "person.crop.circle", action: "openFeedAccount")
            account.accessibilityIdentifier = "feed-account-button"
            trailing.append(account)
        }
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

    private func profileMenu(_ profiles: [PlannerCourseProfileOption]) -> UIBarButtonItem {
        let selection = profiles.map { profile in
            UIAction(title: profile.primary ? "\(profile.label) · Hauptprofil" : profile.label,
                     state: profile.selected ? .on : .off) { [weak self] _ in
                self?.sendAction?("viewProfile", profile.id)
            }
        }
        let manage = UIAction(title: "Profile verwalten", image: UIImage(systemName: "gearshape")) { [weak self] _ in
            self?.sendAction?("manageProfiles", nil)
        }
        let children: [UIMenuElement] = [UIMenu(options: .displayInline, children: selection), manage]
        let item = UIBarButtonItem(image: UIImage(systemName: "rectangle.on.rectangle"), menu: UIMenu(children: children))
        item.accessibilityLabel = "Kursprofile"
        return item
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        if let id = destination(for: item.tag) { sendAction?("tab", id) }
    }

    private func destination(for tag: Int) -> String? {
        switch tag {
        case 0: return "calendar"
        case 1: return "dualis"
        case 2: return "mail"
        case 3: return "feed"
        default: return nil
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
            sheet.navigationItem.backButtonDisplayMode = .minimal
            sheet.navigationItem.rightBarButtonItem = UIBarButtonItem(
                title: "Fertig", style: .done, target: self, action: #selector(closeSettings)
            )
            let navigation = UINavigationController(rootViewController: sheet)
            navigation.delegate = self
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
            let page = UIHostingController(rootView: PlannerModulesForm(store: store, textSize: desiredSettings?.textSize ?? "standard"))
            page.title = "Module und Wahlkurse"
            page.navigationItem.largeTitleDisplayMode = .always
            navigation.pushViewController(page, animated: animated)
        } else if modulesStore != nil {
            modulesStore = nil
            navigation.popToRootViewController(animated: animated)
        }
    }

    func navigationController(_ navigationController: UINavigationController, didShow viewController: UIViewController, animated: Bool) {
        guard navigationController === settingsController, navigationController.viewControllers.count == 1,
              modulesStore != nil else { return }
        modulesStore = nil
        desiredModules = nil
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
