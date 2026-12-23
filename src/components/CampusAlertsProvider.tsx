"use client";
import { Capacitor } from "@capacitor/core";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { collection, onSnapshot, query, Timestamp, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { CampusAlarm, rememberSound, soundEnabled } from "@/lib/campus-alert-sound";
import { phoneAlerts, type PhoneAlertState } from "@/lib/phone-alerts";

type Alert = { id: string; title: string; body: string; issued: number; expires: number };
type Feed = { uid?: string; alerts: Alert[]; connection: "loading" | "offline" | "live" };
const empty: Feed = { alerts: [], connection: "loading" };

function useCampusFeed(uid?: string) {
  const [feed, setFeed] = useState<Feed>(empty);
  const [now, setNow] = useState(Date.now);
  const [native, setNative] = useState(false);
  const [supported, setSupported] = useState(false);
  const [phone, setPhone] = useState<PhoneAlertState | null>(null);
  const [webSound, setWebSound] = useState(false);
  const [status, setStatus] = useState<"idle" | "blocked" | "playing" | "unavailable">("idle");
  const player = useRef<CampusAlarm | null>(null);

  useEffect(() => {
    if (!uid) { setFeed(empty); return; }
    const device = Capacitor.isNativePlatform();
    const hasPlugin = device && Capacitor.isPluginAvailable("CampusPhoneAlerts");
    setNative(device);
    setSupported(hasPlugin);
    setWebSound(soundEnabled());
    setStatus("idle");
    const alarm = new CampusAlarm(setStatus);
    player.current = alarm;
    let unsubscribe: (() => void) | undefined;
    let generation = 0;
    const pause = () => {
      generation++;
      alarm.update(false, 0);
      unsubscribe?.();
      unsubscribe = undefined;
      setPhone(null);
      setFeed(previous => ({ ...previous, connection: "loading" }));
    };
    const watch = () => {
      if (document.visibilityState !== "visible") { pause(); return; }
      if (unsubscribe) return;
      const current = ++generation;
      setNow(Date.now());
      if (hasPlugin) {
        phoneAlerts.status().then(state => {
          if (generation === current) setPhone(state);
        }).catch(() => { if (generation === current) setPhone(null); });
      }
      const active = query(collection(db, "campusEmergencies"), where("expiresAt", ">", Timestamp.now()));
      unsubscribe = onSnapshot(active, { includeMetadataChanges: true }, snap => {
        if (generation !== current) return;
        const alerts = snap.docs.filter(doc => !doc.data().endedAt).map(doc => {
          const data = doc.data();
          return { id: doc.id, title: data.title, body: data.body,
            issued: data.issuedAt.toMillis(), expires: data.expiresAt.toMillis() };
        }).sort((a, b) => b.issued - a.issued);
        setNow(Date.now());
        setFeed({ uid, alerts, connection: snap.metadata.fromCache ? "offline" : "live" });
      }, () => {
        if (generation === current) setFeed(previous => ({ ...previous, connection: "offline" }));
      });
    };
    const unlock = () => alarm.unlock();
    const preferenceChanged = () => setWebSound(soundEnabled());
    watch();
    document.addEventListener("visibilitychange", watch);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", watch);
    window.addEventListener("click", unlock, true);
    window.addEventListener("keydown", unlock, true);
    window.addEventListener("storage", preferenceChanged);
    return () => {
      generation++;
      unsubscribe?.();
      alarm.dispose();
      player.current = null;
      document.removeEventListener("visibilitychange", watch);
      window.removeEventListener("pagehide", pause);
      window.removeEventListener("pageshow", watch);
      window.removeEventListener("click", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      window.removeEventListener("storage", preferenceChanged);
    };
  }, [uid]);

  const { alerts, connection } = feed.uid === uid ? feed : empty;
  const active = alerts.filter(alert => alert.expires > now);
  const nextExpiry = active.reduce((next, alert) => Math.min(next, alert.expires), Infinity);
  const until = connection === "live" ? active.reduce((last, alert) => Math.max(last, alert.expires), 0) : 0;
  const enabled = supported ? !!(phone?.enrolled && phone.allowed && phone.sound) : webSound;

  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(10000, Math.max(0, nextExpiry - Date.now()) + 1));
    return () => clearTimeout(timer);
  }, [nextExpiry, now]);

  useEffect(() => { player.current?.update(enabled, until); }, [enabled, until, uid]);

  function play(preview = false) {
    if (!supported && !webSound) {
      setWebSound(true);
      rememberSound(true);
    }
    player.current?.update(!supported || enabled, until);
    player.current?.unlock(preview);
  }

  function disable() {
    rememberSound(false);
    setWebSound(false);
    player.current?.update(false, 0);
  }

  return { active, connection, now, native, supported, phone, setPhone, enabled, status, play, disable };
}

const CampusAlerts = createContext<ReturnType<typeof useCampusFeed> | null>(null);

export function CampusAlertsProvider({ uid, children }: { uid?: string; children: React.ReactNode }) {
  const value = useCampusFeed(uid);
  return <CampusAlerts.Provider value={value}>{children}</CampusAlerts.Provider>;
}

export function useActiveCampusAlerts() {
  const feed = useContext(CampusAlerts);
  if (!feed) throw new Error("Campus alerts require the signed-in app provider.");
  return feed;
}
