import SwiftUI

extension DynamicTypeSize {
    static func plannerSize(_ textSize: String) -> Self {
        switch textSize {
        case "large": return .xLarge
        case "extra-large": return .xxLarge
        default: return .large
        }
    }
}


struct PlannerCourseProfileOption: Decodable, Equatable, Identifiable {
    let id: String
    let label: String
    let primary: Bool
    let selected: Bool
}

struct PlannerSettingsModel: Decodable, Equatable {
    struct Option: Decodable, Equatable {
        let value: String
        let label: String
    }

    struct Links: Decodable, Equatable {
        let feedback: URL
        let github: URL
        let privacy: URL
        let partner: URL
    }

    let profiles: [PlannerCourseProfileOption]
    let course: String
    let source: String
    let updatedAt: String?
    let raplaLink: String?
    let raplaError: Bool
    let theme: String
    let themeOptions: [Option]
    let textSize: String
    let textSizeOptions: [Option]
    let calendarView: String
    let calendarOptions: [Option]
    let mensa: String
    let mensaOptions: [Option]
    let morningEnabled: Bool
    let morningTime: String
    let highlightOnlineEvents: Bool
    let dualisProtection: Bool?
    let dualisProtectionMessage: String?
    let liveEnabled: Bool
    let reminderEnabled: Bool
    let reminderMinutes: Int
    let supportCopy: String
    let restoreBusy: Bool
    let usageAvailable: Bool?
    let restoreMessage: String
    let links: Links
}

final class PlannerSettingsStore: ObservableObject {
    @Published var model: PlannerSettingsModel {
        didSet {
            if !editingReminder && oldValue.reminderMinutes != model.reminderMinutes {
                reminderDraft = String(model.reminderMinutes)
            }
        }
    }
    @Published var reminderDraft: String
    private var editingReminder = false
    let send: (String, Any?) -> Void

    init(model: PlannerSettingsModel, send: @escaping (String, Any?) -> Void) {
        self.model = model
        reminderDraft = String(model.reminderMinutes)
        self.send = send
    }

    func binding<Value>(_ name: String, _ keyPath: KeyPath<PlannerSettingsModel, Value>) -> Binding<Value> {
        Binding(get: { self.model[keyPath: keyPath] }, set: { self.send(name, $0) })
    }

    func setReminderEditing(_ editing: Bool) {
        if editing { editingReminder = true }
        else { finishReminderEditing() }
    }

    func finishReminderEditing() {
        guard editingReminder else { return }
        editingReminder = false
        send("reminderMinutes", reminderDraft)
    }

    func updateReminderDraft(_ value: String) {
        reminderDraft = value
        if let minutes = Int(value) { send("reminderMinutes", minutes) }
    }
}

struct PlannerSettingsForm: View {
    @ObservedObject var store: PlannerSettingsStore
    @Environment(\.colorScheme) private var colorScheme
    @State private var raplaDraft = ""
    @State private var profileToDelete: PlannerCourseProfileOption?
    @State private var confirmProfileDelete = false
    @FocusState private var editingReminder: Bool

    private var model: PlannerSettingsModel { store.model }
    private var settingsTextSize: DynamicTypeSize { .plannerSize(model.textSize) }

