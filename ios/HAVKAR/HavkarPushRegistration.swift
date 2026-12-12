import Foundation

#if canImport(UIKit)
import UIKit
#endif

/// APNs / PushKit registration stub — flagged OFF until Owner arms Apple credentials.
/// Do not enable UIBackgroundModes remote-notification / voip in Info.plist until
/// HAVKAR_APNS_* Vercel secrets exist and a real register path is tested.
/// Bundle ID (from Xcode): online.havkar.app
enum HavkarPushRegistration {
    /// Compile-time gate. Flip only after Owner places APNs Auth Key + entitlements.
    static let apnsClientEnabled = false
    /// CallKit / PushKit VoIP path is intentionally separate and still not wired.
    static let callKitPushKitReady = false

    static func registerIfEnabled() {
        guard apnsClientEnabled else {
            #if DEBUG
            print("HAVKAR APNs client flagged OFF — needs HAVKAR_APNS_KEY_P8/KEY_ID/TEAM_ID/BUNDLE_ID on Vercel + Apple Push capability")
            #endif
            return
        }
        // Real UIApplication.registerForRemoteNotifications() belongs here after Owner OK.
    }

    static func currentDeviceTokenHex() -> String? {
        nil
    }
}
