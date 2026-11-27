import { assertSameOrigin, getCurrentAdmin, getCurrentUser, sha256 } from "@/lib/auth";
import { readBoundedJson, RequestBodyError } from "@/lib/bounded-json";
import { mobilePushKeys } from "@/lib/mobile-push-keys";
import { readMobilePushSubscription } from "@/lib/mobile-push-policy";
import { effectiveMobilePushPreferences, includesMobilePushAudit, mobilePushSections, readMobilePushPreferences } from "@/lib/mobile-push-options";
import { browserSessionKey, browserSessionState, parseSessionToken } from "@/lib/session-policy";
import { sendMobilePush, type PushDevice } from "@/worker/mobile-push";

const headers = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };
const reply = (body: object, status = 200) => Response.json(body, { headers, status });

async function context(request: Request) {
  const cookie = request.headers.get("cookie");
  const session = browserSessionState(cookie);
  const token = parseSessionToken(session.entries.find(entry => entry.value)?.value);
  const browserKey = browserSessionKey(cookie);
  if (session.conflict || !session.mode || !token || !browserKey) return null;
  const admin = session.mode === "admin" ? await getCurrentAdmin() : null;
  const user = session.mode === "admin" ? admin : await getCurrentUser();
  if (!user) return null;
  const permissions = { role: user.role, accessLevel: admin?.accessLevel };
  const sections = mobilePushSections(permissions);
  if (!sections.length) return null;
  const { env } = await import("cloudflare:workers");
  return { db: env.DB, secret: env.X_SETTINGS_ENCRYPTION_KEY, user, permissions, sections, sessionId: token.id, browserHash: await sha256(browserKey) };
}

type StoredPreferences = { audit_enabled: number; enabled_kinds: string | null };

export async function GET(request: Request) {
  const viewer = await context(request);
  if (!viewer) return reply({ error: "Vuelve a iniciar sesión para configurar los avisos." }, 403);
  const keys = await mobilePushKeys(viewer.secret);
  if (!keys) return reply({ error: "Las notificaciones móviles aún no están disponibles." }, 503);
  const device = await viewer.db.prepare("SELECT audit_enabled,enabled_kinds FROM mobile_push_devices WHERE browser_key_hash=? AND user_id=?")
    .bind(viewer.browserHash, viewer.user.id).first<StoredPreferences>();
  const preferences = effectiveMobilePushPreferences(viewer.permissions, device);
  return reply({ publicKey: keys.publicKey, enabled: Boolean(device), preferences,
    auditEnabled: includesMobilePushAudit(preferences), sections: viewer.sections });
}

