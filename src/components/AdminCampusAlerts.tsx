"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Capacitor } from "@capacitor/core";
import type { User } from "firebase/auth";
import { Clock, Radio, Siren } from "lucide-react";
import { safetyRequest } from "@/lib/safety";
import { useActiveCampusAlerts } from "./CampusAlertsProvider";
import { AlarmStatus } from "./CampusEmergencyFeed";
import CampusEmergencyComposer from "./CampusEmergencyComposer";

type Props = { user: User; selected: boolean; open: () => void };

export default function AdminCampusAlerts({ user, selected, open }: Props) {
  const { active, connection, now, native, supported } = useActiveCampusAlerts();
  const [confirm, setConfirm] = useState("");
  const [ending, setEnding] = useState("");
  const [endedId, setEndedId] = useState("");
  const [status, setStatus] = useState("");
  const hasAlerts = active.length > 0;

  useEffect(() => {
    if (!selected) setConfirm("");
  }, [selected]);

  async function endAlert(id: string, title: string) {
    if (ending || confirm !== id) return;
    setEnding(id);
    setStatus("");
    try {
      const result = await safetyRequest("/api/campus-emergencies", { action: "end", id }, "PATCH");
      setEndedId(id);
      setConfirm("");
      const note = result.queue === "cancelled" ? " Pushy confirmed cancellation of pending delivery."
        : result.queue === "not-needed" ? "" : " Pending phone delivery could not be confirmed as cancelled. Check Pushy.";
      setStatus(`“${title}” ended in BAU Connect.${note}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not confirm the end of this alert. Check its status and retry.");
    } finally { setEnding(""); }
  }

  if (!selected) return hasAlerts ? (
    <aside role="alert"
      className="campus-alert-banner fixed z-[65] mx-auto max-w-xl overflow-y-auto rounded-2xl bg-red-900 p-4 text-left text-white shadow-lg">
      <button type="button" className="block text-left w-full" onClick={() => { open(); window.scrollTo(0, 0); }}>
        <strong className="flex items-center gap-2"><Siren size={18} /> Campus Alerts ({active.length})</strong>
        <span className="block break-words">{active[0].title}</span>
        <span className="text-sm underline">Manage active alerts</span>
      </button>
      <AlarmStatus />
    </aside>
  ) : null;

  return <section aria-label="Campus Alerts" className="space-y-4 text-gray-900">
    <div className="rounded-3xl bg-white p-4 sm:p-6">
      <h2 className="flex items-center gap-2 font-black text-primary text-lg">
        <Radio size={20} aria-hidden="true" className={hasAlerts ? "text-red-700" : "text-primary"} />
        Active alerts
        {hasAlerts && <span className="rounded-full bg-red-100 px-2.5 text-sm text-red-900">{active.length}</span>}
      </h2>
      {hasAlerts && <AlarmStatus />}
      {connection === "loading" && <p role="status" className="mt-2 text-sm text-gray-600">Checking for active alerts…</p>}
      {connection === "offline" && <p role="status" className="mt-2 text-sm text-amber-900">Waiting for a connection. The alert list may be out of date.</p>}
      {connection === "live" && !hasAlerts && <p className="mt-1 text-sm text-gray-600">No active campus alerts.</p>}
      {connection === "live" && !hasAlerts && native && supported && Capacitor.getPlatform() === "ios" &&
        <div className="mt-3 border-t border-gray-200 pt-3 text-sm">
          <p className="font-bold">Testing this iPhone?</p>
          <p className="mt-1">Use the phone check below. The admin form sends a real alert to all enrolled phones.</p>
          <Link href="/notifications#phone-alerts" className="mt-2 inline-block py-2 font-bold text-primary underline">
            Check lock-screen sound or refresh registration
          </Link>
        </div>}
      {active.map(alert => {
        const remaining = Math.max(1, Math.ceil((alert.expires - now) / 60000));
        const timeLeft = [Math.floor(remaining / 60) ? Math.floor(remaining / 60) + " hr" : "",
          remaining % 60 ? remaining % 60 + " min" : ""].filter(Boolean).join(" ");
        return <article key={alert.id} className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 break-words">
          <h3 className="text-lg text-red-950 font-black">{alert.title}</h3>
          <p className="mt-1 text-sm whitespace-pre-wrap">{alert.body}</p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-red-950">
              <span className="flex items-center gap-1.5 font-bold"><Clock size={15} aria-hidden="true" /> {timeLeft} left</span>
              Ends <time dateTime={new Date(alert.expires).toISOString()}>{new Date(alert.expires).toLocaleString()}</time>
            </p>
            {confirm !== alert.id && <button type="button" disabled={!!ending} onClick={() => { setStatus(""); setConfirm(alert.id); }}
              className="rounded-xl border border-red-800 bg-white text-red-900 px-4 py-3 font-bold text-sm disabled:opacity-50">
              End Alert
            </button>}
          </div>
          {confirm === alert.id && <div className="mt-4 border-t border-red-200 pt-4">
            <p className="font-bold">End “{alert.title}” now?</p>
            <p className="mt-1 text-sm">This removes these instructions and stops the in-app tone on connected devices if no other alerts are active. We’ll try to cancel pending notifications. Delivered notifications stay on phones. No all-clear will be sent.</p>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <button type="button" autoFocus disabled={!!ending} onClick={() => setConfirm("")}
                className="px-3 py-3 text-sm font-bold rounded-xl bg-white border border-gray-300">Keep active</button>
              <button type="button" disabled={!!ending} onClick={() => endAlert(alert.id, alert.title)}
                className="px-4 py-3 text-sm font-bold rounded-xl bg-red-800 text-white disabled:opacity-50">
                {ending ? "Ending…" : "End alert now"}
              </button>
            </div>
          </div>}
        </article>;
      })}
      {ending && !active.some(a => a.id === ending) && <p role="status" className="text-sm mt-3">Checking pending notifications…</p>}
      {status && <p role="status" className="mt-3 font-bold text-sm break-words">{status}</p>}
    </div>
    <CampusEmergencyComposer user={user} endedId={endedId} />
  </section>;
}
