"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Siren, Volume2 } from "lucide-react";
import { useActiveCampusAlerts } from "./CampusAlertsProvider";

export function AlarmStatus() {
  const { enabled, status, play, supported, connection } = useActiveCampusAlerts();
  if (connection !== "live") return <p className="mt-1 text-sm">Reconnecting to check if this alert is still active.</p>;
  if (supported && !enabled) return <Link className="block mt-2 text-sm font-bold underline" href="/notifications#phone-alerts">Check phone alert settings</Link>;
  if (status === "unavailable") return <p className="mt-1 text-sm">Sound unavailable. Follow the written instructions.</p>;
  if (status === "playing") return <p className="flex items-center gap-1.5 mt-2 text-xs font-bold">
    <Volume2 size={15} aria-hidden="true" /> Repeating in-app tone
  </p>;
  return <button type="button" className="mt-2 rounded-xl bg-white px-3 py-2 text-sm text-red-900 font-bold border border-red-200"
    onClick={() => play()}>{enabled ? "Tap to play alert sound" : "Enable in-app alert sound"}</button>;
}

export function CampusAlertHeader() {
  const { active } = useActiveCampusAlerts();
  if (!active.length) return null;
  return <div role="alert" className="sticky top-[calc(var(--safe-top)+0.5rem)] md:top-20 z-20 bg-red-900 text-white p-4 rounded-2xl mb-3 shadow-lg">
    <h2 className="flex items-center gap-2 font-black">
      <Siren size={20} aria-hidden="true" />
      <a href="#campus-instructions" className="underline underline-offset-4">
        Campus emergency{active.length > 1 ? " alerts (" + active.length + ")" : " alert"}
      </a>
    </h2>
    <AlarmStatus />
  </div>;
}

export default function CampusEmergencyFeed() {
  const { active, connection, enabled, supported, status, play, disable } = useActiveCampusAlerts();
  const inbox = usePathname() === "/notifications";
  if (inbox) return (
    <section id="campus-instructions" className="scroll-mt-44" aria-label="Active campus emergency alerts" aria-live="polite">
      {connection === "offline" && !active.length && <p className="mb-3 bg-white p-3 rounded-xl text-sm">Waiting for a connection to check campus emergency alerts.</p>}
      {connection === "live" && !active.length && <p className="mb-3 text-sm font-bold text-white">No active campus emergency alerts.</p>}
      {active.map(alert => <article key={alert.id} className="rounded-2xl mb-3 border-l-4 border-red-700 bg-red-50 p-4 text-red-950 break-words">
        <h3 className="font-black text-lg">{alert.title}</h3>
        <p className="whitespace-pre-wrap my-2">{alert.body}</p>
        <small>Issued {new Date(alert.issued).toLocaleString()} · Active until {new Date(alert.expires).toLocaleString()}</small>
      </article>)}
      {!active.length && <div className="rounded-2xl bg-white p-4 mb-4 text-gray-900">
        <h2 className="flex items-center gap-2 font-bold"><Volume2 size={18} aria-hidden="true" /> In-app alert sound</h2>
        <p className="mt-1 text-sm">While BAU Connect is open and connected, the tone repeats every six seconds until staff end the alert or it expires.</p>
        {supported && !enabled ? <p className="mt-2 text-sm font-bold">Check your phone alert settings below to enable sound.</p> :
          <>
            <p className="mt-2 text-sm">A test plays once here. It sends no notification and does not test the lock screen.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="button" className="rounded-xl bg-primary text-white py-2.5 px-4 text-sm font-bold" onClick={() => play(true)}>
                {enabled ? "Test sound on this device" : "Enable and test sound"}
              </button>
              {!supported && enabled && <button type="button" className="text-sm font-bold underline" onClick={disable}>Turn sound off</button>}
            </div>
            {status === "playing" && <p role="status" className="mt-2 text-sm">Playing the test tone. If silent, check media volume and audio output.</p>}
            {(status === "blocked" || status === "unavailable") && <p role="status" className="mt-2 text-sm">Unable to play audio. Check your device settings and try again.</p>}
          </>}
      </div>}
    </section>
  );
  if (!active.length) return null;
  return <aside role="alert" className="campus-alert-banner fixed z-[65] mx-auto max-w-xl overflow-y-auto rounded-2xl bg-red-900 text-white shadow-lg p-4">
    <Link href="/notifications" className="block">
      <strong className="flex items-center gap-2"><Siren size={20} aria-hidden="true" /> Campus emergency alert</strong>
      <span className="block break-words font-bold mt-1">{active[0].title}</span>
      <span className="text-sm underline">Read {active.length > 1 ? "all active alerts" : "instructions"}</span>
    </Link>
    <AlarmStatus />
  </aside>;
}
