"use client";
import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { safetyRequest } from "@/lib/safety";

import { phoneAlerts as phone, type PhoneAlertState } from "@/lib/phone-alerts";

export default function PhoneAlertSettings({ compact = false }: { compact?: boolean }) {
  const [native, setNative] = useState(false);
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<PhoneAlertState | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const available = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("CampusPhoneAlerts");
    setNative(Capacitor.isNativePlatform()); setSupported(available);
    let current = true;
    const refresh = () => {
      if (available) phone.status().then(s => { if (current) setState(s); }).catch(() => {});
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => { current = false; document.removeEventListener("visibilitychange", refresh); };
  }, []);
  if (!native || (compact && state?.enrolled && state.allowed)) return null;
  async function enroll() {
    setBusy(true); setMessage("");
    try {
      const config = await safetyRequest("/api/campus-emergencies", undefined, "GET");
      if (!config.appId) throw new Error("BAU has not activated phone notifications yet.");
      setState(await phone.enable({ appId: config.appId }));
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to register this phone. Please try again."); }
    finally { setBusy(false); }
  }
  const enabled = state?.enrolled && state.allowed;
  return <section className="mb-4 rounded-2xl bg-white p-4 text-gray-900">
    <h2 className="font-bold">Campus alerts on this phone</h2>
    <p className="mt-1 text-sm">{!supported ? "Phone alerts require an updated BAU Connect app with push support." :
      enabled ? (state.sound ? "This phone is enrolled. Sound follows your device settings." : "This phone is enrolled. Enable sounds in notification settings to hear alerts.") :
      "Receive a BAU Connect notification when an admin issues a campus alert, including when the app is closed. Open it to read the instructions."}</p>
    {supported && !enabled && <button disabled={busy} onClick={enroll} className="mt-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white">
      {busy ? "Registering phone…" : "Enable phone alerts"}
    </button>}
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
  </section>;
}
