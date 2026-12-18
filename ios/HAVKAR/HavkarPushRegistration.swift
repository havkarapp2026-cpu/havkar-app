import Foundation
import UserNotifications

#if canImport(UIKit)
import UIKit
#endif

#if canImport(FirebaseCore)
import FirebaseCore
#endif

#if canImport(FirebaseMessaging)
import FirebaseMessaging
#endif

/// APNs / FCM registration for the native WKWebView shell.
/// Preferred path (Owner uploaded APNs auth key in Firebase Console havkar-d6c40):
///   GoogleService-Info.plist (CI secret) → Firebase Messaging → FCM token →
///   WebView bridge → /api/chat-notify?action=register → FCM HTTP v1 send.
/// CallKit / PushKit VoIP: HavkarPushKitRegistrar + HavkarCallKitManager
/// (direct APNs HTTP/2 topic online.havkar.app.voip — not FCM).
/// Bundle ID: online.havkar.app
enum HavkarPushRegistration {
    /// Runtime gate: enabled only when GoogleService-Info.plist is in the app bundle
    /// (CI injects HAVKAR_GOOGLE_SERVICE_INFO_PLIST_BASE64 before archive).
    static var apnsClientEnabled: Bool {
        Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil
    }

    /// CallKit + PushKit VoIP path is wired in the native shell.
    static let callKitPushKitReady = true

    private static let tokenDefaultsKey = "havkar.fcm.registration.token"
    private static var didConfigureFirebase = false

    static func registerIfEnabled() {
        // VoIP/CallKit start regardless of Firebase plist (uses PushKit + APNs auth key server-side).
        HavkarPushKitRegistrar.shared.start()

        guard apnsClientEnabled else {
            #if DEBUG
            print("HAVKAR FCM iOS client OFF — missing GoogleService-Info.plist; VoIP/CallKit still started")
            #endif
            return
        }

        #if canImport(FirebaseCore)
        if !didConfigureFirebase {
            if FirebaseApp.app() == nil {
                FirebaseApp.configure()
            }
            didConfigureFirebase = true
        }
        #else
        #if DEBUG
        print("HAVKAR FirebaseCore not linked — cannot register FCM")
        #endif
        return
        #endif

        #if canImport(UIKit) && canImport(FirebaseMessaging)
        Messaging.messaging().delegate = HavkarMessagingDelegate.shared
        UNUserNotificationCenter.current().delegate = HavkarMessagingDelegate.shared
        UNUserNotificationCenter.current().requestAuthorization(
            options: [.alert, .badge, .sound]
        ) { granted, error in
            if let error {
                #if DEBUG
                print("HAVKAR notification auth error: \(error.localizedDescription)")
                #endif
            }
            #if DEBUG
            print("HAVKAR notification auth granted=\(granted)")
            #endif
            DispatchQueue.main.async {
                UIApplication.shared.registerForRemoteNotifications()
            }
        }
        Messaging.messaging().token { token, error in
            if let error {
                #if DEBUG
                print("HAVKAR FCM token fetch failed: \(error.localizedDescription)")
                #endif
                return
            }
            cacheToken(token)
        }
        #endif
    }

    static func didRegisterForRemoteNotifications(deviceToken: Data) {
        #if canImport(FirebaseMessaging)
        guard apnsClientEnabled else { return }
        Messaging.messaging().apnsToken = deviceToken
        #endif
        #if DEBUG
        print("HAVKAR APNs device token length=\(deviceToken.count)")
        #endif
    }

    static func didFailToRegisterForRemoteNotifications(error: Error) {
        #if DEBUG
        print("HAVKAR APNs register failed: \(error.localizedDescription)")
        #endif
    }

    static func cacheToken(_ token: String?) {
        let trimmed = token?.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let trimmed, !trimmed.isEmpty else { return }
        UserDefaults.standard.set(trimmed, forKey: tokenDefaultsKey)
        NotificationCenter.default.post(
            name: .havkarFcmTokenUpdated,
            object: nil,
            userInfo: ["token": trimmed]
        )
    }

    static func currentFcmToken() -> String? {
        UserDefaults.standard.string(forKey: tokenDefaultsKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .nilIfEmpty
    }

    /// Safe for WKWebView evaluateJavaScript — escapes quotes/newlines.
    static func tokenJsLiteralOrNull() -> String? {
        guard let t = currentFcmToken() else { return nil }
        return t
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
            .replacingOccurrences(of: "\n", with: "")
            .replacingOccurrences(of: "\r", with: "")
    }

    static func currentDeviceTokenHex() -> String? {
        nil
    }
}

extension Notification.Name {
    static let havkarFcmTokenUpdated = Notification.Name("havkarFcmTokenUpdated")
}

private extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}

#if canImport(FirebaseMessaging)
final class HavkarMessagingDelegate: NSObject, MessagingDelegate, UNUserNotificationCenterDelegate {
    static let shared = HavkarMessagingDelegate()

    func messaging(_ messaging: Messaging, didReceiveRegistrationToken fcmToken: String?) {
        HavkarPushRegistration.cacheToken(fcmToken)
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound, .badge])
    }
}
#endif
