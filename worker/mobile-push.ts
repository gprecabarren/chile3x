import { mobilePushKeys } from "../lib/mobile-push-keys";
import { mobilePushPayload, MOBILE_PUSH_MESSAGES, readMobilePushSubscription } from "../lib/mobile-push-policy";
import { canDeliverMobilePush } from "../lib/mobile-push-options";
import type { MobilePushContext, MobilePushDetail } from "../lib/mobile-push-copy";
import { isAdminAccessLevel } from "../lib/admin-permissions";

type PushEnv = Pick<Env, "DB" | "X_SETTINGS_ENCRYPTION_KEY">;
export type PushJob = { device_id: string; kind: string; revision: string };
export type PushDevice = { id: string; endpoint: string; public_key: string; auth_secret: string };
type DeliveryDevice = PushDevice & PushJob & {
  role: string;
  access_level: string | null;
  audit_enabled: number;
  enabled_kinds: string | null;
  context: string | null;
  quantity: number;
  profile_handle: string | null;
  account_handle: string | null;
};
const DELIVERY_TTL = 1800;
const DEVICE_MAX_AGE = 180 * 86400;

export async function sendMobilePush(db: D1Database, keys: NonNullable<Awaited<ReturnType<typeof mobilePushKeys>>>,
  device: PushDevice, kind: string, detail?: MobilePushDetail, revision?: string) {
  const subscription = { endpoint: device.endpoint, keys: { p256dh: device.public_key, auth: device.auth_secret } };
  if (!readMobilePushSubscription(subscription)) return "expired";
  let status: number;
  try {
    const { default: webPush } = await import("web-push");
    const payload = mobilePushPayload(kind, keys.subject, detail, revision);
    const details = webPush.generateRequestDetails(subscription, JSON.stringify(payload), {
      vapidDetails: keys, contentEncoding: "aes128gcm", TTL: DELIVERY_TTL, topic: payload.tag, urgency: kind === "test" ? "high" : "normal",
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

export async function readPushDeliveries(db: D1Database, jobs: PushJob[], ttl: number) {
  // Recheck the current permissions and the target for both transports.
  const devices = await db.prepare(`SELECT d.id,d.endpoint,d.public_key,d.auth_secret,d.audit_enabled,d.enabled_kinds,u.role,a.access_level,
        p.device_id,p.kind,p.revision,p.context,p.quantity,target.handle AS profile_handle,account.username AS account_handle
      FROM json_each(?) claim
      JOIN mobile_push_pending p ON p.device_id=claim.value->>0 AND p.kind=claim.value->>1 AND p.revision=claim.value->>2
      JOIN mobile_push_devices d ON d.id=p.device_id
      JOIN users u ON u.id=d.user_id
      LEFT JOIN admin_github_access a ON a.user_id=u.id AND a.is_active=1
      LEFT JOIN users account ON account.id=p.context->>'account'
      LEFT JOIN profiles target ON target.id=p.context->>'profile'
      LEFT JOIN message_conversations chat ON chat.id=p.context->>'conversation'
      WHERE u.is_active=1 AND d.updated_at>=unixepoch()-? AND p.requested_at>=unixepoch()-? AND p.attempts<=3
        AND (p.context->>'account' IS NULL OR account.id IS NOT NULL)
        AND (p.context->>'profile' IS NULL OR (target.id IS NOT NULL AND target.is_demo=0 AND (
          (p.kind='city_arrival' AND target.city=p.context->>'city' AND target.status='approved'
            AND target.owner_hidden_at IS NULL AND target.trashed_at IS NULL
            AND EXISTS (SELECT 1 FROM users owner WHERE owner.id=target.owner_id AND owner.is_active=1)
            AND (target.agency_custodian_id IS NULL OR EXISTS (
              SELECT 1 FROM profiles agency JOIN users operator ON operator.id=agency.owner_id
              WHERE agency.id=target.agency_custodian_id AND agency.type='agency' AND agency.status='approved'
                AND agency.owner_hidden_at IS NULL AND agency.trashed_at IS NULL AND operator.is_active=1
            )))
          OR (p.kind<>'city_arrival' AND (u.role='admin' OR target.owner_id=u.id)
            AND (target.trashed_at IS NULL OR p.context->>'state'='trashed'))
        )))
        AND (p.context->>'conversation' IS NULL OR ((chat.owner_user_id=u.id OR chat.visitor_user_id=u.id)
          AND NOT EXISTS (SELECT 1 FROM message_conversation_preferences pref WHERE pref.conversation_id=chat.id
            AND (pref.blocked_at IS NOT NULL OR (pref.user_id=u.id AND pref.is_muted=1)))))
      `).bind(JSON.stringify(jobs.map(job => [job.device_id, job.kind, job.revision])), DEVICE_MAX_AGE, ttl)
    .all<DeliveryDevice>();
  return new Map(devices.results.map(device => [device.revision, device]));
}

export function allowedPushDetail(job: PushJob, device: DeliveryDevice | undefined) {
  const accessLevel = isAdminAccessLevel(device?.access_level) ? device.access_level : null;
  if (!device || !Object.hasOwn(MOBILE_PUSH_MESSAGES, job.kind)
    || !canDeliverMobilePush(job.kind, { role: device.role, accessLevel }, device)) return null;
  const detail: MobilePushDetail | undefined = device.context ? {
    context: JSON.parse(device.context) as MobilePushContext,
    quantity: device.quantity,
    profileHandle: device.profile_handle,
    accountHandle: device.account_handle,
  } : undefined;
  return { device, detail };
}

export async function deletePushJobs(db: D1Database, jobs: PushJob[]) {
  if (!jobs.length) return;
  await db.prepare(`DELETE FROM mobile_push_pending WHERE (device_id,kind,revision) IN
    (SELECT value->>0,value->>1,value->>2 FROM json_each(?))`)
    .bind(JSON.stringify(jobs.map(job => [job.device_id, job.kind, job.revision]))).run();
}

export async function deliverMobilePush(env: PushEnv) {
  const keys = await mobilePushKeys(env.X_SETTINGS_ENCRYPTION_KEY);
  if (!keys) return;
  // Windows jobs remain available for the paired app to fetch and acknowledge.
  const jobs = await env.DB.prepare(`UPDATE mobile_push_pending SET available_at=unixepoch()+240, attempts=attempts+1
    WHERE rowid IN (SELECT p.rowid FROM mobile_push_pending p JOIN mobile_push_devices d ON d.id=p.device_id
      WHERE p.available_at<=unixepoch() AND d.endpoint NOT GLOB 'windows:*' ORDER BY p.available_at,p.rowid LIMIT 12)
    RETURNING device_id,kind,revision,quantity`).all<PushJob>();
  for (let start = 0; start < jobs.results.length; start += 4) {
    const batch = jobs.results.slice(start, start + 4);
    const byRevision = await readPushDeliveries(env.DB, batch, DELIVERY_TTL);
    const done = await Promise.all(batch.map(async job => {
      const delivery = allowedPushDetail(job, byRevision.get(job.revision));
      if (!delivery) return job;
      const result = await sendMobilePush(env.DB, keys, delivery.device, job.kind, delivery.detail, job.revision);
      return result === "retry" ? null : job;
    }));
    await deletePushJobs(env.DB, done.filter(entry => entry !== null));
  }
}

export async function purgeExpiredMobilePush(env: Pick<PushEnv, "DB">) {
  await env.DB.prepare("DELETE FROM mobile_push_devices WHERE id IN (SELECT id FROM mobile_push_devices WHERE updated_at<unixepoch()-? LIMIT 100)")
    .bind(DEVICE_MAX_AGE).run();
}
