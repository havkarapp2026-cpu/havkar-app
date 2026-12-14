import AVFoundation
import CallKit
import Foundation

#if canImport(UIKit)
import UIKit
#endif

/// CallKit provider for WhatsApp-like incoming calls.
/// Every PushKit VoIP push must call `reportIncoming` (Apple requirement).
final class HavkarCallKitManager: NSObject, CXProviderDelegate {
    static let shared = HavkarCallKitManager()

    private let provider: CXProvider
    private let controller = CXCallController()
    private var activeByUUID: [UUID: HavkarVoipPayload] = [:]

    private override init() {
        let config: CXProviderConfiguration
        if #available(iOS 14.0, *) {
            config = CXProviderConfiguration()
        } else {
            config = CXProviderConfiguration(localizedName: "HAVKAR")
        }
        config.supportsVideo = true
        config.maximumCallsPerCallGroup = 1
        config.maximumCallGroups = 1
        config.supportedHandleTypes = [.generic]
        if #available(iOS 11.0, *) {
            config.includesCallsInRecents = true
        }
        provider = CXProvider(configuration: config)
        super.init()
        provider.setDelegate(self, queue: nil)
    }

    func prepare() {
        // Touch provider so CallKit is ready before the first VoIP push.
        _ = provider
    }

    /// Report (or end) based on a validated payload. Always reports for incoming
    /// kinds so Apple does not terminate the app for ignoring VoIP pushes.
    func handleVoipPayload(_ payload: HavkarVoipPayload, completion: @escaping (Error?) -> Void) {
        if payload.isClearOrEnd {
            endCall(uuid: payload.uuid, reason: .remoteEnded)
            completion(nil)
            return
        }

        let update = CXCallUpdate()
        update.remoteHandle = CXHandle(type: .generic, value: payload.callerName)
        update.localizedCallerName = payload.callerName
        update.hasVideo = payload.isVideo
        update.supportsHolding = false
        update.supportsGrouping = false
        update.supportsUngrouping = false
        update.supportsDTMF = false

        activeByUUID[payload.uuid] = payload
        provider.reportNewIncomingCall(with: payload.uuid, update: update) { [weak self] error in
            if let error {
                self?.activeByUUID.removeValue(forKey: payload.uuid)
                completion(error)
                return
            }
            if payload.isExpired {
                // Still reported — end immediately so a stale ring cannot linger.
                self?.endCall(uuid: payload.uuid, reason: .failed)
            }
            NotificationCenter.default.post(
                name: .havkarIncomingCallReported,
                object: nil,
                userInfo: [
                    "call_id": payload.callId,
                    "conversation_id": payload.conversationId,
                    "modality": payload.modality,
                    "caller_name": payload.callerName,
                    "uuid": payload.uuid.uuidString
                ]
            )
            completion(nil)
        }
    }

    /// Simulator / unit-test entry — same path as PushKit.
    @discardableResult
    func handleSimulatedVoipPayload(_ raw: [AnyHashable: Any]) -> String {
        switch HavkarVoipPayload.parse(raw) {
        case .failure(let err):
            return "parse_error:" + err.code
        case .success(let payload):
            var result = "ok"
            let sem = DispatchSemaphore(value: 0)
            handleVoipPayload(payload) { err in
                if let err { result = "callkit_error:" + err.localizedDescription }
                sem.signal()
            }
            _ = sem.wait(timeout: .now() + 2)
            return result
        }
    }

    func endCall(uuid: UUID, reason: CXCallEndedReason) {
        provider.reportCall(with: uuid, endedAt: Date(), reason: reason)
        activeByUUID.removeValue(forKey: uuid)
        NotificationCenter.default.post(
            name: .havkarCallEnded,
            object: nil,
            userInfo: ["uuid": uuid.uuidString, "reason": String(describing: reason)]
        )
    }

    func endCallByCallId(_ callId: String, reason: CXCallEndedReason) {
        if let pair = activeByUUID.first(where: { $0.value.callId == callId }) {
            endCall(uuid: pair.key, reason: reason)
            return
        }
        // Best-effort: deterministic UUID from call_id.
        if case .success(let p) = HavkarVoipPayload.parse([
            "call_id": callId,
            "conversation_id": "unknown",
            "exp": Date().timeIntervalSince1970 + 1,
            "kind": "call_clear"
        ]) {
            endCall(uuid: p.uuid, reason: reason)
        }
    }

    private func configureAudioSession() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(
                .playAndRecord,
                mode: .voiceChat,
                options: [.allowBluetooth, .duckOthers]
            )
            try session.setActive(true)
        } catch {
            #if DEBUG
            print("HAVKAR audio session error: \(error.localizedDescription)")
            #endif
        }
    }

    // MARK: - CXProviderDelegate

    func providerDidReset(_ provider: CXProvider) {
        activeByUUID.removeAll()
        try? AVAudioSession.sharedInstance().setActive(false)
    }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        configureAudioSession()
        if let payload = activeByUUID[action.callUUID] {
            NotificationCenter.default.post(
                name: .havkarCallAnswered,
                object: nil,
                userInfo: [
                    "call_id": payload.callId,
                    "conversation_id": payload.conversationId,
                    "modality": payload.modality,
                    "uuid": action.callUUID.uuidString
                ]
            )
        }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        if let payload = activeByUUID[action.callUUID] {
            NotificationCenter.default.post(
                name: .havkarCallDeclinedOrEnded,
                object: nil,
                userInfo: [
                    "call_id": payload.callId,
                    "conversation_id": payload.conversationId,
                    "modality": payload.modality,
                    "uuid": action.callUUID.uuidString
                ]
            )
            activeByUUID.removeValue(forKey: action.callUUID)
        }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
        configureAudioSession()
    }
}

extension Notification.Name {
    static let havkarIncomingCallReported = Notification.Name("havkarIncomingCallReported")
    static let havkarCallAnswered = Notification.Name("havkarCallAnswered")
    static let havkarCallDeclinedOrEnded = Notification.Name("havkarCallDeclinedOrEnded")
    static let havkarCallEnded = Notification.Name("havkarCallEnded")
    static let havkarVoipTokenUpdated = Notification.Name("havkarVoipTokenUpdated")
}
