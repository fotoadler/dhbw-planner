import SwiftUI
import WidgetKit

/// Standalone simulator screenshot app, never part of the shipping target.
/// Shows the production accessory view with deterministic, ongoing lectures.
@main
struct LockScreenPreviewApp: App {
    var body: some Scene { WindowGroup { LockScreenPreview() } }
}

struct LockScreenPreview: View {
    private var entry: PlannerWidgetEntry {
        let iso = ISO8601DateFormatter()
        let now = iso.date(from: "2026-11-14T09:15:00Z")!
        func event(_ title: String, _ start: String, _ end: String, _ room: String) -> PlannerEvent {
            .init(title: title, start: iso.date(from: start)!.timeIntervalSince1970 * 1000,
                  end: iso.date(from: end)!.timeIntervalSince1970 * 1000, room: room)
        }
        let events = [
            event("Statistik", "2026-11-14T07:00:00Z", "2026-11-14T08:30:00Z", "RV 102"),
            event("Medienwirtschaft", "2026-11-14T08:45:00Z", "2026-11-14T10:15:00Z", "RV 201"),
            event("Marketing", "2026-11-14T10:30:00Z", "2026-11-14T12:00:00Z", "RV 203")
        ]
        return .init(date: now, snapshot: .init(unlocked: true, profileId: "preview", course: "RV-WMKMM24B",
            updatedAt: now.timeIntervalSince1970 * 1000,
            days: [.init(date: "2026-11-14", known: true, events: events)]))
    }
    private var widget: some View {
        PlannerAccessoryWidget(entry: entry)
            .frame(width: 170, height: 76)
    }
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            VStack(spacing: 0) {
                HStack(spacing: 6) {
                    Image(systemName: "lock.fill")
                    Text("SPERRBILDSCHIRM-VORSCHAU").tracking(1)
                }.font(.system(size: 10, weight: .semibold)).foregroundStyle(.gray).padding(.top, 35)
                Text("Samstag, 14. November").font(.system(size: 17, weight: .medium)).padding(.top, 37)
                Color.clear.frame(height: 26).padding(.top, 12)
                Text("10:15").font(.system(size: 100, weight: .light, design: .rounded)).monospacedDigit()
                    .padding(.top, 2)
                HStack {
                    widget
                    Spacer(minLength: 0)
                }.frame(width: 290, height: 85).padding(.top, 12)
                Spacer()
                VStack(alignment: .leading, spacing: 12) {
                    Text("DHBW Planner · Rechteckig").font(.system(size: 20, weight: .semibold))
                    Text("Simulierter Stundenplan").font(.system(size: 12, weight: .semibold)).foregroundStyle(.gray)
                    Text("Jetzt: Medienwirtschaft\n09:45–11:15 Uhr · RV 201\nDanach: Marketing ab 11:30 Uhr")
                        .font(.system(size: 14)).lineSpacing(5)
                    Text("Native Widget-Ansicht in einer Simulator-Test-App.\nDie Platzierung dient der Vorschau.")
                        .font(.system(size: 11)).foregroundStyle(.gray).lineSpacing(3)
                }.frame(maxWidth: .infinity, alignment: .leading).padding(24)
                    .background(Color(white: 0.09), in: RoundedRectangle(cornerRadius: 24))
                    .padding(.bottom, 28)
            }.padding(.horizontal, 28)
        }
        .foregroundStyle(.white).preferredColorScheme(.dark)
        .onAppear { exportWidget() }
    }
    @MainActor private func exportWidget() {
        let output = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Documents/widget-preview")
        try? FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
        let content = PlannerAccessoryWidget(entry: entry)
            .frame(width: 160, height: 72)
            .padding(8).background(Color.black)
            .environment(\.colorScheme, .dark).environment(\.dynamicTypeSize, .large)
        let renderer = ImageRenderer(content: content); renderer.scale = 4
        if let png = renderer.uiImage?.pngData() { try? png.write(to: output.appendingPathComponent("rectangular.png")) }
    }
}
