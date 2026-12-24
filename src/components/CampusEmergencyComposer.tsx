"use client";
import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { Siren } from "lucide-react";
import { alertMinutes, MAX_ALERT_MINUTES, parseEmergencyDraft } from "@/lib/campus-emergency";
import { safetyRequest } from "@/lib/safety";

export default function CampusEmergencyComposer({ user, endedId }: { user: User; endedId: string }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState<"minutes" | "hours">("hours");
  const [campusAvailable, setCampusAvailable] = useState<boolean | null>(null);
  const [id, setId] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const key = "bau-phone-alert-draft:" + user.uid;
  const scale = unit === "hours" ? 60 : 1;
  const minutes = /^\d+$/.test(amount) ? alertMinutes(Number(amount) * scale) : null;
  const duration = Number(amount) + " " + (Number(amount) === 1 ? unit.slice(0, -1) : unit);

  function reset() {
    try { sessionStorage.removeItem(key); } catch { /* Draft is held in memory. */ }
    setTitle(""); setBody(""); setId(""); setAttempted(false); setAmount("1"); setUnit("hours");
  }

  useEffect(() => {
    let current = true;
    safetyRequest("/api/campus-emergencies", undefined, "GET").then(result => {
      if (current) setCampusAvailable(!!result.appId);
    }).catch(() => { if (current) setCampusAvailable(false); });
    try {
      const previous = parseEmergencyDraft(JSON.parse(sessionStorage.getItem(key) || "null"));
      if (previous) {
        setTitle(previous.title); setBody(previous.body);
        setUnit(previous.minutes % 60 ? "minutes" : "hours");
        setAmount(String(previous.minutes % 60 ? previous.minutes : previous.minutes / 60));
        setId(previous.id); setAttempted(true);
        setStatus("A previous send is awaiting confirmation. Retry to check its status.");
      }
    } catch { /* Storage may be unavailable on this device. */ }
    return () => { current = false; };
  }, [key]);

  useEffect(() => {
    if (endedId && id === endedId && !busy) { reset(); setStatus(""); }
  }, [endedId, id, busy]);

  async function send() {
    if (busy || !minutes || !id || !campusAvailable || id === endedId) return;
    const draft = { id, title, body, minutes, delivery: "push" };
    setBusy(true); setAttempted(true); setStatus("");
    try { sessionStorage.setItem(key, JSON.stringify(draft)); } catch { /* Current preview retains the retry ID. */ }
    try {
      const result = await safetyRequest("/api/campus-emergencies", draft);
      reset();
      setStatus(`Instructions posted. Pushy accepted the notification for ${result.devices} enrolled ${result.devices === 1 ? "device" : "devices"}. Delivery to individual phones is unconfirmed.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not confirm dispatch. Retry this alert.");
    } finally { setBusy(false); }
  }

  return <section className="rounded-3xl bg-white p-4 sm:p-6 space-y-4">
    <h2 className="flex items-center gap-2 font-black text-lg text-primary">
      <Siren size={20} aria-hidden="true" /> {id ? "Review campus alert" : "New campus alert"}
    </h2>
    {status && <p role="status" className="text-sm font-bold">{status}</p>}
    {campusAvailable === false && <p role="status" className="text-sm text-amber-900">
      Phone alerts are unavailable. Check your connection and push configuration before sending.
    </p>}
    {id ? <>
      <div className="border-l-4 border-red-700 bg-red-50 rounded-xl p-4 text-red-950 break-words">
        <h3 className="font-black text-lg">{title.trim()}</h3>
        <p className="whitespace-pre-wrap mt-1">{body.trim()}</p>
        <p className="font-bold text-sm mt-3">{attempted ? "Original duration" : "Active for"} · {duration}</p>
      </div>
      <div className="space-y-1 text-sm text-gray-700">
        <p className="font-bold text-red-900">This sends one notification immediately to all enrolled phones.</p>
        <p>Locking this phone after sending won’t trigger another notification. Each phone’s settings control the sound.</p>
        <p>The duration keeps instructions active until expiry or an admin ends the alert. The tone repeats only while the app is open, connected and sound is on.</p>
      </div>
      <div className="flex flex-wrap gap-3 items-center">
        {!busy && <button type="button" className="py-3 px-4 text-sm font-bold rounded-xl border border-gray-300" onClick={() => {
          setStatus("");
          if (attempted) reset(); else setId("");
        }}>{attempted ? "Start a new alert" : "Edit draft"}</button>}
        <button type="button" disabled={busy || !campusAvailable} onClick={send}
          className="rounded-xl bg-red-800 text-white font-bold px-4 py-3 text-sm disabled:opacity-50">
          {busy ? "Sending…" : attempted ? "Check or retry this alert" : "Send campus alert now"}
        </button>
      </div>
    </> : <form className="space-y-4" onSubmit={e => {
      e.preventDefault();
      if (!minutes || !title.trim() || !body.trim()) return;
      setStatus(""); setId(crypto.randomUUID());
    }}>
      <label className="block font-bold text-sm">Headline
        <input required maxLength={120} value={title} onChange={e => setTitle(e.target.value)}
          className="block mt-1 w-full border border-gray-300 rounded-xl p-3 text-base font-normal" />
      </label>
      <label className="block font-bold text-sm">Instructions
        <textarea required maxLength={1200} rows={3} value={body} onChange={e => setBody(e.target.value)}
          className="block mt-1 w-full border border-gray-300 rounded-xl p-3 text-base font-normal" />
      </label>
      <div className="flex flex-wrap justify-between items-end gap-4">
        <fieldset className="min-w-0 flex-1 basis-60 max-w-sm">
          <legend className="text-sm font-bold">Keep active for</legend>
          <div className="mt-1 flex min-w-0 gap-2">
            <input type="text" inputMode="numeric" required aria-label="Duration" aria-invalid={!minutes}
              value={amount} onChange={e => setAmount(e.target.value)}
              className="min-w-0 w-1/3 rounded-xl border border-gray-300 p-3 text-base font-bold" />
            <select aria-label="Duration unit" value={unit} onChange={e => setUnit(e.target.value === "hours" ? "hours" : "minutes")}
              className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-3 text-base">
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
            </select>
          </div>
        </fieldset>
        <button type="submit" disabled={!minutes || !title.trim() || !body.trim()}
          className="rounded-xl bg-primary font-bold text-sm text-white px-5 py-3 disabled:opacity-50 w-full sm:w-auto">Preview alert</button>
      </div>
      {!minutes && <p role="alert" className="text-sm text-red-800">Enter a whole number from 1 to {(MAX_ALERT_MINUTES / scale).toLocaleString()} {unit}.</p>}
    </form>}
  </section>;
}
