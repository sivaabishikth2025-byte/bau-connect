"use client";
import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { safetyRequest } from "@/lib/safety";
import { phoneAlerts } from "@/lib/phone-alerts";
import { useActiveCampusAlerts } from "./CampusAlertsProvider";

export default function PhoneAlertSettings({ compact = false }: { compact?: boolean }) {
  const { native, supported, phone, setPhone, enabled, active, connection } = useActiveCampusAlerts();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<"registration" | "test" | null>(null);
  const busy = pending !== null;
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    if (!testing) return;
    const timer = window.setTimeout(() => setTesting(false), 10000);
    return () => window.clearTimeout(timer);
  }, [testing]);
  if (!native || (compact && enabled && phone?.lockScreen !== false)) return null;

  async function testTone() {
    if (busy || testing || active.length || connection !== "live") return;
    setPending("test"); setMessage("");
    try {
      await phoneAlerts.testLockScreenSound();
      setTesting(true);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not schedule the local sound test."); }
    finally { setPending(null); }
  }

  const ios = Capacitor.getPlatform() === "ios";
  const enrolled = phone?.enrolled && phone.allowed;
  const refresh = ios && supported && !compact && enrolled && !active.length;

  async function enroll() {
    if (busy || testing || (phone?.enrolled && !refresh)) return;
    setPending("registration"); setMessage("");
    try {
      const config = await safetyRequest("/api/campus-emergencies", undefined, "GET");
      if (!config.appId) throw new Error("BAU has not activated phone notifications yet.");
      // The iOS enrollment flag is saved locally. Calling enable again registers
      // the current APNs token and subscribes this phone to the same topic.
      const next = await phoneAlerts.enable({ appId: config.appId });
      setPhone(next);
      if (refresh) {
        setMessage(next.enrolled && next.allowed
          ? "Registration refreshed. This iPhone rejoined campus alerts. No notification was sent."
          : "Registration could not be confirmed. Check notification permissions and try again.");
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to register this phone. Please try again."); }
    finally { setPending(null); }
  }

  return <section id="phone-alerts" className="mb-4 scroll-mt-24 rounded-2xl bg-white p-4 text-gray-900">
    <h2 className="font-bold">Campus alerts on this phone</h2>
    <p className="mt-1 text-sm">{!supported ? "Phone alerts require an updated BAU Connect app with push support." :
      enabled ? "Phone alerts and notification sounds are enabled on this device." :
      enrolled ? "This phone is enrolled, but notification sounds are off." :
      phone?.enrolled ? "Notifications are turned off for BAU Connect." :
      "Enable phone alerts to receive a notification when BAU issues a campus emergency alert, even with the app closed."}</p>
    {supported && phone?.enrolled && <p className="mt-2 text-sm">
      {ios ? "On iPhone, check Settings → Notifications → BAU Connect → Allow Notifications, Lock Screen and Sounds. Check Silent Mode, Focus and the Ringtone and Alerts volume."
        : "Check the campus alert channel in BAU Connect notification settings, notification volume and Do Not Disturb."}
    </p>}
    {ios && phone?.lockScreen === false && <p className="mt-2 font-bold text-sm text-red-800">Lock Screen notifications are off for BAU Connect.</p>}
    {refresh &&
      <div className="mt-4 border-t border-gray-200 pt-3">
        <h3 className="font-bold text-sm">Missing campus notifications?</h3>
        <p className="mt-1 text-sm">Reconnect this iPhone to campus alerts without sending a test to anyone.</p>
        <button type="button" disabled={busy || testing} onClick={enroll}
          className="mt-3 rounded-xl border border-primary px-4 py-3 text-sm font-bold text-primary disabled:opacity-60">
          {pending === "registration" ? "Refreshing registration…" : "Refresh registration"}
        </button>
      </div>}
    {message && <p role="status" className="mt-2 text-sm font-bold text-gray-900">{message}</p>}
    {ios && !compact && enabled && phone?.canTestTone && phone.lockScreen && !active.length && connection === "live" &&
      <div className="mt-4 border-t border-gray-200 pt-3">
        <h3 className="font-bold text-sm">Local sound check</h3>
        <p className="mt-1 text-sm">Tap below and lock your iPhone within 10 seconds. Listen for three bursts on this phone only. This local test cannot confirm delivery from BAU.</p>
        <button type="button" disabled={testing || busy} onClick={testTone}
          className="mt-3 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white disabled:opacity-60">
          Test lock-screen sound
        </button>
        {testing && <p className="mt-2 text-sm font-bold" role="status">Test scheduled. Lock your iPhone now.</p>}
      </div>}
    {supported && !phone?.enrolled && <button disabled={busy} onClick={enroll} className="mt-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white">
      {busy ? "Registering phone." : "Enable phone alerts"}
    </button>}
  </section>;
}
