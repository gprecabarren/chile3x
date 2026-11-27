import { mobilePushKeys } from "../lib/mobile-push-keys";
import { mobilePushPayload, MOBILE_PUSH_MESSAGES, readMobilePushSubscription } from "../lib/mobile-push-policy";
import { canDeliverMobilePush } from "../lib/mobile-push-options";
import { isAdminAccessLevel } from "../lib/admin-permissions";

type PushEnv = Pick<Env, "DB" | "X_SETTINGS_ENCRYPTION_KEY">;
type PushJob = { device_id: string; kind: string; revision: string; attempts: number };
export type PushDevice = { id: string; endpoint: string; public_key: string; auth_secret: string };
type DeliveryDevice = PushDevice & { role: string; access_level: string | null; audit_enabled: number; enabled_kinds: string | null };
const DELIVERY_TTL = 1800;
const DEVICE_MAX_AGE = 180 * 86400;

export async function sendMobilePush(db: D1Database, keys: NonNullable<Awaited<ReturnType<typeof mobilePushKeys>>>, device: PushDevice, kind: string) {
  const subscription = { endpoint: device.endpoint, keys: { p256dh: device.public_key, auth: device.auth_secret } };
  if (!readMobilePushSubscription(subscription)) return "expired";
  let status: number;
  try {
    const { default: webPush } = await import("web-push");
    const details = webPush.generateRequestDetails(subscription, JSON.stringify(mobilePushPayload(kind, keys.subject)), {
      vapidDetails: keys, contentEncoding: "aes128gcm", TTL: DELIVERY_TTL, topic: kind, urgency: kind === "test" ? "high" : "normal",
    });
    const headers = new Headers(Object.entries(details.headers).map(([key, value]): [string, string] => [key, String(value)]));
    headers.delete("content-length");
    const response = await fetch(details.endpoint, { method: "POST", headers,
      body: details.body ? Uint8Array.from(details.body) : null, redirect: "manual", signal: AbortSignal.timeout(6000) });
    status = response.status;
    await response.body?.cancel().catch(() => {});
  } catch {
    console.warn("Mobile push request failed", { kind });
    return "retry";
  }
  if (status >= 200 && status < 300) return "accepted";
  if (status === 404 || status === 410) {
    await db.prepare("DELETE FROM mobile_push_devices WHERE id=? AND endpoint=? AND public_key=? AND auth_secret=?")
      .bind(device.id, device.endpoint, device.public_key, device.auth_secret).run();
    return "expired";
  }
  console.warn("Mobile push provider rejected request", { kind, status, provider: new URL(device.endpoint).hostname });
  return status < 400 || status >= 500 || [401, 403, 429].includes(status) ? "retry" : "rejected";
}

export async function deliverMobilePush(env: PushEnv) {
  const keys = await mobilePushKeys(env.X_SETTINGS_ENCRYPTION_KEY);
  if (!keys) return;
  const jobs = await env.DB.prepare(`UPDATE mobile_push_pending SET available_at=unixepoch()+240, attempts=attempts+1
    WHERE rowid IN (SELECT rowid FROM mobile_push_pending WHERE available_at<=unixepoch() ORDER BY available_at LIMIT 8)
    RETURNING device_id,kind,revision,attempts`).all<PushJob>();
  if (!jobs.results.length) return;
  await Promise.all(jobs.results.map(async ({ device_id, kind, revision, attempts }) => {
    const discard = () => env.DB.prepare("DELETE FROM mobile_push_pending WHERE device_id=? AND kind=? AND revision=?")
      .bind(device_id, kind, revision).run();
    // A queued delivery never grants access. Revalidate opt-in and role after
    // the claim, and avoid exposing message content or audit metadata in push.
    const device = await env.DB.prepare(`SELECT d.id,d.endpoint,d.public_key,d.auth_secret,d.audit_enabled,d.enabled_kinds,u.role,a.access_level
      FROM mobile_push_devices d JOIN users u ON u.id=d.user_id
      JOIN mobile_push_pending p ON p.device_id=d.id
      LEFT JOIN admin_github_access a ON a.user_id=u.id AND a.is_active=1
      WHERE d.id=? AND p.kind=? AND p.revision=? AND u.is_active=1
        AND d.updated_at>=unixepoch()-? AND p.requested_at>=unixepoch()-?`)
      .bind(device_id, kind, revision, DEVICE_MAX_AGE, DELIVERY_TTL).first<DeliveryDevice>();
    const accessLevel = isAdminAccessLevel(device?.access_level) ? device.access_level : null;
    if (!device || !MOBILE_PUSH_MESSAGES[kind] || attempts > 3
      || !canDeliverMobilePush(kind, { role: device.role, accessLevel }, device)) { await discard(); return; }
    if (await sendMobilePush(env.DB, keys, device, kind) !== "retry") await discard();
  }));
}

export async function purgeExpiredMobilePush(env: Pick<PushEnv, "DB">) {
  await env.DB.prepare("DELETE FROM mobile_push_devices WHERE id IN (SELECT id FROM mobile_push_devices WHERE updated_at<unixepoch()-? LIMIT 100)")
    .bind(DEVICE_MAX_AGE).run();
}
