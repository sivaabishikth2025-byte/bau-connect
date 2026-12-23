import { Timestamp, type DocumentReference } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { apiError, ApiError, requireUser } from "@/lib/server-auth";
import { alertMinutes, isAlertId, parseEmergencyDraft } from "@/lib/campus-emergency";
import { cancelPendingPush, notifyEnrolledPhones, pushConfiguration } from "@/lib/campus-push";

async function cancelQueue(dispatch: DocumentReference, receipt: string) {
  if (!await cancelPendingPush(receipt)) return "unconfirmed";
  // An audit outage must not undo a successful end or trigger another send.
  await dispatch.update({ queueCancelledAt: Date.now() }).catch(() => {});
  return "cancelled";
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser(req, true);
    const input = await req.json().catch(() => null);
    if (input?.action !== "end" || !isAlertId(input.id)) throw new ApiError(400, "Select an alert to end.");
    const db = adminDb();
    const dispatch = db.collection("campusEmergencyDispatch").doc(input.id);
    const alert = db.collection("campusEmergencies").doc(input.id);
    const result = await db.runTransaction(async tx => {
      const record = (await tx.get(dispatch)).data();
      if (!record) throw new ApiError(404, "Alert not found.");
      if (!record.endedAt) {
        const now = Date.now();
        if (record.expiresAt <= now) throw new ApiError(410, "This alert has already expired.");
        const end = Timestamp.fromMillis(now);
        // Older app sessions only check expiresAt. Keep the original expiry in the private audit.
        tx.update(alert, { expiresAt: end, endedAt: end });
        tx.update(dispatch, { endedAt: now, endedBy: user.uid });
      }
      return record;
    });
    let queue = "unconfirmed";
    if (result.queueCancelledAt) queue = "cancelled";
    else if (result.status === "rejected") queue = "not-needed";
    else if (result.status === "accepted" && result.receipt) queue = await cancelQueue(dispatch, result.receipt);
    return NextResponse.json({ ok: true, queue });
  } catch (error) { return apiError(error); }
}

export async function GET(req: NextRequest) {
  try {
    await requireUser(req);
    return NextResponse.json({ appId: pushConfiguration()?.appId ?? null }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req, true);
    const draft = parseEmergencyDraft(await req.json().catch(() => null));
    if (!draft) throw new ApiError(400, "Enter a headline, instructions and an alert duration.");
    const db = adminDb();
    const dispatch = db.collection("campusEmergencyDispatch").doc(draft.id);
    const alert = db.collection("campusEmergencies").doc(draft.id);
    const settings = pushConfiguration();
    const job = await db.runTransaction(async tx => {
      const old = (await tx.get(dispatch)).data();
      const now = Date.now();
      if (old) {
        if (old.delivery !== "push" || old.uid !== user.uid || old.title !== draft.title || old.body !== draft.body ||
            alertMinutes(old.minutes, old.hours) !== draft.minutes) {
          throw new ApiError(409, "This alert ID already belongs to another draft.");
        }
        if (old.endedAt) throw new ApiError(410, "This alert has been ended.");
        if (old.expiresAt <= now) throw new ApiError(410, "This alert has expired.");
        if (old.status === "accepted") return { accepted: true as const, devices: Number(old.devices) };
        if (old.status !== "rejected") throw new ApiError(409, "Dispatch is pending or unconfirmed. Check Pushy's delivery history before sending another alert.");
      }
      if (!settings) throw new ApiError(503, "BAU Connect phone notifications are not configured yet.");
      const issuedAt = old?.issuedAt ?? now;
      const expiresAt = old?.expiresAt ?? now + draft.minutes * 60000;
      if (!old) tx.set(alert, { title: draft.title, body: draft.body,
        issuedAt: Timestamp.fromMillis(issuedAt), expiresAt: Timestamp.fromMillis(expiresAt) });
      tx.set(dispatch, { ...draft, uid: user.uid, issuedAt, expiresAt, status: "sending" });
      return { accepted: false as const, expiresAt: Number(expiresAt) };
    });
    if (job.accepted) return NextResponse.json({ ok: true, devices: job.devices });
    const outcome = await notifyEnrolledPhones(settings!.secret, draft.id, job.expiresAt);
    // A second admin may have ended the alert while the provider was responding.
    const ended = await db.runTransaction(async tx => {
      const current = (await tx.get(dispatch)).data();
      tx.update(dispatch, outcome);
      return !!current?.endedAt;
    });
    if (ended) {
      if (outcome.status === "accepted") await cancelQueue(dispatch, outcome.receipt);
      throw new ApiError(410, "This alert has been ended. Some phones may already have received it.");
    }
    if (outcome.status === "rejected") throw new ApiError(503, "Instructions are posted in the app. " + outcome.reason);
    if (outcome.status === "unknown") throw new ApiError(409, "Instructions are posted. Phone dispatch is unconfirmed. Check Pushy's delivery history.");
    return NextResponse.json({ ok: true, devices: outcome.devices });
  } catch (error) { return apiError(error); }
}
