let player: AudioContext | undefined;
let enabledAt = 0;
const played = new Set<string>();
const preference = "bau-campus-alert-sound";

export function soundEnabled() {
  if (enabledAt) return true;
  try { return localStorage.getItem(preference) === "on"; } catch { return false; }
}

function chime(audio: AudioContext) {
  const start = audio.currentTime;
  for (const [offset, frequency] of [[0, 660], [0.22, 880]]) {
    const note = audio.createOscillator();
    const volume = audio.createGain();
    const time = start + offset;
    note.frequency.value = frequency;
    volume.gain.setValueAtTime(0.001, time);
    volume.gain.exponentialRampToValueAtTime(0.12, time + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    note.connect(volume); volume.connect(audio.destination);
    note.start(time); note.stop(time + 0.2);
    note.onended = () => { note.disconnect(); volume.disconnect(); };
  }
}

export async function enableSound(preview = true) {
  if (!window.AudioContext) throw new Error("This device does not support in-app sound.");
  player ??= new AudioContext();
  await player.resume();
  if (player.state !== "running") throw new Error("This device could not enable sound. Try again.");
  if (preview) chime(player);
  enabledAt ||= Date.now();
  try { localStorage.setItem(preference, "on"); } catch { /* Session-only preference. */ }
}

export function disableSound() {
  enabledAt = 0;
  played.clear();
  try { localStorage.removeItem(preference); } catch { /* Session-only preference. */ }
}

export function restoreSoundAfterInteraction() {
  const resume = () => {
    if (soundEnabled() && (!enabledAt || player?.state !== "running")) void enableSound(false).catch(() => {});
  };
  window.addEventListener("pointerdown", resume);
  window.addEventListener("keydown", resume);
  return () => {
    window.removeEventListener("pointerdown", resume);
    window.removeEventListener("keydown", resume);
  };
}

export function soundNewAlert(id: string, issuedAt: number, expiresAt: number) {
  if (!enabledAt || !player || player.state !== "running" || document.visibilityState !== "visible") return;
  if (issuedAt < enabledAt || expiresAt <= Date.now() || played.has(id)) return;
  played.add(id);
  chime(player);
}
