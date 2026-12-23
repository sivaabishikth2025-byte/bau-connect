const preference = "bau-campus-alert-sound";

export function soundEnabled() {
  try { return localStorage.getItem(preference) === "on"; } catch { return false; }
}

export function rememberSound(enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(preference, "on");
    else localStorage.removeItem(preference);
  } catch { /* The provider still holds the current session's preference. */ }
}

// Four alternating pulses with a short fade on each edge. Leave room to hear instructions.
export function campusTone(samples: Float32Array, rate: number) {
  for (let i = 0; i < samples.length; i++) {
    const t = (i / rate) % 6;
    const pulse = Math.floor(t / 0.4);
    const offset = t - pulse * 0.4;
    if (pulse >= 4 || offset >= 0.32) continue;
    const fade = Math.min(1, offset / 0.012, (0.32 - offset) / 0.035);
    const phase = 2 * Math.PI * (pulse % 2 ? 990 : 740) * offset;
    samples[i] = fade * (0.34 * Math.sin(phase) + 0.06 * Math.sin(2 * phase));
  }
}

// One player for the entire signed-in session, including route changes and overlapping alerts.
export class CampusAlarm {
  private audio?: AudioContext;
  private source?: AudioBufferSourceNode;
  private until = 0;
  private enabled = false;
  private previewPending = false;
  private disposed = false;

  constructor(private report: (status: "idle" | "blocked" | "playing" | "unavailable") => void) {}

  update(enabled: boolean, until: number) {
    if (this.disposed) return;
    this.enabled = enabled;
    this.until = enabled && until > Date.now() ? until : 0;
    if (!this.until) {
      if (this.source?.loop || !enabled) this.stop();
      return;
    }
    this.previewPending = false;
    this.unlock();
  }

  // Call synchronously from a user gesture, even before the first alert on iOS.
  unlock(preview = false) {
    if (this.disposed || !this.enabled || document.visibilityState !== "visible") return;
    if (preview && !this.until) this.previewPending = true;
    try {
      if (!this.audio || this.audio.state === "closed") {
        this.audio = new window.AudioContext();
        this.audio.onstatechange = () => this.sync();
      }
      if (this.audio.state !== "running") {
        void this.audio.resume().then(() => this.sync(), () => this.sync());
      }
      this.sync();
    } catch { this.report("unavailable"); }
  }

  private sync() {
    if (this.disposed) return;
    const audio = this.audio;
    const remaining = (this.until - Date.now()) / 1000;
    if (!this.enabled || document.visibilityState !== "visible" || (remaining <= 0 && !this.previewPending)) {
      if (this.source?.loop || !this.enabled || document.visibilityState !== "visible") this.stop();
      return;
    }
    if (!audio || audio.state !== "running") {
      if (this.source) this.stop();
      this.report("blocked");
      return;
    }
    try {
      if (this.source?.loop && remaining > 0) {
        // Replacing the scheduled stop changes the deadline without restarting the pattern.
        this.source.stop(audio.currentTime + remaining);
        return;
      }
      this.stop();
      const loop = remaining > 0;
      const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * (loop ? 6 : 1.6)), audio.sampleRate);
      campusTone(buffer.getChannelData(0), audio.sampleRate);
      const source = audio.createBufferSource();
      this.source = source;
      source.buffer = buffer;
      source.loop = loop;
      source.connect(audio.destination);
      source.onended = () => { if (source === this.source) this.stop(); };
      source.start();
      if (loop) source.stop(audio.currentTime + remaining);
      this.report("playing");
    } catch {
      this.stop();
      this.report("unavailable");
    }
  }

  stop() {
    this.previewPending = false;
    if (this.source) {
      this.source.onended = null;
      try { this.source.stop(); } catch { /* Already ended. */ }
      this.source.disconnect();
      this.source = undefined;
    }
    if (!this.disposed) this.report("idle");
  }

  dispose() {
    this.disposed = true;
    this.stop();
    if (this.audio) {
      this.audio.onstatechange = null;
      void this.audio.close().catch(() => {});
    }
  }
}
