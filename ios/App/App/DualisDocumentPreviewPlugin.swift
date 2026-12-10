import Capacitor
import QuickLook
import UIKit

@objc(DualisDocumentPreviewPlugin)
final class DualisDocumentPreviewPlugin: CAPPlugin, CAPBridgedPlugin, QLPreviewControllerDataSource, QLPreviewControllerDelegate {
    let identifier = "DualisDocumentPreviewPlugin"
    let jsName = "DualisDocumentPreview"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cacheRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cacheWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cacheRemove", returnType: CAPPluginReturnPromise)
    ]

    private let cacheQueue = DispatchQueue(label: "de.dhbw.raplaplan.dualis.pdf")
    private let previewRoot = FileManager.default.temporaryDirectory
        .appendingPathComponent("dualis-pdf-preview", isDirectory: true)
    private var previewFile: URL?
    private var previewCall: CAPPluginCall?

    override func load() {
        try? FileManager.default.removeItem(at: previewRoot)
    }

    @objc func cacheRead(_ call: CAPPluginCall) {
        cacheQueue.async {
            do {
                let (file, isIndex) = try self.cachePath(call)
                guard FileManager.default.fileExists(atPath: file.path) else {
                    call.resolve(["exists": false])
                    return
                }
                if call.getBool("existsOnly") == true {
                    call.resolve(["exists": true])
                    return
                }
                let data = try Data(contentsOf: file)
                let value = isIndex ? String(decoding: data, as: UTF8.self) : data.base64EncodedString()
                call.resolve(["exists": true, "value": value])
            } catch {
                call.reject("Der Dokumentenspeicher ist gerade nicht lesbar.")
            }
        }
    }

    @objc func cacheWrite(_ call: CAPPluginCall) {
        cacheQueue.async {
            do {
                let (file, isIndex) = try self.cachePath(call)
                guard let value = call.getString("value") else { throw CocoaError(.fileWriteInapplicableStringEncoding) }
                let data: Data
                if isIndex {
                    data = Data(value.utf8)
                } else {
                    guard value.utf8.count <= 27_962_028, let pdf = Data(base64Encoded: value),
                          pdf.starts(with: Data("%PDF-".utf8)) else { throw CocoaError(.fileWriteUnknown) }
                    data = pdf
                }
                let root = self.cacheRoot()
                try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
                var backupExcludedRoot = root
                var resourceValues = URLResourceValues()
                resourceValues.isExcludedFromBackup = true
                try backupExcludedRoot.setResourceValues(resourceValues)
                try data.write(to: file, options: [.atomic, .completeFileProtection])
                call.resolve()
            } catch {
                call.reject("Das Dokument konnte nicht lokal gespeichert werden.")
            }
        }
    }

    @objc func cacheRemove(_ call: CAPPluginCall) {
        cacheQueue.async {
            do {
                let (path, _) = try self.cachePath(call, allowDirectory: true)
                if FileManager.default.fileExists(atPath: path.path) {
                    try FileManager.default.removeItem(at: path)
                }
                call.resolve()
            } catch {
                call.reject("Der Dokumentenspeicher konnte nicht geleert werden.")
            }
        }
    }

    private func cacheRoot() -> URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("DualisDocuments", isDirectory: true)
    }

    private func cachePath(_ call: CAPPluginCall, allowDirectory: Bool = false) throws -> (URL, Bool) {
        let isHash: (String) -> Bool = { $0.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil }
        guard let scope = call.getString("scope"), isHash(scope) else { throw CocoaError(.fileReadInvalidFileName) }
        let directory = cacheRoot().appendingPathComponent(scope, isDirectory: true)
        let key = call.getString("key")
        if allowDirectory && key == nil { return (directory, false) }
        guard let key, key == "index" || isHash(key) else { throw CocoaError(.fileReadInvalidFileName) }
        return (directory.appendingPathComponent(key), key == "index")
    }

    @objc func open(_ call: CAPPluginCall) {
        guard let title = call.getString("title"), let base64 = call.getString("base64"),
              base64.count <= 27_962_028,
              let data = Data(base64Encoded: base64), data.starts(with: Data("%PDF-".utf8)) else {
            call.reject("Das Dokument ist kein lesbares PDF.")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self, let controller = self.bridge?.viewController else {
                call.reject("Vorschau gerade nicht verfügbar.")
                return
            }
            let presenter = controller.parent ?? controller
            guard self.previewCall == nil, presenter.viewIfLoaded?.window != nil, presenter.presentedViewController == nil else {
                call.reject("Vorschau gerade nicht verfügbar.")
                return
            }

            let directory = self.previewRoot.appendingPathComponent(UUID().uuidString, isDirectory: true)
            let separators = CharacterSet(charactersIn: "/\\:").union(.controlCharacters)
            let safeTitle = title.components(separatedBy: separators).joined(separator: "-")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            let fileName = safeTitle.isEmpty ? "Dualis-Dokument" : String(safeTitle.prefix(90))
            let file = directory.appendingPathComponent(fileName).appendingPathExtension("pdf")
            do {
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                try data.write(to: file, options: [.atomic, .completeFileProtection])
            } catch {
                try? FileManager.default.removeItem(at: directory)
                call.reject("Die Vorschau konnte nicht vorbereitet werden.")
                return
            }

            self.previewFile = file
            self.previewCall = call
            let preview = QLPreviewController()
            preview.dataSource = self
            preview.delegate = self
            presenter.present(preview, animated: true)
        }
    }

    func numberOfPreviewItems(in controller: QLPreviewController) -> Int {
        previewFile == nil ? 0 : 1
    }

    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> any QLPreviewItem {
        (previewFile ?? previewRoot) as NSURL
    }

    func previewControllerDidDismiss(_ controller: QLPreviewController) {
        if let previewFile {
            try? FileManager.default.removeItem(at: previewFile.deletingLastPathComponent())
        }
        previewFile = nil
        previewCall?.resolve()
        previewCall = nil
    }
}
