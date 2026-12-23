"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { collection, onSnapshot, query, Timestamp, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { disableSound, enableSound, soundEnabled, soundNewAlert } from "@/lib/campus-alert-sound";

type Alert = { id: string; title: string; body: string; issued: number; expires: number };

export function useActiveCampusAlerts(showCountdown = false) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [connection, setConnection] = useState<"loading" | "offline" | "live">("loading");
  const [now, setNow] = useState(Date.now);
  const [nativeAlerts, setNativeAlerts] = useState(false);
  useEffect(() => {
    const nativeSound = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("CampusPhoneAlerts");
    setNativeAlerts(nativeSound);
    const active = query(collection(db, "campusEmergencies"), where("expiresAt", ">", Timestamp.now()));
    return onSnapshot(active, { includeMetadataChanges: true }, snap => {
      setConnection(snap.metadata.fromCache ? "offline" : "live");
      setNow(Date.now());
      const received = snap.docs.filter(doc => !doc.data().endedAt).map(doc => {
        const data = doc.data();
        return { id: doc.id, title: data.title, body: data.body,
          issued: data.issuedAt.toMillis(), expires: data.expiresAt.toMillis() };
      }).sort((a, b) => b.issued - a.issued);
      setAlerts(received);
      if (!nativeSound && !snap.metadata.fromCache) {
        for (const alert of received) soundNewAlert(alert.id, alert.issued, alert.expires);
      }
    }, () => setConnection("offline"));
  }, []);
  const active = alerts.filter(alert => alert.expires > now);
  const nextExpiry = active.reduce((next, alert) => Math.min(next, alert.expires), Infinity);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    // Refresh the admin countdown and stay within the browser's maximum timeout.
    const timer = Number.isFinite(nextExpiry)
      ? window.setTimeout(refresh, Math.min(showCountdown ? 10000 : 2_000_000_000, Math.max(0, nextExpiry - Date.now()) + 1))
      : undefined;
    document.addEventListener("visibilitychange", refresh);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [nextExpiry, now, showCountdown]);
  return { active, connection, nativeAlerts, now };
}

export default function CampusEmergencyFeed() {
  const { active, connection, nativeAlerts } = useActiveCampusAlerts();
  const [audible, setAudible] = useState(soundEnabled);
  const [soundIssue, setSoundIssue] = useState("");
  const inbox = usePathname() === "/notifications";
  if (inbox) return (
    <section aria-label="Active campus emergency alerts" aria-live="polite">
      {connection === "offline" && <p className="mb-3 bg-white p-3 rounded-xl text-sm">Waiting for a connection to check campus emergency alerts.</p>}
      {connection === "live" && !active.length && <p className="mb-3 text-sm font-bold text-white">No active campus emergency alerts.</p>}
      {active.map(alert => <article key={alert.id} className="rounded-2xl mb-3 border-l-4 border-red-700 bg-red-50 p-4 text-red-950 break-words">
        <div className="font-bold text-sm">Campus emergency alert</div>
        <h2 className="font-black text-lg">{alert.title}</h2>
        <p className="whitespace-pre-wrap my-2">{alert.body}</p>
        <small>Issued {new Date(alert.issued).toLocaleString()} · Active until {new Date(alert.expires).toLocaleString()}</small>
      </article>)}
      {!nativeAlerts && <div className="rounded-2xl bg-white p-4 mb-4 text-gray-900">
        <h2 className="font-bold">In-app alert sound</h2>
        <p className="my-1 text-sm">Play a chime for new campus emergency alerts while BAU Connect is open on this device.</p>
        <button className="my-1 text-sm font-bold underline" aria-pressed={audible} onClick={async () => {
          setSoundIssue("");
          try {
            if (audible) disableSound(); else await enableSound();
            setAudible(soundEnabled());
          } catch (error) { setSoundIssue(error instanceof Error ? error.message : "Unable to enable sound."); }
        }}>{audible ? "Turn sound off" : "Enable and preview sound"}</button>
        {soundIssue && <p role="status" className="text-sm">{soundIssue}</p>}
      </div>}
    </section>
  );
  if (!active.length) return null;
  return <aside role="alert" className="campus-alert-banner fixed z-[65] mx-auto max-w-xl overflow-y-auto rounded-2xl bg-red-900 text-white shadow-lg">
    <Link href="/notifications" className="block p-4">
      <strong>Campus emergency alert</strong>
      <span className="block break-words">{active[0].title}</span>
      <span className="text-sm underline">Read {active.length > 1 ? "all active alerts" : "instructions"}</span>
    </Link>
  </aside>;
}
