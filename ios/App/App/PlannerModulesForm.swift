import SwiftUI

struct PlannerModulesModel: Decodable, Equatable {
    struct Row: Decodable, Identifiable, Equatable {
        let id: String
        let title: String
        let detail: String?
        let checked: Bool
    }

    struct Category: Decodable, Identifiable, Equatable {
        var id: String { title }
        let title: String
        let rows: [Row]
        let selected: Int
        let total: Int
    }

    let courseLabel: String?
    let groups: [Row]
    let categories: [Category]
    let common: [Row]
    let hasCommon: Bool
    let showSearch: Bool
    let selectedCount: Int
    let loading: Bool
    let error: String
    let needsSetup: Bool
    let showActions: Bool
    let noMatches: Bool
    let noOffers: Bool
}

final class PlannerModulesStore: ObservableObject {
    @Published var model: PlannerModulesModel
    let send: (String, Any?) -> Void

    init(model: PlannerModulesModel, send: @escaping (String, Any?) -> Void) {
        self.model = model
        self.send = send
    }
}

struct PlannerModulesForm: View {
    @ObservedObject var store: PlannerModulesStore
    let textSize: String
    @State private var query = ""
    @State private var expandedCategories: Set<String> = []
    @State private var commonExpanded = false

    private var model: PlannerModulesModel { store.model }
    private var searching: Bool { !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    var body: some View {
        Form {
            if let courseLabel = model.courseLabel {
                Text(courseLabel).font(.subheadline).foregroundStyle(.secondary)
                    .listRowBackground(Color.clear)
            }
            if model.showSearch {
                Section {
                    HStack {
                        Image(systemName: "magnifyingglass")
                            .foregroundStyle(.secondary)
                            .accessibilityHidden(true)
                        TextField("Wahlangebote suchen", text: $query)
                            .submitLabel(.search)
                        if !query.isEmpty {
                            Button { query = "" } label: {
                                Image(systemName: "xmark.circle.fill")
                            }
                            .buttonStyle(.borderless)
                            .accessibilityLabel("Suche leeren")
                        }
                    }
                }
            }
            if model.needsSetup || model.selectedCount > 0 {
                Section("Auswahl") {
                    if model.needsSetup {
                        Text("Deine Wahlangebote sind noch nicht vollständig eingerichtet.")
                            .foregroundStyle(.secondary)
                    }
                    if model.selectedCount > 0 {
                        HStack {
                            Text("\(model.selectedCount) ausgewählt").foregroundStyle(.secondary)
                            Spacer()
                            Button("Auswahl leeren") { store.send("moduleClear", nil) }
                                .buttonStyle(.borderless)
                        }
                    }
                }
            }
            if !model.groups.isEmpty {
                Section("Deine Gruppe") {
                    ForEach(model.groups) { row in
                        choiceRow(row) { store.send("moduleGroup", row.id) }
                            .disabled(model.loading)
                    }
                }
            }

            if !model.categories.isEmpty {
                Section("Wahlangebote") {
                    ForEach(model.categories) { category in
                        DisclosureGroup(isExpanded: categoryExpanded(category.id)) {
                            ForEach(category.rows) { row in
                                choiceRow(row) {
                                    store.send(row.checked ? "moduleDeselect" : "moduleSelect", row.id)
                                }
                            }
                        } label: {
                            HStack {
                                Text(category.title).foregroundStyle(.primary)
                                Spacer()
                                Text("\(category.selected) / \(category.total)")
                                    .monospacedDigit()
                                    .foregroundStyle(category.selected > 0 ? Color(uiColor: .systemRed) : Color(uiColor: .secondaryLabel))
                            }
                        }
                    }
                }
            }

            if model.hasCommon {
                Section {
                    DisclosureGroup("Übrige Module bearbeiten", isExpanded: $commonExpanded) {
                        Text("Nur ändern, wenn du von einem Modul befreit bist.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                        ForEach(model.common) { row in
                            Toggle(row.title, isOn: Binding(get: { row.checked }, set: { checked in
                                store.send(checked ? "moduleInclude" : "moduleExclude", row.id)
                            }))
                        }
                    }
                }
            }

            if model.loading || !model.error.isEmpty || model.noMatches || model.noOffers {
                Section {
                    if model.loading { ProgressView("Angebote werden geladen …") }
                    if !model.error.isEmpty {
                        Text(model.error).foregroundStyle(.secondary)
                        Button("Erneut laden") { store.send("moduleRetry", nil) }
                    }
                    if model.noMatches { Text("Keine passenden Angebote gefunden.").foregroundStyle(.secondary) }
                    if model.noOffers { Text("Keine gesonderten Wahlangebote gefunden.").foregroundStyle(.secondary) }
                }
            }
        }
        .tint(Color(uiColor: .systemRed))
        .onChange(of: query) { store.send("moduleSearch", $0) }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if model.showActions {
                Group {
                    if textSize == "extra-large" {
                        VStack(spacing: 8) { actionButtons }
                    } else {
                        HStack(spacing: 16) { actionButtons }
                    }
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 12)
                .background(.regularMaterial)
            }
        }
        .dynamicTypeSize(.plannerSize(textSize))
    }

    @ViewBuilder private var actionButtons: some View {
        Button("Verwerfen") { store.send("moduleDiscard", nil) }
            .buttonStyle(.borderless)
            .frame(minHeight: 44)
        Button { store.send("moduleSave", nil) } label: {
            Text("Auswahl übernehmen")
                .frame(maxWidth: .infinity, minHeight: 32)
                .multilineTextAlignment(.center)
        }
        .buttonStyle(.borderedProminent)
        .disabled(model.loading || !model.error.isEmpty)
    }

    private func categoryExpanded(_ id: String) -> Binding<Bool> {
        Binding(
            get: { searching || expandedCategories.contains(id) },
            set: { open in
                if open { expandedCategories.insert(id) }
                else { expandedCategories.remove(id) }
            }
        )
    }

    private func choiceRow(_ row: PlannerModulesModel.Row, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(row.title).foregroundStyle(.primary)
                    if let detail = row.detail {
                        Text(detail).font(.footnote).foregroundStyle(.secondary)
                    }
                }
                Spacer()
                Image(systemName: row.checked ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(row.checked ? Color(uiColor: .systemRed) : Color(uiColor: .tertiaryLabel))
                    .accessibilityHidden(true)
            }
            .frame(minHeight: 28)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(row.checked ? .isSelected : [])
    }
}
