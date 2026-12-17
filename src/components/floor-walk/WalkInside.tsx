"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight, MapPin, RotateCcw } from "lucide-react";
import { places } from "./places.mjs";
import styles from "./walk.module.css";

export default function WalkInside({ floor, label }: { floor: string; label: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const options = places[Number(floor) as keyof typeof places];

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fail = () => {
      if (signal.aborted) return;
      controller.abort();
      setStatus("error");
    };
    import("./controls.mjs").then(async ({ startWalk }) => {
      if (signal.aborted) return;
      await startWalk(root.current, floor, signal, fail);
      if (!signal.aborted) setStatus("ready");
    }).catch(fail);
    return () => controller.abort();
  }, [attempt, floor]);

  return (
    <div className={styles.walk} ref={root}>
      <div className={styles.tools}>
        <label>
          <MapPin size={18} />
          <select aria-label="Go to an area" disabled={status !== "ready"} defaultValue="0">
            <option disabled value="">Go to an area</option>
            {options.map(([name], index) => <option key={index} value={index}>{name}</option>)}
          </select>
          <ChevronDown size={18} />
        </label>
        <button type="button" data-reset aria-label="Reset view" title="Reset view" disabled={status !== "ready"}>
          <RotateCcw size={19} />
        </button>
      </div>
      <div className={styles.view}>
        <canvas key={attempt} data-view tabIndex={0} aria-label={label + " first-person view"} />
        <button className={styles.locator} disabled={status !== "ready"} aria-label="Tap the small map to move">
          <canvas data-mini />
        </button>
        <div data-joystick role="group" aria-label="Drag the joystick to walk" className={styles.pad}>
          <ChevronUp /><ChevronRight /><ChevronDown /><ChevronLeft /><span />
        </div>
        {status === "loading" && <div className={styles.message} role="status">Loading walkthrough…</div>}
        {status === "error" && (
          <div className={styles.message} role="alert">
            <p>The walkthrough couldn’t load. Try again or return to 3D.</p>
            <button type="button" className="rounded-xl bg-primary px-4 py-3 text-white"
              onClick={() => { setStatus("loading"); setAttempt(v => v + 1); }}>Try again</button>
          </div>
        )}
      </div>
    </div>
  );
}
