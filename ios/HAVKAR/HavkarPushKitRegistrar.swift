import Foundation
import PushKit

#if canImport(UIKit)
import UIKit
#endif

/// PushKit VoIP registry. Token is bridged to WebView as `__HAVKAR_VOIP_TOKEN__`
/// and registered server-side with endpoint prefix `voip:` (existing table, no migration).
final class HavkarPushKitRegistrar: NSObject, PKPushRegistryDelegate {
    static let shared = HavkarPushKitRegistrar()

    static let callKitPushKitReady = true

    private var registry: PKPushRegistry?
    private let tokenDefaultsKey = "havkar.voip.device.token.hex"

    private override init() {
        super.init()
    }

    func start() {
        HavkarCallKitManager.shared.prepare()
        let reg = PKPushRegistry(queue: DispatchQueue.main)
        reg.desiredPushTypes = [.voIP]
        reg.delegate = self
        registry = reg
    }

    func currentVoipTokenHex() -> String? {
        UserDefaults.standard.string(forKey: tokenDefaultsKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .nilIfEmptyVoip
    }

    func tokenJsLiteralOrNull() -> String? {
        guard let t = currentVoipTokenHex() else { return nil }
        return t
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
            .replacingOccurrences(of: "\n", with: "")
            .replacingOccurrences(of: "\r", with: "")
    }

    private func cacheTokenHex(_ hex: String) {
        UserDefaults.standard.set(hex, forKey: tokenDefaultsKey)
        NotificationCenter.default.post(
            name: .havkarVoipTokenUpdated,
            object: nil,
            userInfo: ["token": hex]
        )
    }

    private static func hexString(from data: Data) -> String {
        data.map { String(format: "%02x", $0) }.joined()
    }

    // MARK: - PKPushRegistryDelegate

    func pushRegistry(
        _ registry: PKPushRegistry,
        didUpdate pushCredentials: PKPushCredentials,
        for type: PKPushType
    ) {
        guard type == .voIP else { return }
        let hex = Self.hexString(from: pushCredentials.token)
        cacheTokenHex(hex)
        #if DEBUG
        print("HAVKAR VoIP token length=\(hex.count)")
        #endif
    }

    func pushRegistry(
        _ registry: PKPushRegistry,
        didInvalidatePushTokenFor type: PKPushType
    ) {
        guard type == .voIP else { return }
        UserDefaults.standard.removeObject(forKey: tokenDefaultsKey)
    }

    func pushRegistry(
        _ registry: PKPushRegistry,
        didReceiveIncomingPushWith payload: PKPushPayload,
        for type: PKPushType,
        completion: @escaping () -> Void
    ) {
        guard type == .voIP else {
            completion()
            return
        }
        // Apple: must report to CallKit before completing this handler.
        let dict = payload.dictionaryPayload
        switch HavkarVoipPayload.parse(dict) {
        case .failure:
            // Still report a short-lived failed call so the process is not killed.
            let fallback = HavkarVoipPayload.parse([
                "call_id": "invalid-\(Int(Date().timeIntervalSince1970))",
                "conversation_id": "invalid",
                "exp": Date().timeIntervalSince1970 + 1,
                "kind": "call",
                "caller_name": "HAVKAR"
            ])
            if case .success(let p) = fallback {
                HavkarCallKitManager.shared.handleVoipPayload(p) { _ in
                    HavkarCallKitManager.shared.endCall(uuid: p.uuid, reason: .failed)
                    completion()
                }
            } else {
                completion()
            }
        case .success(let parsed):
            HavkarCallKitManager.shared.handleVoipPayload(parsed) { _ in
                completion()
            }
        }
    }
}

private extension String {
    var nilIfEmptyVoip: String? { isEmpty ? nil : self }
}
