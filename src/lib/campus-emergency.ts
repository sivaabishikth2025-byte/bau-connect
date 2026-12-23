// Pushy's time_to_live supports up to 365 days.
export const MAX_ALERT_MINUTES = 365 * 24 * 60;

export function isAlertId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
}

export function alertMinutes(minutes: unknown, hours?: unknown) {
  // Existing clients and pending drafts used hours. Never guess between two values.
  if (minutes === undefined && typeof hours === "number" && Number.isSafeInteger(hours)) {
    minutes = hours * 60;
  } else if (hours !== undefined) return null;
  return typeof minutes === "number" && Number.isSafeInteger(minutes) &&
    minutes >= 1 && minutes <= MAX_ALERT_MINUTES ? minutes : null;
}

export function parseEmergencyDraft(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const { id, title, body, minutes, hours, delivery, action } = input as Record<string, unknown>;
  if (action !== undefined || delivery !== "push" || !isAlertId(id)) return null;
  if (typeof title !== "string" || !title.trim() || title.trim().length > 120) return null;
  if (typeof body !== "string" || !body.trim() || body.trim().length > 1200) return null;
  const duration = alertMinutes(minutes, hours);
  if (!duration) return null;
  return { id, title: title.trim(), body: body.trim(), minutes: duration, delivery: "push" as const };
}
