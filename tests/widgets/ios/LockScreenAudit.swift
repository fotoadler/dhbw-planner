import SwiftUI
import WidgetKit
import UIKit

/// Standalone simulator QA, never part of the shipping extension.
@main
struct LockScreenAuditApp: App {
    var body: some Scene { WindowGroup { Color.clear.onAppear { runAudit() } } }

    @MainActor private func runAudit() {
        let output = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Documents/lock-screen-audit")
        try! FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
        let now = ISO8601DateFormatter().date(from: "2026-11-14T09:00:00Z")!
        let start = now.addingTimeInterval(1800), end = now.addingTimeInterval(7200)
        let lecture = PlannerEvent(title: "Kommunikationswissenschaftliche Forschungsmethoden",
            start: start.timeIntervalSince1970 * 1000, end: end.timeIntervalSince1970 * 1000, room: "RV 201 · Marienplatz")
        func shifted(_ days: Double, title: String) -> PlannerEvent {
            .init(title: title, start: start.addingTimeInterval(days * 86400).timeIntervalSince1970 * 1000,
                  end: end.addingTimeInterval(days * 86400).timeIntervalSince1970 * 1000, room: "RV 203")
        }
        let following = PlannerEvent(title: "Marketing", start: now.addingTimeInterval(10800).timeIntervalSince1970 * 1000,
            end: now.addingTimeInterval(16200).timeIntervalSince1970 * 1000, room: "RV 205")
        let tomorrow = shifted(1, title: "Medienwirtschaft"), later = shifted(40, title: "Nächster Theorieblock")
        let nextYear = shifted(50, title: "Forschungsmethoden")
        func entry(_ state: String, at date: Date = now) -> PlannerWidgetEntry {
            let events = ["upcoming", "ongoing", "finished", "unknown", "locked"].contains(state) ? [lecture, following] :
                state == "no-room" ? [PlannerEvent(title: lecture.title, start: lecture.start, end: lecture.end, room: "")] : []
            var snapshot = PlannerSnapshot(unlocked: !["locked", "future-locked"].contains(state), profileId: "main + ü",
                course: "RV-WMKMM24B", updatedAt: now.timeIntervalSince1970 * 1000,
                days: ["expired", "later"].contains(state) ? [] : [.init(date: "2026-11-14", known: state != "unknown", events: events)])
            switch state {
            case "pair", "future-locked": snapshot.upcoming = .init(events: [following, lecture], complete: true)
            case "tomorrow": snapshot.upcoming = .init(events: [later, tomorrow], complete: true)
            case "later": snapshot.upcoming = .init(events: [nextYear, later], complete: true)
            case "none-planned": snapshot.upcoming = .init(events: [], complete: true)
            case "partial": snapshot.upcoming = .init(events: [lecture], complete: false)
            default: break
            }
            return .init(date: date, snapshot: snapshot)
        }
        func presentation(_ state: String, _ role: PlannerAccessoryRole = .current, at date: Date = now) -> PlannerAccessoryPresentation {
            .init(entry: entry(state, at: date), role: role)
        }
        var failures = [String]()
        func check(_ condition: Bool, _ message: String) { if !condition { failures.append(message) } }
        func linkedDay(_ value: PlannerAccessoryPresentation) -> String? {
            value.link.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }?.queryItems?.first { $0.name == "date" }?.value
        }
        check(presentation("upcoming").event?.title == lecture.title && !presentation("upcoming").ongoing, "Upcoming lecture missing")
        check(presentation("ongoing", at: start).ongoing, "Lecture must become ongoing exactly at its start")
        check(presentation("finished", at: following.endDate).event == nil && presentation("finished", at: following.endDate).compactTitle == "Geschafft", "Ended lectures remain visible")
        check(presentation("free").title == "Vorlesungsfrei", "Legacy free day mislabelled")
        for state in ["locked", "unknown", "expired", "future-locked"] {
            for role in PlannerAccessoryRole.allCases {
                let value = presentation(state, role)
                check(value.event == nil && !value.hidden, "Missing/locked data confused with an empty schedule: \(state)/\(role)")
                check(!value.accessibilityLabel.contains(lecture.title) && !value.accessibilityLabel.contains(following.title), "Cached details exposed: \(state)/\(role)")
            }
        }
        check(presentation("locked").link?.absoluteString == "dhbwplanner://support", "Locked widget must open support")
        let profile = URLComponents(url: presentation("pair", .after).link!, resolvingAgainstBaseURL: false)!.queryItems?.first { $0.name == "profile" }?.value
        check(profile == "main + ü", "Profile link must round-trip")
        check(presentation("pair").event?.title == lecture.title && presentation("pair", .after).event?.title == following.title, "Roles do not select the first two sorted events")
        check(presentation("pair", .after).timeCaption == "Danach", "Second widget header missing")
        check(presentation("pair", at: end).event?.title == following.title, "Current widget did not advance exactly at lecture end")
        let last = presentation("pair", .after, at: end)
        check(last.hidden && last.link == nil && last.accessibilityLabel.isEmpty, "Empty second widget retained content or explicit action")
        check(presentation("none-planned", .after).hidden && presentation("none-planned").title == "Keine Vorlesung geplant", "Complete empty course state incorrect")
        check(presentation("partial", .after).needsData && !presentation("partial", .after).hidden, "Incomplete cache claimed there was no following lecture")
        check(presentation("tomorrow").event?.title == tomorrow.title && presentation("tomorrow", .after).event?.title == later.title, "Cross-day selection failed")
        check(presentation("tomorrow").timeCaption == "Morgen" && linkedDay(presentation("tomorrow")) == "2026-11-15", "Tomorrow caption/link incorrect")
        check(presentation("later").event?.title == later.title && linkedDay(presentation("later")) == "2026-12-24", "Event beyond the 14-day Home Screen horizon missing")
        check(presentation("later", .after).timeCaption.contains("03.01.27") && linkedDay(presentation("later", .after)) == "2027-01-03", "Next-year date missing")
        check(presentation("later").accessibilityLabel.contains("24. Dezember 2026"), "VoiceOver is missing the event date")
        let midnight = ISO8601DateFormatter().date(from: "2026-11-14T23:30:00Z")!
        check(presentation("tomorrow", at: midnight).event?.title == tomorrow.title && presentation("tomorrow", at: midnight).timeCaption == "Ab", "Berlin midnight did not preserve the next event")
        check(presentation("upcoming", at: midnight).needsData, "Expired legacy snapshot claimed an empty day")
        let legacyJSON = "{\"unlocked\":true,\"profileId\":\"main\",\"course\":\"\",\"updatedAt\":0,\"days\":[]}"
        check((try? JSONDecoder().decode(PlannerSnapshot.self, from: Data(legacyJSON.utf8))) != nil, "Pre-update snapshot no longer decodes")
        let unpaidPreview = PlannerTimeline.previewEntry(snapshot: .empty, now: now)
        let paidPreview = PlannerTimeline.previewEntry(snapshot: entry("pair").snapshot, now: now)
        for role in PlannerAccessoryRole.allCases {
            let unpaid = PlannerAccessoryPresentation(entry: unpaidPreview, role: role)
            check(unpaid.event == nil && unpaid.title == "Widgets freischalten" && unpaid.link?.absoluteString == "dhbwplanner://support", "Gallery bypassed purchase gate: \(role)")
            check(PlannerAccessoryPresentation(entry: paidPreview, role: role).event != nil, "Paid gallery preview missing: \(role)")
        }

