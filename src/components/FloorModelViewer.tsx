"use client";

import { createElement, useEffect, useRef, useState } from "react";
import { floorLabel } from "@/lib/constants";
import { Box, Footprints, Pause, Play } from "lucide-react";
import WalkInside from "./floor-walk/WalkInside";
import styles from "./floor-walk/walk.module.css";

export default function FloorModelViewer({ floor, onClose }: { floor: string; onClose: () => void }) {
  const label = floorLabel(floor);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewer = useRef<HTMLElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const walkthrough = floor === "5";
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [rotating, setRotating] = useState(true);
  const [walking, setWalking] = useState(false);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    let active = true;
    if (!walkthrough) import("@google/model-viewer").then(() => {
      if (active) setReady(true);
    }).catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [walkthrough]);

  useEffect(() => {
    if (!walkthrough) return;
    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data === "floor5:close") onClose();
      if (event.data === "floor5:ready") setLoaded(true);
      if (event.data === "floor5:error") setError(true);
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [walkthrough, onClose]);

  useEffect(() => {
    const element = viewer.current;
    if (!element) return;
    const onLoad = () => setLoaded(true);
    const onError = () => setError(true);
    element.addEventListener("load", onLoad);
    element.addEventListener("error", onError);
    return () => {
      element.removeEventListener("load", onLoad);
      element.removeEventListener("error", onError);
    };
  }, [ready]);

  if (walkthrough) return (
    <dialog ref={dialog} onCancel={onClose} onClick={e => {
      if (e.target === dialog.current) onClose();
    }} aria-labelledby="floor-model-title"
      className="floor-dialog floor-walkthrough p-0 shadow-2xl backdrop:bg-black/60">
      <div className="flex h-full flex-col bg-white">
        <div className="flex shrink-0 items-center justify-between px-4 py-1 sm:px-5">
          <h2 id="floor-model-title" className="text-xl font-bold text-primary">{label}</h2>
          <button type="button" autoFocus onClick={onClose}
            className="min-h-11 rounded-xl px-3 font-bold text-primary hover:bg-slate-100">Close</button>
        </div>
        <div className="relative min-h-0 flex-1 bg-slate-100">
          {!loaded && !error && (
            <p role="status" className="absolute inset-0 grid place-items-center text-primary">
              Loading {label}…
            </p>
          )}
          {error ? (
            <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 p-4">
              <p>The interactive map couldn't load.</p>
              <a href="/models/floor-5/plan.svg" className="font-bold text-primary underline">Open the 2D plan</a>
              <button type="button" onClick={() => { setLoaded(false); setError(false); }}
                className="rounded-xl bg-primary px-4 py-3 text-white">Try again</button>
            </div>
          ) : (
            <iframe ref={frame} title="5th floor interactive map" src="/models/floor-5/viewer.html"
              onError={() => setError(true)}
              onLoad={event => {
                if (!event.currentTarget.contentDocument?.getElementById("viewport")) setError(true);
                else setLoaded(true);
              }}
              className="relative block h-full w-full border-0" />
          )}
        </div>
      </div>
    </dialog>
  );

  return (
    <dialog ref={dialog} onCancel={onClose} onClick={e => {
      if (e.target === dialog.current) onClose();
    }} aria-labelledby="floor-model-title"
      className="floor-dialog floor-walkthrough p-0 shadow-2xl backdrop:bg-black/60">
      <div className="flex h-full flex-col bg-white">
        <div className="flex shrink-0 items-center justify-between px-4 py-1 sm:px-5">
          <h2 id="floor-model-title" className="text-xl font-bold text-primary">{label}</h2>
          <button type="button" autoFocus onClick={onClose}
            className="min-h-11 rounded-xl px-3 font-bold text-primary hover:bg-slate-100">Close</button>
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 bg-slate-100 overflow-hidden">
            <div hidden={walking} className="h-full">
              {ready && !error && createElement("model-viewer", {
                ref: viewer,
                src: "/models/bau-floor-" + floor + ".glb",
                alt: "Interactive 3D model of " + label,
                "camera-controls": "",
                "auto-rotate": rotating && !walking ? "" : undefined,
                "auto-rotate-delay": "1500",
                "rotation-per-second": "15deg",
                "camera-orbit": "0deg 55deg auto",
                "shadow-intensity": "1",
                "touch-action": "none",
                style: { width: "100%", height: "100%" },
              })}
              {!loaded && !error && (
                <p role="status" className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  Loading {label}.
                </p>
              )}
              {error ? (
                <div role="alert" className="absolute inset-0 grid place-items-center p-6 text-center">
                  The model could not load. Please close the viewer and try again.
                </div>
              ) : (
                <button type="button" disabled={!loaded} onClick={() => setRotating(v => !v)}
                  aria-label={rotating ? "Pause rotation" : "Resume rotation"}
                  title={rotating ? "Pause rotation" : "Resume rotation"}
                  className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-xl bg-white text-primary shadow disabled:opacity-50">
                  {rotating ? <Pause size={19} /> : <Play size={19} />}
                </button>
              )}
            </div>
            {walking && <WalkInside floor={floor} label={label} />}
          </div>
          <div className={styles.bar} data-walking={walking || undefined}>
            <p aria-live="polite">
              {walking ? <>
                <span className="sm:hidden">Use the joystick to move · Drag to look</span>
                <span className="hidden sm:inline">Joystick or WASD to move · Drag or Q/E to look · Tap the map to jump</span>
              </> : "Drag to rotate · Scroll or pinch to zoom · Two fingers to pan"}
            </p>
            <nav className={styles.modes} aria-label="View mode">
              <button type="button" aria-pressed={!walking} onClick={() => setWalking(false)}>
                <Box size={19} />3D
              </button>
              <button type="button" aria-pressed={walking} onClick={() => setWalking(true)}>
                <Footprints size={19} />Walk inside
              </button>
            </nav>
          </div>
        </div>
      </div>
    </dialog>
  );
}
