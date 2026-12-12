import Foundation

#if canImport(UIKit)
import UIKit
#endif

/// APNs / PushKit registration stub — flagged OFF until Owner arms client + entitlements.
/// Preferred path after Owner uploaded APNs key in Firebase Console (havkar-d6c40):
///   Firebase iOS SDK + GoogleService-Info.plist → FCM registration token →
///   server send via FCM HTTP v1 (same HAVKAR_FCM_SERVICE_ACCOUNT_JSON).
/// Direct HAVKAR_APNS_* HTTP/2 remains optional for raw hex device tokens.
/// Do NOT enable UIBackgroundModes remote-notification / voip in Info.plist until
/// a real register path is tested. CallKit / PushKit stay OFF.
/// Bundle ID (from Xcode): online.havkar.app
enum HavkarPushRegistration {
    /// Compile-time gate. Flip only after GoogleService-Info.plist + Push capability
    /// and a Staging register test with Owner accounts.
    static let apnsClientEnabled = false
    /// CallKit / PushKit VoIP path is intentionally separate and still not wired.
    static let callKitPushKitReady = false

    static func registerIfEnabled() {
        guard apnsClientEnabled else {
            #if DEBUG
            print("HAVKAR APNs/FCM iOS client flagged OFF — needs GoogleService-Info.plist via CI secret HAVKAR_GOOGLE_SERVICE_INFO_PLIST_BASE64 + Push capability; CallKit/PushKit remain OFF")
            #endif
            return
        }
        // Real UIApplication.registerForRemoteNotifications() / Firebase Messaging
        // belongs here after Owner OK. Do not enable voip background mode here.
    }

    static func currentDeviceTokenHex() -> String? {
        nil
    }
}
