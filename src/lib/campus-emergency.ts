export const ALERT_LIFETIMES = [1, 4, 12] as const;

export function parseEmergencyDraft(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const { id, title, body, hours, delivery } = input as Record<string, unknown>;
  if (delivery !== "push") return null;
  if (typeof id !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return null;
  if (typeof title !== "string" || !title.trim() || title.trim().length > 120) return null;
  if (typeof body !== "string" || !body.trim() || body.trim().length > 1200) return null;
  if (!ALERT_LIFETIMES.some(value => value === hours)) return null;
  return { id, title: title.trim(), body: body.trim(), hours: Number(hours), delivery: "push" as const };
}
