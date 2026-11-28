import { isAdminAccessLevel } from "./admin-permissions";
import { mobilePushOpenPath } from "./mobile-push-destination";
import { mobilePushBody } from "./mobile-push-copy";
import { effectiveMobilePushPreferences, mobilePushSections } from "./mobile-push-options";
import { allowedPushDetail, deletePushJobs, readPushDeliveries, type PushJob } from "../worker/mobile-push";

export const WINDOWS_PUSH_SETTINGS = "/admin/avisos-windows";
export const WINDOWS_PUSH_REVISION = /^[a-f0-9]{32}$/;
export const WINDOWS_PAIR_CODE = /^W1-[A-Za-z0-9_-]{22}$/;
export const WINDOWS_PUSH_TTL = 86400;
const DEVICE_MAX_AGE = 180 * 86400;

type Device = { id: string; access_level: string; user_id: string; protected_email: string | null };

export async function windowsPushDevice(db: D1Database, tokenHash: string) {
  const device = await db.prepare(`SELECT d.id,d.user_id,a.access_level,a.protected_email FROM mobile_push_devices d
    JOIN users u ON u.id=d.user_id AND u.is_active=1 AND u.role='admin'
    JOIN admin_github_access a ON a.user_id=u.id AND a.is_active=1
    WHERE d.browser_key_hash=? AND d.endpoint GLOB 'windows:*' AND d.updated_at>=unixepoch()-?`)
    .bind(tokenHash, DEVICE_MAX_AGE).first<Device>();
  if (!device || !isAdminAccessLevel(device.access_level)) return null;
  const sections = mobilePushSections({ role: "admin", accessLevel: device.access_level });
  return sections.length ? device : null;
}

export async function readWindowsPairing(db: D1Database, codeHash: string, tokenHash: string, id: string) {
  // Consume the code only if its live GitHub session still belongs to an eligible
  // administrator. An interrupted response can be retried by the same app.
  const gate = await db.prepare(`SELECT a.access_level,p.user_id,a.protected_email FROM admin_windows_pairings p
    JOIN users u ON u.id=p.user_id AND u.role='admin' AND u.is_active=1
    JOIN admin_github_access a ON a.user_id=u.id AND a.is_active=1
    JOIN auth_sessions s ON s.id=p.session_id AND s.user_id=u.id AND s.auth_method='github'
    WHERE p.code_hash=? AND p.expires_at>=unixepoch() AND datetime(s.expires_at)>datetime('now')`)
    .bind(codeHash).first<Omit<Device, "id">>();
  return gate && isAdminAccessLevel(gate.access_level) && mobilePushSections({ role: "admin", accessLevel: gate.access_level }).length
    ? { ...gate, deviceId: id, codeHash, tokenHash, preferences: effectiveMobilePushPreferences({ role: "admin", accessLevel: gate.access_level }) }
    : null;
}

export async function confirmWindowsPairing(db: D1Database, gate: NonNullable<Awaited<ReturnType<typeof readWindowsPairing>>>) {
  const rows = await db.batch([
    db.prepare(`INSERT INTO mobile_push_devices(id,browser_key_hash,user_id,endpoint,public_key,auth_secret,enabled_kinds)
      SELECT ?,?,p.user_id,?,'','',? FROM admin_windows_pairings p
      JOIN users u ON u.id=p.user_id AND u.role='admin' AND u.is_active=1
      JOIN admin_github_access a ON a.user_id=u.id AND a.is_active=1 AND a.access_level=?
      JOIN auth_sessions s ON s.id=p.session_id AND s.user_id=u.id AND s.auth_method='github'
      WHERE p.code_hash=? AND p.user_id=? AND p.expires_at>=unixepoch() AND p.consumed_by IS NULL
        AND datetime(s.expires_at)>datetime('now')
      ON CONFLICT(browser_key_hash) DO NOTHING`).bind(gate.deviceId, gate.tokenHash, "windows:" + gate.deviceId,
      JSON.stringify(gate.preferences), gate.access_level, gate.codeHash, gate.user_id),
    db.prepare(`UPDATE admin_windows_pairings SET consumed_by=? WHERE code_hash=? AND consumed_by IS NULL
      AND EXISTS (SELECT 1 FROM mobile_push_devices d WHERE d.id=? AND d.user_id=admin_windows_pairings.user_id)`)
      .bind(gate.tokenHash, gate.codeHash, gate.deviceId),
    db.prepare(`SELECT 1 FROM admin_windows_pairings p JOIN mobile_push_devices d ON d.user_id=p.user_id
      WHERE p.code_hash=? AND p.expires_at>=unixepoch() AND p.consumed_by=? AND d.browser_key_hash=? AND d.endpoint GLOB 'windows:*'`)
      .bind(gate.codeHash, gate.tokenHash, gate.tokenHash),
  ]);
  return rows[2].results.length > 0;
}

export async function pollWindowsPush(db: D1Database, deviceId: string, acknowledged: string[], canRead: () => Promise<boolean>) {
  if (acknowledged.length) {
    await db.prepare(`DELETE FROM mobile_push_pending WHERE device_id=? AND attempts>0 AND revision IN (SELECT value FROM json_each(?))`)
      .bind(deviceId, JSON.stringify(acknowledged)).run();
  }
  // Freeze these revisions until acknowledged instead of combining later
  // writes with a notification that the computer may already have shown.
  const jobs = await db.prepare(`UPDATE mobile_push_pending SET attempts=1 WHERE rowid IN (
    SELECT rowid FROM mobile_push_pending WHERE device_id=? AND requested_at>=unixepoch()-?
    ORDER BY requested_at,rowid LIMIT 10)
    RETURNING device_id,kind,revision,requested_at`).bind(deviceId, WINDOWS_PUSH_TTL).all<PushJob & { requested_at: number }>();
  await db.prepare("UPDATE mobile_push_devices SET updated_at=unixepoch() WHERE id=? AND updated_at<unixepoch()-3600")
    .bind(deviceId).run();
  if (!jobs.results.length) return [];
  if (!(await canRead())) return null;
  const deliveries = await readPushDeliveries(db, jobs.results, WINDOWS_PUSH_TTL);
  const invalid: PushJob[] = [];
  const messages = jobs.results.sort((a, b) => a.requested_at - b.requested_at).flatMap(job => {
    const delivery = allowedPushDetail(job, deliveries.get(job.revision));
    if (!delivery || delivery.device.role !== "admin") {
      invalid.push(job);
      return [];
    }
    return [{ id: job.revision, title: "Chile3X", body: mobilePushBody(job.kind, delivery.detail),
      path: mobilePushOpenPath(job.kind, delivery.detail?.context) }];
  });
  await deletePushJobs(db, invalid);
  return messages;
}

export async function purgeExpiredWindowsPush(db: D1Database) {
  await db.batch([
    db.prepare("DELETE FROM admin_windows_pairings WHERE expires_at<unixepoch()"),
    db.prepare(`DELETE FROM mobile_push_pending WHERE rowid IN (SELECT p.rowid
      FROM mobile_push_devices d JOIN mobile_push_pending p ON p.device_id=d.id
      WHERE d.endpoint GLOB 'windows:*' AND p.requested_at<unixepoch()-? LIMIT 100)`).bind(WINDOWS_PUSH_TTL),
  ]);
}
