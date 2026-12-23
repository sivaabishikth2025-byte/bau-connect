import UIKit
import UserNotifications
import Capacitor
import Pushy

final class PhoneAlertRegistration: NSObject, UNUserNotificationCenterDelegate {
    static let shared = PhoneAlertRegistration()
    static let testID = "bau-local-notification-sound-test"
    static let tone = "BAUCampusAlert.wav"
    private let enrollment = "BAUPhoneAlertAppID"
    private var sdk: Pushy?
    private var attempt: UUID?
    private var completed: ((String?) -> Void)?

    func restore() {
        if let id = UserDefaults.standard.string(forKey: enrollment) {
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                if settings.authorizationStatus == .authorized {
                    DispatchQueue.main.async { self.register(id) { _ in } }
                }
            }
        }
    }

    func state(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            call.resolve(["enrolled": UserDefaults.standard.string(forKey: self.enrollment) != nil,
                          "allowed": settings.authorizationStatus == .authorized,
                          "sound": settings.soundSetting == .enabled,
                          "lockScreen": settings.lockScreenSetting == .enabled,
                          "canTestTone": Bundle.main.url(forResource: "BAUCampusAlert", withExtension: "wav") != nil])
        }
    }

    @MainActor func register(_ appId: String, completion: @escaping (String?) -> Void) {
        guard attempt == nil else { completion("Registration is in progress. Please check again."); return }
        let id = UUID()
        attempt = id
        completed = completion
        let pushy = sdk ?? Pushy(UIApplication.shared)
        sdk = pushy
        pushy.toggleMethodSwizzling(false)
        pushy.setAppId(appId)
        UNUserNotificationCenter.current().delegate = self
        pushy.register { error, token in
            DispatchQueue.main.async {
                guard self.attempt == id else { return }
                guard error == nil, !token.isEmpty else {
                    self.finish(id, "Allow BAU Connect notifications in iPhone Settings and check your connection.")
                    return
                }
                pushy.subscribe(topic: "bau-campus-emergencies") { error in
                    DispatchQueue.main.async {
                        guard self.attempt == id else { return }
                        if error == nil { UserDefaults.standard.set(appId, forKey: self.enrollment) }
                        self.finish(id, error == nil ? nil : "Could not enroll this phone. Please try again.")
                    }
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 60) { self.finish(id, "Registration timed out. Please try again.") }
    }

    private func finish(_ id: UUID, _ error: String?) {
        guard attempt == id else { return }
        let callback = completed
        completed = nil
        attempt = nil
        callback?(error)
    }

    func open(_ response: UNNotificationResponse) {
        let data = response.notification.request.content.userInfo
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              data["kind"] as? String == "campus-emergency",
              let id = data["alertId"] as? String, UUID(uuidString: id) != nil else { return }
        UserDefaults.standard.set(id, forKey: "BAUOpenedCampusAlert")
        NotificationCenter.default.post(name: .init("BAUOpenedCampusAlert"), object: nil)
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        open(response)
        completionHandler()
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        if notification.request.identifier == Self.testID {
            completionHandler([.banner, .sound])
            return
        }
        let data = notification.request.content.userInfo
        guard data["kind"] as? String == "campus-emergency", let value = data["expiresAt"] as? String,
              let expiry = Double(value), expiry > Date().timeIntervalSince1970 * 1000 else { completionHandler([]); return }
        completionHandler([.banner, .list, .sound])
    }
}

class CampusBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(CampusPhoneAlertsPlugin())
        UNUserNotificationCenter.current().delegate = PhoneAlertRegistration.shared
    }
}

@objc(CampusPhoneAlertsPlugin)
public class CampusPhoneAlertsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CampusPhoneAlertsPlugin"
    public let jsName = "CampusPhoneAlerts"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "enable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "testLockScreenSound", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeOpenedAlert", returnType: CAPPluginReturnPromise)
    ]

    public override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(opened), name: .init("BAUOpenedCampusAlert"), object: nil)
    }
    @objc private func opened() { notifyListeners("opened", data: [:]) }

    @objc func takeOpenedAlert(_ call: CAPPluginCall) {
        let defaults = UserDefaults.standard
        let id = defaults.string(forKey: "BAUOpenedCampusAlert") ?? ""
        defaults.removeObject(forKey: "BAUOpenedCampusAlert")
        call.resolve(["id": id])
    }

    @objc func status(_ call: CAPPluginCall) { PhoneAlertRegistration.shared.state(call) }

    // Only a local preview. The caller cannot supply content, timing, recipients or a repeat interval.
    @objc func testLockScreenSound(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = self.bridge?.webView?.url, url.scheme == "https",
                  ["baustudentconnect.com", "www.baustudentconnect.com"].contains(url.host ?? ""),
                  Bundle.main.url(forResource: "BAUCampusAlert", withExtension: "wav") != nil
            else { call.reject("Sound test unavailable."); return }
            let center = UNUserNotificationCenter.current()
            center.getNotificationSettings { settings in
                guard settings.authorizationStatus == .authorized, settings.soundSetting == .enabled,
                      settings.lockScreenSetting == .enabled else {
                    call.reject("Enable Notifications, Lock Screen and Sounds for BAU Connect in Settings.")
                    return
                }
                let content = UNMutableNotificationContent()
                content.title = "BAU Connect sound test"
                content.body = "Local sound test only. You requested this on your iPhone."
                content.sound = UNNotificationSound(named: UNNotificationSoundName(rawValue: PhoneAlertRegistration.tone))
                let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 10, repeats: false)
                let request = UNNotificationRequest(identifier: PhoneAlertRegistration.testID, content: content, trigger: trigger)
                center.add(request) { error in
                    if error != nil { call.reject("Could not schedule the local sound test.") }
                    else { call.resolve() }
                }
            }
        }
    }

    @objc func enable(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = self.bridge?.webView?.url, url.scheme == "https",
                  ["baustudentconnect.com", "www.baustudentconnect.com"].contains(url.host ?? ""),
                  let appId = call.getString("appId"), !appId.isEmpty else { call.reject("Unavailable on this page."); return }
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
                guard granted, error == nil else {
                    call.reject("Allow notifications and sounds for BAU Connect in iPhone Settings.")
                    return
                }
                DispatchQueue.main.async {
                    PhoneAlertRegistration.shared.register(appId) { error in
                        if let error { call.reject(error) } else { PhoneAlertRegistration.shared.state(call) }
                    }
                }
            }
        }
    }
}
