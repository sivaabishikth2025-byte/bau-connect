"use client";
import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { ALERT_LIFETIMES, parseEmergencyDraft } from "@/lib/campus-emergency";
import { safetyRequest } from "@/lib/safety";

export default function CampusEmergencyComposer({ user }: { user: User }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [hours, setHours] = useState(1);
  const [campusAvailable, setCampusAvailable] = useState(false);
  const [id, setId] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const key = "bau-phone-alert-draft:" + user.uid;
  function forgetDraft() {
    try { sessionStorage.removeItem(key); } catch { /* Draft is held in memory. */ }
  }
  useEffect(() => {
    let current = true;
    safetyRequest("/api/campus-emergencies", undefined, "GET").then(result => {
      if (current) setCampusAvailable(!!result.appId);
    }).catch(() => {});
    try {
      const previous = parseEmergencyDraft(JSON.parse(sessionStorage.getItem(key) || "null"));
      if (previous) {
        setTitle(previous.title); setBody(previous.body); setHours(previous.hours);
        setId(previous.id); setAttempted(true);
        setStatus("A previous send is awaiting confirmation. Retry to check its status.");
      }
    } catch { /* Storage may be unavailable on this device. */ }
    return () => { current = false; };
  }, [key]);
  async function send() {
    if (busy) return;
    const draft = { id, title, body, hours, delivery: "push" };
    setBusy(true); setAttempted(true); setStatus("");
    try { sessionStorage.setItem(key, JSON.stringify(draft)); } catch { /* Current preview retains the retry ID. */ }
    try {
      const result = await safetyRequest("/api/campus-emergencies", draft);
      forgetDraft();
      setTitle(""); setBody(""); setId(""); setAttempted(false);
      setStatus(`Instructions posted. Pushy accepted this notification for ${result.devices} enrolled ${result.devices === 1 ? "device" : "devices"}.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not confirm dispatch. Retry this alert.");
    } finally { setBusy(false); }
  }
  return <section id="campus-emergency" className="scroll-mt-24 rounded-2xl bg-white p-5 mb-5 text-gray-900 space-y-3">
    <h2 className="font-black text-lg">Issue a campus emergency alert</h2>
    {id ? <>
      <h3 className="font-bold break-words">{title}</h3><p className="whitespace-pre-wrap break-words">{body}</p>
      <p className="text-sm">Send a BAU Connect notification to all enrolled phones. Tapping it opens the instructions. Instructions stay active for {hours} {hours === 1 ? "hour" : "hours"}.</p>
      <button disabled={busy || !campusAvailable} onClick={send} className="rounded-xl bg-red-800 text-white font-bold px-4 py-2">{busy ? "Sending…" : attempted ? "Check or retry this alert" : "Send app notification"}</button>
      {!busy && <button className="ml-3 underline" onClick={() => {
        forgetDraft(); setId(""); setStatus("");
        if (attempted) { setTitle(""); setBody(""); setAttempted(false); }
      }}>{attempted ? "Start a new alert" : "Edit draft"}</button>}
    </> : <form className="space-y-3" onSubmit={e => { e.preventDefault(); setStatus(""); setId(crypto.randomUUID()); }}>
      <label className="block">Headline<input required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} className="block w-full border rounded-xl p-2" /></label>
      <label className="block">Instructions<textarea required maxLength={1200} rows={3} value={body} onChange={e => setBody(e.target.value)} className="block w-full border rounded-xl p-2" /></label>
      <label className="block">Keep active for <select className="border rounded p-1" value={hours} onChange={e => setHours(Number(e.target.value))}>{ALERT_LIFETIMES.map(n => <option key={n} value={n}>{n} {n === 1 ? "hour" : "hours"}</option>)}</select></label>
      {!campusAvailable && <p className="text-sm">Phone notifications are awaiting push service configuration.</p>}
      <button disabled={!campusAvailable || !title.trim() || !body.trim()} className="rounded-xl bg-primary text-white px-4 py-2">Preview alert</button>
    </form>}
    {status && <p role="status" className="text-sm">{status}</p>}
  </section>;
}
