export function pushConfiguration() {
  const secret = process.env.BAU_PUSHY_SECRET_API_KEY?.trim();
  const appId = process.env.BAU_PUSHY_APP_ID?.trim();
  return secret && appId ? { secret, appId } : null;
}

type PushOutcome = { status: "accepted"; receipt: string; devices: number } |
  { status: "rejected"; reason: string } | { status: "unknown" };

// Only the receipt stored on the server may be used to cancel a queued push.
export async function cancelPendingPush(receipt: string): Promise<boolean> {
  const config = pushConfiguration();
  if (!config || !/^[A-Za-z0-9_-]{1,256}$/.test(receipt)) return false;
  const url = new URL("https://api.pushy.me/pushes/" + receipt);
  url.searchParams.set("api_key", config.secret);
  try {
    const response = await fetch(url, {
      method: "DELETE", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
    });
    return response.ok && (await response.json())?.success === true;
  } catch { return false; }
}

export async function notifyEnrolledPhones(secret: string, id: string, expiresAt: number): Promise<PushOutcome> {
  const ttl = Math.floor((expiresAt - Date.now()) / 1000);
  if (ttl <= 0) return { status: "rejected", reason: "This alert has expired." };
  const url = new URL("https://api.pushy.me/push");
  url.searchParams.set("api_key", secret);
  const title = "BAU campus emergency alert";
  const message = "Open BAU Connect for current instructions.";
  try {
    const response = await fetch(url, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: "/topics/bau-campus-emergencies", time_to_live: ttl, collapse_key: id.replace(/-/g, ""),
        data: { kind: "campus-emergency", alertId: id, expiresAt: String(expiresAt), message },
        notification: { title, body: message,
          // APNs falls back to the system tone on versions without the bundled file.
          sound: process.env.BAU_IOS_CAMPUS_TONE === "default" ? "default" : "BAUCampusAlert.wav" },
      }),
    });
    const result = await response.json();
    if (response.ok && result?.success === true && typeof result.id === "string" && result.id.length > 0 &&
        result.id.length <= 256 && Number.isSafeInteger(result.info?.devices) && result.info.devices > 0) {
      return { status: "accepted", receipt: result.id, devices: result.info.devices };
    }
    if (response.status >= 400 && response.status < 500 && response.status !== 408 && typeof result?.code === "string") {
      const reason = result.code === "NO_RECIPIENTS" ? "No phones are enrolled yet." :
        result.code === "NO_APNS_AUTH" ? "Apple push authentication is missing in Pushy." : "Pushy rejected the request. Check the BAU Connect account.";
      return { status: "rejected", reason };
    }
  } catch { /* A timeout may occur after acceptance. Never automatically rebroadcast. */ }
  return { status: "unknown" };
}