        let states = ["upcoming", "ongoing", "finished", "free", "unknown", "locked", "no-room", "expired", "pair", "tomorrow", "later", "none-planned", "partial", "future-locked"]
        let layouts: [(CGFloat, CGFloat)] = [(160, 72), (144, 56)]
        var checked = 0, transparent = 0
        for state in states {
            let value = entry(state, at: state == "ongoing" || state == "pair" ? start : state == "finished" ? following.endDate : now)
            for role in PlannerAccessoryRole.allCases {
                let hidden = PlannerAccessoryPresentation(entry: value, role: role).hidden
                for type in DynamicTypeSize.allCases {
                    for scheme in [ColorScheme.dark, .light] {
                      for (width, height) in layouts {
                        let content = PlannerAccessoryWidget(entry: value, role: role)
                            .frame(width: width, height: height).padding(8)
                            .environment(\.dynamicTypeSize, type).environment(\.colorScheme, scheme)
                        let renderer = ImageRenderer(content: content); renderer.scale = 2
                        guard let picture = renderer.uiImage, let cg = picture.cgImage else {
                            failures.append("Missing render: \(state)/\(role)/\(type)/\(scheme)"); continue
                        }
                        let w = cg.width, h = cg.height
                        var bytes = [UInt8](repeating: 0, count: w * h * 4)
                        let context = CGContext(data: &bytes, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
                        context.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
                        var outside = 0, visible = 0
                        for y in 0..<h { for x in 0..<w {
                            let alpha = bytes[(y * w + x) * 4 + 3]
                            if alpha > 0 { visible += 1 }
                            if (x < 14 || x >= w - 14 || y < 14 || y >= h - 14) && alpha > 32 { outside += 1 }
                        } }
                        check(outside <= 4, "Overflow \(outside) pixels: \(state)/\(role)/\(type)/\(scheme)")
                        if hidden {
                            check(visible == 0, "Transparent widget still paints \(visible) pixels: \(state)/\(type)/\(scheme)")
                            transparent += 1
                        } else {
                            check(visible > 0, "Visible widget rendered blank: \(state)/\(role)/\(type)/\(scheme)")
                        }
                        checked += 1
                        if [.large, .accessibility5].contains(type) && scheme == .dark {
                            let preview = ImageRenderer(content: content.background(Color.black)); preview.scale = 3
                            if let png = preview.uiImage?.pngData() {
                                try! png.write(to: output.appendingPathComponent("\(role)-\(state)-\(type)-\(Int(width))x\(Int(height)).png"))
                            }
                        }
                      }
                    }
                }
            }
        }
        let report = "Rendered \(checked) accessory layouts (2 roles, \(states.count) states, 12 type sizes, light/dark, 2 dimensions).\n" +
            "Verified \(transparent) fully transparent renders.\n" +
            (failures.isEmpty ? "PASS: ordered cross-day selection, boundaries, privacy, event-day links, Berlin midnight, legacy decoding, transparency and render bounds.\n" : failures.joined(separator: "\n"))
        try! report.write(to: output.appendingPathComponent("report.txt"), atomically: true, encoding: .utf8)
    }
}
