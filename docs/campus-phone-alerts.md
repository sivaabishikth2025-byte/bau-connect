# BAU Connect campus phone alerts

The four verified accounts in `src/lib/admin.ts` can issue an alert from the admin area. A verified BAU member with the updated native app can choose **Enable phone alerts** on the dashboard or notifications page. Tapping a notification opens the active instructions. The lock screen shows a generic message. The operating system controls sound and delivery. Apple's Critical Alerts entitlement is outside this implementation.

## Configure delivery

1. In the BAU-owned Pushy dashboard create the BAU Connect app. Configure the iOS bundle ID and Android package as `com.baustudentconnect.app`. Copy its public App ID.
2. In Apple Developer, enable Push Notifications for that App ID. Configure Pushy's APNs Authentication settings for that bundle using BAU's APNs key, Key ID and Team ID. Handle the private key only through the approved credential store and provider setup screen.
3. Set `BAU_PUSHY_APP_ID` and `BAU_PUSHY_SECRET_API_KEY` in the matching Netlify environment as server-side variables. Keep preview and production credentials separate. Release the matching Firestore rules to allow verified campus users to read instructions. The server owns all writes and the private dispatch records.
4. Install the locked dependencies with `npm ci`. On a Mac with Xcode, run `npx cap sync ios`, then build the App scheme in `ios/App/App.xcodeproj`. For Android run `npx cap sync android`, then run the Gradle wrapper's `:app:assembleDebug` task from the android directory. Distribution requires signed builds. Use TestFlight and an Android internal build for device acceptance.
5. Use an isolated Pushy app, a separate Firebase test project and a test deployment for the first end-to-end exercise. Test builds must load that test deployment and explicitly trust its exact host for enrollment. Production shells trust only the BAU Connect domain. Test once on an enrolled iPhone and once on an enrolled Android phone with the app closed and screen locked. Verify the sound with notifications allowed, tap to read the matching instructions, and verify expiry and denied-permission behavior. Keep the test audience isolated from production.
6. For rollout, publish the approved native updates, deploy the production web app and rules, and invite users to enable phone alerts. The free provider tier covers up to 100 devices. Confirm that the selected account plan covers the intended audience.

## Managing an alert

In **Admin → Campus Alerts**, enter the headline and instructions. Choose **Minutes** or **Hours** and enter a whole number. For an hour and a half, enter 90 minutes. The minimum is one minute and the maximum follows the [Pushy delivery limit](https://pushy.me/docs/api/send-notifications) of 365 days. Check the duration on **Preview alert** before sending. The clock starts when the server first posts the instructions. A retry keeps the original end time.

**Active alerts** shows each headline, the instructions, time remaining and the scheduled end in the viewer's local time. Any verified BAU Connect admin can choose **End Alert** on one item. Check the headline and select **End alert now** or **Keep active**. Only the selected alert ends. Connected users see the instructions and banner disappear on the next live update. Offline devices can show cached information until they reconnect or the original time runs out.

Ending an alert records the end time and admin ID in the private dispatch record and blocks retries of that alert. It does not send an all-clear. The server attempts to cancel pending delivery through [Pushy's notification deletion API](https://pushy.me/docs/api/notification-deletion) when a receipt is available. Already delivered notifications cannot be recalled. If cancellation is unconfirmed, check the provider history. A queued notification may still appear, but opening the app shows only current instructions after synchronization.

## Checking sound

In **Your alerts**, use **Test sound on this device** when no alert is active. It plays four notes once through the app and sends nothing. On the web, choose **Enable and test sound** to opt in. On an enrolled phone, check that BAU Connect has notification and sound permission. If iOS reports sound is off, open **Settings → Notifications → BAU Connect** and check **Allow Notifications** and **Sounds**. Also check Silent Mode, Focus and the volume for ringtones and alerts.

During a live alert, the open app plays the pattern every six seconds on devices with sound enabled. If the device needs a tap to start audio, use **Tap to play alert sound**. Reading the instructions does not dismiss the alert. One pattern plays even when several alerts overlap. It stops when the last alert ends or expires, or when the app loses its live connection, moves to the background or signs out. The app checks for current instructions before restarting the tone.

The in-app preview checks foreground audio only. With the app closed or the screen locked, the server requests one notification subject to system settings. The admin cannot force sound on these devices.

## iOS lock-screen sound rollout

The iOS app target includes `BAUCampusAlert.wav`, a single 13.6-second sound with three bursts. Run `node scripts/build-campus-tone.cjs --check` to verify the bundled file matches the in-app pattern. Rebuild it with `node scripts/build-campus-tone.cjs` if the pattern changes.

The server requests the bundled sound for each campus notification. [Apple documents](https://developer.apple.com/library/archive/documentation/NetworkingInternet/Conceptual/RemoteNotificationsPG/PayloadKeyReference.html) that versions without the file use the default sound. To switch everyone back to the system sound, set `BAU_IOS_CAMPUS_TONE` to `default` and redeploy.

On iOS app version 1.0.3 or later, open **Your alerts** and choose **Test lock-screen sound**. Lock the device within 10 seconds. The test schedules one local notification on that iPhone. It never contacts Pushy. For a separate end-to-end test, use the isolated test environment described above. Verify delivery with the app closed on a locked test iPhone and check sound on the previous app version. Check foreground playback, Silent Mode, Focus and denied sound permission.

The lock-screen sound plays once, and staff cannot stop an already delivered sound. It does not grant Critical Alerts or bypass user settings.

## Interpreting a send

The admin previews the text and chooses **Send campus alert now**. The server publishes the instructions and records the sender before making a single Pushy topic request. The count in the confirmation is the number of devices targeted by Pushy. It does not establish that people heard or read the alert.

Locking the sending phone after it has received the notification pauses the foreground alarm and does not trigger another push. For a remote delivery check, use the isolated setup above. Lock the receiving iPhone before sending from another device. Never use the production campus audience for a sound check.

On an enrolled iPhone, **Your alerts → Refresh registration** asks the native app to register again and renew its campus topic subscription. It uses the same authenticated configuration lookup as enrollment. Success confirms the SDK completed registration and subscription, not that Apple delivered a particular alert. The button is unavailable during an active alert or a scheduled local sound test.

A definite provider rejection leaves the instructions available in the app and allows a retry of the same alert until expiry. If the result is unconfirmed, check Pushy's notification history before starting a new alert. Reopening the original draft preserves its ID and prevents a duplicate broadcast after a lost response.