    var body: some View {
        Form {
            Section {
                if model.profiles.isEmpty {
                    HStack {
                        Text(model.course)
                        Spacer()
                        Text(model.source).foregroundStyle(.secondary)
                    }
                } else {
                    ForEach(model.profiles) { profile in
                        VStack(alignment: .leading, spacing: 0) {
                            HStack(spacing: 0) {
                                Button { store.send("viewProfile", profile.id) } label: {
                                    HStack {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(profile.label).foregroundStyle(.primary)
                                            if profile.primary { Text("Hauptprofil").font(.footnote).foregroundStyle(.secondary) }
                                        }
                                        Spacer(minLength: 4)
                                        if profile.selected {
                                            Image(systemName: "checkmark").foregroundStyle(.tint).accessibilityHidden(true)
                                        }
                                    }
                                    .frame(minHeight: 44)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                .accessibilityAddTraits(profile.selected ? .isSelected : [])
                                if !profile.primary {
                                    Button { store.send("makePrimary", profile.id) } label: {
                                        Image(systemName: "star").frame(width: 44, height: 44).contentShape(Rectangle())
                                    }
                                    .buttonStyle(.borderless)
                                    .accessibilityLabel("\(profile.label) als Hauptprofil festlegen")
                                    Button {
                                        profileToDelete = profile
                                        confirmProfileDelete = true
                                    } label: {
                                        Image(systemName: "trash").frame(width: 44, height: 44).contentShape(Rectangle())
                                    }
                                    .buttonStyle(.borderless)
                                    .accessibilityLabel("Profil \(profile.label) löschen")
                                }
                            }
                            detailButton("Module auswählen", action: "modules", value: profile.id)
                                .buttonStyle(.borderless)
                                .accessibilityLabel("Module auswählen für \(profile.label)")
                        }
                    }
                }
                Button { store.send("addCourse", nil) } label: {
                    Label("Kurs hinzufügen", systemImage: "plus")
                }
                if let savedLink = model.raplaLink {
                    DisclosureGroup("Rapla-Link bearbeiten") {
                        TextField("Rapla-Link", text: $raplaDraft)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        if model.raplaError {
                            Text("Link ungültig — „user“/„file“ oder „key“/„salt“ fehlen.")
                                .font(.footnote).foregroundStyle(.red)
                        }
                        if raplaDraft != savedLink {
                            Button("Link übernehmen") { store.send("raplaLink", raplaDraft) }
                        }
                    }
                }
                if model.profiles.isEmpty { detailButton("Module auswählen", action: "modules") }
            } header: { Text("Dein Stundenplan") } footer: {
                if let updatedAt = model.updatedAt { Text("Stundenplan aktualisiert: \(updatedAt)") }
            }

            Section("Unterstützen") {
                supportCard
                    .listRowInsets(EdgeInsets(top: 3, leading: 3, bottom: 3, trailing: 3))
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
            }

            Section {
                Button { store.send("restore", nil) } label: {
                    Label("Käufe wiederherstellen", systemImage: "arrow.clockwise")
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .contentShape(Rectangle())
                }
                .disabled(model.restoreBusy)
                if !model.restoreMessage.isEmpty {
                    Text(model.restoreMessage).font(.footnote).foregroundStyle(.secondary)
                }
            }

            Section("Allgemein") {
                picker("Design", value: store.binding("themeMode", \.theme), options: model.themeOptions)
                picker("Schriftgröße", value: store.binding("textSize", \.textSize), options: model.textSizeOptions)
                picker("Kalenderstart", value: store.binding("defaultCalendarView", \.calendarView), options: model.calendarOptions)
                Toggle("Online-Termine farblich markieren", isOn: store.binding("highlightOnlineEvents", \.highlightOnlineEvents))
                picker("Mensa-Speiseplan", value: store.binding("mensa", \.mensa), options: model.mensaOptions)
                if let enabled = model.dualisProtection {
                    Button { store.send("dualisProtection", !enabled) } label: {
                        HStack {
                            Text("Dualis mit Gerätesperre schützen")
                            Spacer()
                            Text(enabled ? "An" : "Aus").foregroundStyle(.secondary)
                        }
                    }
                }
                if let message = model.dualisProtectionMessage, !message.isEmpty {
                    Text(message).font(.footnote).foregroundStyle(.secondary)
                }
                if model.usageAvailable == true {
                    Button { store.send("usageSettings", nil) } label: {
                        Label("Nutzungsstatistik", systemImage: "chart.bar")
                    }
                }
            }

            Section("Mitteilungen") {
                Toggle("Tagesübersicht am Morgen", isOn: store.binding("morningEnabled", \.morningEnabled))
                if model.morningEnabled {
                    DatePicker("Uhrzeit", selection: morningTime, displayedComponents: .hourAndMinute)
                        .environment(\.timeZone, Self.clock.timeZone)
                }
                Toggle("Live-Aktivität", isOn: store.binding("liveEnabled", \.liveEnabled))
                Toggle("Vorlesungserinnerung", isOn: store.binding("reminderEnabled", \.reminderEnabled))
                if model.reminderEnabled {
                    HStack {
                        Text("Minuten vorher")
                        Spacer()
                        TextField("Minuten vorher", text: Binding(
                            get: { store.reminderDraft }, set: store.updateReminderDraft
                        ))
                            .keyboardType(.numberPad)
                            .multilineTextAlignment(.trailing)
                            .foregroundStyle(.secondary)
                            .focused($editingReminder)
                            .frame(maxWidth: 72)
                        Stepper("Minuten vorher", onIncrement: { adjustReminder(by: 1) }, onDecrement: { adjustReminder(by: -1) })
                            .labelsHidden()
                    }
                }
            }

            Section {
                Link(destination: model.links.feedback) { Label("Feedback senden", systemImage: "envelope") }
                Link(destination: model.links.github) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Projekt auf GitHub öffnen")
                        Text("Code ansehen und mitwirken")
                            .font(.footnote)
                            .foregroundStyle(Color(uiColor: .secondaryLabel))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                Link("Datenschutz", destination: model.links.privacy)
            } header: {
                Text("Über die App")
            } footer: {
                Link(destination: model.links.partner) {
                    Text("Mit freundlicher Unterstützung von \(Text("dhbw.app").underline())")
                        .foregroundStyle(Color(uiColor: .secondaryLabel))
                        .textCase(nil)
                }
            }
        }
        .dynamicTypeSize(settingsTextSize)
        .tint(Color(uiColor: .systemRed))
        .alert("Profil löschen?", isPresented: $confirmProfileDelete, presenting: profileToDelete) { profile in
            Button("Abbrechen", role: .cancel) {}
            Button("Löschen", role: .destructive) { store.send("removeProfile", profile.id) }
        } message: { profile in
            Text("„\(profile.label)“ aus deinen Kursprofilen entfernen?")
        }
        .onAppear { raplaDraft = model.raplaLink ?? "" }
        .onChange(of: model.raplaLink) { value in raplaDraft = value ?? "" }
        .onChange(of: editingReminder) { store.setReminderEditing($0) }
    }