export async function POST(request: Request) {
  try { assertSameOrigin(request); } catch { return reply({ error: "Solicitud no válida." }, 403); }
  const viewer = await context(request);
  if (!viewer) return reply({ error: "Vuelve a iniciar sesión para configurar los avisos." }, 403);
  let body: unknown;
  try { body = await readBoundedJson(request, 4096); }
  catch (error) {
    if (error instanceof RequestBodyError) return reply({ error: error.message }, error.status);
    throw error;
  }
  if (!body || typeof body !== "object" || !("action" in body)) return reply({ error: "Solicitud no válida." }, 400);
  const { db, browserHash, user, sessionId } = viewer;
  if (body.action === "disable") {
    await db.prepare("DELETE FROM mobile_push_devices WHERE browser_key_hash=? AND user_id=?")
      .bind(browserHash, user.id).run();
    return reply({ enabled: false });
  }
  const submitted = "preferences" in body ? readMobilePushPreferences(body.preferences, viewer.permissions) : null;
  if ("preferences" in body && !submitted) return reply({ error: "Hay opciones de aviso que ya no están disponibles para tu cuenta." }, 400);
  if (body.action === "preferences") {
    if (!submitted) return reply({ error: "Elige qué avisos guardar." }, 400);
    const result = await db.prepare(`UPDATE mobile_push_devices SET enabled_kinds=?,audit_enabled=?,updated_at=unixepoch()
      WHERE browser_key_hash=? AND user_id=?
      AND EXISTS (SELECT 1 FROM auth_sessions WHERE id=? AND browser_key_hash=mobile_push_devices.browser_key_hash
        AND user_id=mobile_push_devices.user_id AND datetime(expires_at)>datetime('now'))`)
      .bind(JSON.stringify(submitted), Number(includesMobilePushAudit(submitted)), browserHash, user.id, sessionId).run();
    if (!result.meta.changes) return reply({ error: "Activa las notificaciones de este dispositivo para guardar tus preferencias." }, 409);
    return reply({ enabled: true, preferences: submitted });
  }
  if (body.action === "test") {
    const keys = await mobilePushKeys(viewer.secret);
    if (!keys) return reply({ error: "El servicio de avisos está temporalmente fuera de servicio." }, 503);
    const device = await db.prepare(`UPDATE mobile_push_devices SET last_test_at=unixepoch()
      WHERE browser_key_hash=? AND user_id=? AND (last_test_at IS NULL OR last_test_at<=unixepoch()-60)
        AND EXISTS (SELECT 1 FROM auth_sessions WHERE id=? AND browser_key_hash=mobile_push_devices.browser_key_hash
          AND user_id=mobile_push_devices.user_id AND datetime(expires_at)>datetime('now'))
      RETURNING id,endpoint,public_key,auth_secret`)
      .bind(browserHash, user.id, sessionId).first<PushDevice>();
    if (!device) {
      const registered = await db.prepare("SELECT 1 FROM mobile_push_devices WHERE browser_key_hash=? AND user_id=?")
        .bind(browserHash, user.id).first();
      return registered
        ? reply({ error: "Espera un minuto antes de enviar otra prueba." }, 429)
        : reply({ error: "Activa primero las notificaciones de este dispositivo.", reconnect: true }, 409);
    }
    const delivery = await sendMobilePush(db, keys, device, "test", { context: { source: user.role }, quantity: 1 });
    if (delivery === "accepted") return reply({ accepted: true });
    if (delivery === "expired") {
      return reply({ error: "La suscripción venció. Vuelve a activar las notificaciones en este dispositivo.", reconnect: true }, 409);
    }
    return reply({ error: "El proveedor no aceptó el aviso de prueba. Vuelve a probar en un minuto." }, 502);
  }
  if (body.action !== "enable" || !("subscription" in body)) return reply({ error: "Solicitud no válida." }, 400);
  if (!(await mobilePushKeys(viewer.secret))) return reply({ error: "Las notificaciones móviles aún no están disponibles." }, 503);
  const subscription = readMobilePushSubscription(body.subscription);
  if (!subscription) return reply({ error: "El navegador entregó una suscripción no compatible." }, 400);
  const audit = submitted ? includesMobilePushAudit(submitted) : user.role === "admin" && "audit" in body && body.audit === true;
  const saved = await db.prepare(`INSERT INTO mobile_push_devices(id,browser_key_hash,user_id,endpoint,public_key,auth_secret,audit_enabled,enabled_kinds)
    SELECT ?,browser_key_hash,user_id,?,?,?,?,? FROM auth_sessions
    WHERE id=? AND browser_key_hash=? AND user_id=? AND datetime(expires_at)>datetime('now')
    ON CONFLICT(browser_key_hash) DO UPDATE SET endpoint=excluded.endpoint,public_key=excluded.public_key,
      auth_secret=excluded.auth_secret,
      audit_enabled=CASE WHEN excluded.enabled_kinds IS NULL AND mobile_push_devices.enabled_kinds IS NOT NULL
        THEN mobile_push_devices.audit_enabled ELSE excluded.audit_enabled END,
      enabled_kinds=coalesce(excluded.enabled_kinds,mobile_push_devices.enabled_kinds),updated_at=unixepoch()
    WHERE mobile_push_devices.user_id=excluded.user_id RETURNING audit_enabled,enabled_kinds`)
    .bind(crypto.randomUUID(), subscription.endpoint, subscription.publicKey, subscription.authSecret,
      Number(audit), submitted ? JSON.stringify(submitted) : null, sessionId, browserHash, user.id)
    .first<StoredPreferences>().catch(() => null);
  if (!saved) {
    const existing = await db.prepare("SELECT 1 FROM mobile_push_devices WHERE endpoint=? AND browser_key_hash<>?")
      .bind(subscription.endpoint, browserHash).first();
    if (existing) return reply({ error: "Hay que renovar la suscripción de este dispositivo. Pulsa Activar notificaciones nuevamente.", reconnect: true }, 409);
    return reply({ error: "No se pudo registrar este dispositivo. Vuelve a iniciar sesión y reintenta." }, 409);
  }
  const preferences = effectiveMobilePushPreferences(viewer.permissions, saved);
  return reply({ enabled: true, preferences, auditEnabled: includesMobilePushAudit(preferences) });
}
