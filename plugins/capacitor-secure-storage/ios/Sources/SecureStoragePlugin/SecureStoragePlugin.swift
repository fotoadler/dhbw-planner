import Capacitor
import Foundation
import LocalAuthentication
import Security

@objc(SecureStoragePlugin)
public class SecureStoragePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SecureStoragePlugin"
    public let jsName = "SecureStorage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticateDevice", returnType: CAPPluginReturnPromise)
    ]

    private let service = "de.dhbw.raplaplan.secure-storage"
    private var deviceAuthentication: LAContext?

    @objc func set(_ call: CAPPluginCall) {
        guard
            let key = call.getString("key"), !key.isEmpty,
            let value = call.getString("value"),
            let data = value.data(using: .utf8)
        else {
            call.reject("A storage key and value are required")
            return
        }

        let query = keyQuery(for: key)
        let updateAttributes: [String: Any] = [
            kSecValueData as String: data
        ]

        let updateStatus = SecItemUpdate(query as CFDictionary, updateAttributes as CFDictionary)
        if updateStatus == errSecItemNotFound {
            var item = query
            item[kSecValueData as String] = data
            item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            let addStatus = SecItemAdd(item as CFDictionary, nil)
            guard addStatus == errSecSuccess else {
                call.reject("Unable to protect secure value", String(addStatus), nil)
                return
            }
        } else if updateStatus != errSecSuccess {
            _ = SecItemDelete(query as CFDictionary)
            var item = query
            item[kSecValueData as String] = data
            item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            let addStatus = SecItemAdd(item as CFDictionary, nil)
            guard addStatus == errSecSuccess else {
                call.reject("Unable to update secure value", String(updateStatus), nil)
                return
            }
        }

        call.resolve()
    }

    @objc func get(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), !key.isEmpty else {
            call.reject("A storage key is required")
            return
        }

        var query = keyQuery(for: key)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound {
            call.resolve(["value": NSNull()])
            return
        }
        guard status == errSecSuccess, let data = result as? Data,
              let value = String(data: data, encoding: .utf8) else {
            call.reject("Unable to read secure value", String(status), nil)
            return
        }

        call.resolve(["value": value])
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), !key.isEmpty else {
            call.reject("A storage key is required")
            return
        }

        let status = SecItemDelete(keyQuery(for: key) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            call.reject("Unable to remove secure value", String(status), nil)
            return
        }
        call.resolve()
    }

    @objc func authenticateDevice(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.deviceAuthentication == nil else {
                call.resolve(["authenticated": false])
                return
            }
            let context = LAContext()
            guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else {
                call.reject("No secure device lock configured", "DEVICE_LOCK_UNAVAILABLE")
                return
            }
            self.deviceAuthentication = context
            let reason: String
            switch call.getString("purpose") {
            case "enable": reason = "Dualis schützen"
            case "disable": reason = "Dualis-Schutz deaktivieren"
            default: reason = "Dualis entsperren"
            }
            context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { [weak self] authenticated, _ in
                DispatchQueue.main.async {
                    self?.deviceAuthentication = nil
                    call.resolve(["authenticated": authenticated])
                }
            }
        }
    }

    private func keyQuery(for key: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key
        ]
    }
}
