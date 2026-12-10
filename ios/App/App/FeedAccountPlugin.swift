import AuthenticationServices
import Capacitor
import Security
import UIKit

@objc(FeedAccountPlugin)
final class FeedAccountPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate,
    ASAuthorizationControllerPresentationContextProviding {
    let identifier = "FeedAccountPlugin"
    let jsName = "FeedAccount"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "performPasskey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pasteCode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "savePassword", returnType: CAPPluginReturnPromise)
    ]
    private static let domain = "dhbw-planner.web.app"
    private var pending: CAPPluginCall?
    private var controller: ASAuthorizationController?
    private var anchor: ASPresentationAnchor?

    @objc func pasteCode(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["text": UIPasteboard.general.string ?? ""])
        }
    }

    @objc func savePassword(_ call: CAPPluginCall) {
        guard let email = call.getString("email"), !email.isEmpty,
              let password = call.getString("password"), !password.isEmpty else {
            call.reject("Die Zugangsdaten fehlen.")
            return
        }
        Task { @MainActor in
            #if compiler(>=6.2.3)
            if #available(iOS 26.2, *) {
                guard let anchor = self.bridge?.viewController?.view.window else {
                    call.resolve()
                    return
                }
                let credential = ASPasswordCredential(user: email, password: password)
                try? await ASCredentialDataManager().save(password: credential,
                    for: ASAutoFillURLScope(host: Self.domain), title: "DHBW Planner", anchor: anchor)
                call.resolve()
                return
            }
            #endif
            SecAddSharedWebCredential(Self.domain as CFString, email as CFString, password as CFString) { _ in
                call.resolve()
            }
        }
    }

    @objc func performPasskey(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard #available(iOS 16.0, *) else {
                call.reject("Passkeys erfordern iOS 16 oder neuer.", "UNAVAILABLE")
                return
            }
            guard self.pending == nil, let anchor = self.bridge?.viewController?.view.window else {
                call.reject("Der Passkey-Dialog ist gerade nicht verfügbar.")
                return
            }
            guard let options = call.getObject("options"),
                  let encodedChallenge = options["challenge"] as? String, let challenge = Data(base64URL: encodedChallenge) else {
                call.reject("Die Passkey-Anfrage ist ungültig.")
                return
            }
            let domain = Self.domain
            let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: domain)
            let request: ASAuthorizationRequest
            switch call.getString("action") {
            case "register":
                guard (options["rp"] as? JSObject)?["id"] as? String == domain,
                      let user = options["user"] as? JSObject, let name = user["name"] as? String,
                      let userID = (user["id"] as? String).flatMap(Data.init(base64URL:)) else {
                    call.reject("Die Passkey-Anfrage ist ungültig.")
                    return
                }
                let registration = provider.createCredentialRegistrationRequest(challenge: challenge, name: name, userID: userID)
                registration.userVerificationPreference = .required
                if #available(iOS 17.4, *) {
                    registration.excludedCredentials = (options["excludeCredentials"] as? [JSObject] ?? [])
                        .compactMap { ($0["id"] as? String).flatMap(Data.init(base64URL:)) }
                        .map { ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0) }
                }
                request = registration
            case "login":
                guard options["rpId"] as? String == domain else {
                    call.reject("Die Passkey-Anfrage ist ungültig.")
                    return
                }
                let assertion = provider.createCredentialAssertionRequest(challenge: challenge)
                assertion.userVerificationPreference = .required
                request = assertion
            default:
                call.reject("Die Passkey-Anfrage ist ungültig.")
                return
            }
            self.pending = call
            self.anchor = anchor
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.controller = controller
            controller.performRequests()
        }
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        anchor ?? ASPresentationAnchor()
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = takePendingCall() else { return }
        let credential: ASPublicKeyCredential
        let response: JSObject
        if let registration = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialRegistration,
           let attestation = registration.rawAttestationObject {
            credential = registration
            response = ["clientDataJSON": registration.rawClientDataJSON.base64URL,
                        "attestationObject": attestation.base64URL, "transports": ["internal"]]
        } else if let assertion = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialAssertion {
            credential = assertion
            response = ["clientDataJSON": assertion.rawClientDataJSON.base64URL,
                        "authenticatorData": assertion.rawAuthenticatorData.base64URL,
                        "signature": assertion.signature.base64URL, "userHandle": assertion.userID.base64URL]
        } else {
            call.reject("Das Gerät hat keinen gültigen Passkey geliefert.")
            return
        }
        let id = credential.credentialID.base64URL
        call.resolve(["credential": [
            "id": id, "rawId": id, "type": "public-key", "clientExtensionResults": JSObject(),
            "authenticatorAttachment": "platform", "response": response
        ]])
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = takePendingCall() else { return }
        if (error as? ASAuthorizationError)?.code == .canceled {
            call.reject("Passkey-Dialog geschlossen.", "CANCELLED")
        } else {
            call.reject("Passkeys sind auf diesem Gerät gerade nicht verfügbar.", "UNAVAILABLE")
        }
    }

    private func takePendingCall() -> CAPPluginCall? {
        let call = pending
        pending = nil
        controller = nil
        anchor = nil
        return call
    }
}

private extension Data {
    init?(base64URL: String) {
        let value = base64URL.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        self.init(base64Encoded: value + String(repeating: "=", count: (4 - value.count % 4) % 4))
    }

    var base64URL: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
