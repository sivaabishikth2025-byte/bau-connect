"use client";
import { Capacitor } from "@capacitor/core";
import { useState } from "react";
import { safetyRequest } from "@/lib/safety";
import { phoneAlerts } from "@/lib/phone-alerts";
import { useActiveCampusAlerts } from "./CampusAlertsProvider";

export default function PhoneAlertSettings({ compact = false }: { compact?: boolean }) {
  const { native, supported, phone, setPhone, enabled } = useActiveCampusAlerts();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (!native || (compact && enabled)) return null;

  async function enroll() {
    setBusy(true); setMessage("");
    try {
      const config = await safetyRequest("/api/campus-emergencies", undefined, "GET");
      if (!config.appId) throw new Error("BAU has not activated phone notifications yet.");
      setPhone(await phoneAlerts.enable({ appId: config.appId }));
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to register this phone. Please try again."); }
    finally { setBusy(false); }
  }

  const ios = Capacitor.getPlatform() === "ios";
  const enrolled = phone?.enrolled && phone.allowed;
  return <section id="phone-alerts" className="mb-4 scroll-mt-24 rounded-2xl bg-white p-4 text-gray-900">
    <h2 className="font-bold">Campus alerts on this phone</h2>
    <p className="mt-1 text-sm">{!supported ? "Phone alerts require an updated BAU Connect app with push support." :
      enabled ? "This phone is enrolled and notification sounds are enabled. Each alert sends one phone notification." :
      enrolled ? "This phone is enrolled, but notification sounds are off." :
      phone?.enrolled ? "Notifications are turned off for BAU Connect." :
      "Enable phone alerts to receive a notification when BAU issues a campus emergency alert, even with the app closed."}</p>
    {supported && phone?.enrolled && <p className="mt-2 text-sm">
      {ios ? "On iPhone, check Settings → Notifications → BAU Connect → Allow Notifications and Sounds. Check Silent Mode, Focus and the Ringtone and Alerts volume."
        : "Check the campus alert channel in BAU Connect notification settings, notification volume and Do Not Disturb."}
    </p>}
    {supported && !phone?.enrolled && <button disabled={busy} onClick={enroll} className="mt-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white">
      {busy ? "Registering phone." : "Enable phone alerts"}
    </button>}
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
  </section>;
}