    private func picker(_ title: String, value: Binding<String>, options: [PlannerSettingsModel.Option]) -> some View {
        let selectedLabel = options.first { $0.value == value.wrappedValue }?.label ?? ""
        return Menu {
            Picker(title, selection: value) {
                ForEach(options, id: \.value) { option in Text(option.label).tag(option.value) }
            }
            .pickerStyle(.inline)
        } label: {
            HStack {
                Text(title).foregroundColor(Color(uiColor: .label))
                Spacer(minLength: 12)
                Text(selectedLabel)
                    .fontWeight(.medium)
                    .foregroundColor(Color(uiColor: .label))
                    .multilineTextAlignment(.trailing)
                Image(systemName: "chevron.up.chevron.down")
                    .font(.caption2.weight(.semibold))
                    .foregroundColor(Color(uiColor: .secondaryLabel))
            }
            .contentShape(Rectangle())
        }
        .tint(Color(uiColor: .label))
        .accessibilityLabel(title)
        .accessibilityValue(selectedLabel)
    }

    private func detailButton(_ title: String, action: String, value: String? = nil) -> some View {
        Button { store.send(action, value) } label: {
            HStack {
                Text(title).foregroundStyle(.primary)
                Spacer()
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
            }
            .contentShape(Rectangle())
        }
    }

    private func adjustReminder(by offset: Int) {
        let current = min(120, max(1, Int(store.reminderDraft) ?? model.reminderMinutes))
        let next = min(120, max(1, current + offset))
        store.updateReminderDraft(String(next))
        editingReminder = false
    }

    private var supportCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(model.supportCopy)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if settingsTextSize == .xxLarge {
                VStack(spacing: 8) { supportBenefits }
            } else {
                HStack(spacing: 8) { supportBenefits }
            }
            Button { store.send("support", nil) } label: {
                Text("App unterstützen")
                    .font(.headline)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity, minHeight: 32, alignment: .center)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderedProminent)
        }
        .padding(16)
        .background {
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .fill(Color(uiColor: .secondarySystemGroupedBackground))
        }
        .overlay {
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .strokeBorder(Color(uiColor: .systemRed).opacity(0.22), lineWidth: 1)
                .allowsHitTesting(false)
        }
    }

    @ViewBuilder private var supportBenefits: some View {
        benefit("Stundenplan-Widgets", symbol: "rectangle.grid.2x2", action: "supportWidgets")
        benefit("Goldenes App-Symbol", symbol: "app.badge", action: "supportIcon")
    }

    private func benefit(_ title: String, symbol: String, action: String) -> some View {
        let dark = colorScheme == .dark
        return Button { store.send(action, nil) } label: {
            VStack(spacing: 6) {
                Image(systemName: symbol).font(.title3.weight(.medium)).accessibilityHidden(true)
                Text(title).font(.footnote.weight(.semibold)).multilineTextAlignment(.center)
            }
            .padding(8)
            .frame(maxWidth: .infinity, minHeight: 74)
            .foregroundStyle(dark ? Color(red: 0.98, green: 0.89, blue: 0.68) : Color(red: 0.31, green: 0.23, blue: 0.05))
            .background(dark ? Color(red: 0.27, green: 0.22, blue: 0.11) : Color(red: 0.96, green: 0.89, blue: 0.71),
                        in: RoundedRectangle(cornerRadius: 12))
            .contentShape(RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }

    private static let clock: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        return calendar
    }()

    private var morningTime: Binding<Date> {
        Binding(get: {
            let values = model.morningTime.split(separator: ":").compactMap { Int($0) }
            let components = DateComponents(year: 2000, month: 1, day: 1,
                hour: values.first ?? 7, minute: values.dropFirst().first ?? 0)
            return Self.clock.date(from: components) ?? Date(timeIntervalSince1970: 0)
        }, set: { value in
            let components = Self.clock.dateComponents([.hour, .minute], from: value)
            let time = String(format: "%02d:%02d", components.hour ?? 7, components.minute ?? 0)
            store.send("morningTime", time)
        })
    }
}
