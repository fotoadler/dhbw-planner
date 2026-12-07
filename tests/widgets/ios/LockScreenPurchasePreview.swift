import SwiftUI
import WidgetKit

/// Standalone asset renderer; never include this app in the shipping target.
/// Public source, retrieved 18 November 2026:
/// https://api.dhbw.app/rapla/lectures/RV-WMKMM25A/events?archived=true
@main struct LockScreenPurchasePreview: App {
    var body: some Scene { WindowGroup { Color.black.onAppear { export() } } }
    @MainActor private func export() {
        let iso = ISO8601DateFormatter()
        let now = iso.date(from: "2026-11-18T09:00:00Z")!
        func event(_ title: String, _ start: String, _ end: String) -> PlannerEvent {
            .init(title: title, start: iso.date(from: start)!.timeIntervalSince1970 * 1000,
                  end: iso.date(from: end)!.timeIntervalSince1970 * 1000, room: "WS17-0.10 Hörsaal")
        }
        let events = [
            event("Grundlagen der Makroökonomik", "2026-11-18T08:00:00Z", "2026-11-18T11:15:00Z"),
            event("Handels- und Gesellschaftsrecht", "2026-11-18T12:15:00Z", "2026-11-18T15:30:00Z")
        ]
        let snapshot = PlannerSnapshot(unlocked: true, profileId: "preview", course: "RV-WMKMM25A",
            updatedAt: now.timeIntervalSince1970 * 1000, days: [.init(date: "2026-11-18", known: true, events: events)],
            upcoming: .init(events: events, complete: true))
        let entry = PlannerWidgetEntry(date: now, snapshot: snapshot)
        let content = HStack(spacing: 12) {
            PlannerAccessoryWidget(entry: entry, role: .current).frame(width: 144, height: 56)
            PlannerAccessoryWidget(entry: entry, role: .after).frame(width: 144, height: 56)
        }.padding(12).background(Color.black)
            .environment(\.colorScheme, .dark).environment(\.dynamicTypeSize, .large)
        let renderer = ImageRenderer(content: content); renderer.scale = 4
        let output = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Documents/widget-lock-screen-ios.png")
        if let png = renderer.uiImage?.pngData() { try! png.write(to: output) }
    }
}
