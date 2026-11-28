import { assertSameOrigin, createOpaqueToken, getCurrentAdmin, sha256 } from "@/lib/auth";
import { readBoundedJson, RequestBodyError } from "@/lib/bounded-json";
import { effectiveMobilePushPreferences, includesMobilePushAudit, mobilePushSections, readMobilePushPreferences } from "@/lib/mobile-push-options";
import { browserSessionState, parseSessionToken } from "@/lib/session-policy";

const headers = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };
const reply = (body: object, status = 200) => Response.json(body, { headers, status });

async function viewer() {
  const admin = await getCurrentAdmin();
  return admin && mobilePushSections(admin).length ? admin : null;
}

export async function GET() {
  const admin = await viewer();
  if (!admin) return reply({ error: "Inicia sesión como administrador para gestionar equipos." }, 403);
  const { env: { DB: db } } = await import("cloudflare:workers");
  const list = await db.prepare(`SELECT id,updated_at,audit_enabled,enabled_kinds FROM mobile_push_devices
    WHERE user_id=? AND endpoint GLOB 'windows:*' ORDER BY updated_at DESC,id`).bind(admin.id)
    .all<{ id: string; updated_at: number; audit_enabled: number; enabled_kinds: string | null }>();
  return reply({ sections: mobilePushSections(admin), devices: list.results.map(row => ({
    id: row.id, lastActivity: row.updated_at, preferences: effectiveMobilePushPreferences(admin, row),
  })) });
}

export async function POST(request: Request) {
  try { assertSameOrigin(request); } catch { return reply({ error: "Solicitud no válida." }, 403); }
  const admin = await viewer();
  const session = browserSessionState(request.headers.get("cookie"));
  const token = parseSessionToken(session.entries[0]?.value);
  if (!admin || session.mode !== "admin" || !token) return reply({ error: "Inicia sesión como administrador para gestionar equipos." }, 403);
  let body: unknown;
  try { body = await readBoundedJson(request, 4096); }
  catch (error) {
    if (error instanceof RequestBodyError) return reply({ error: error.message }, error.status);
    throw error;
  }
  if (!body || typeof body !== "object" || !("action" in body)) return reply({ error: "Solicitud no válida." }, 400);
  const { env: { DB: db } } = await import("cloudflare:workers");
  const sessionGuard = db.prepare("SELECT 1 FROM auth_sessions WHERE id=? AND user_id=? AND auth_method='github' AND datetime(expires_at)>datetime('now')")
    .bind(token.id, admin.id);
  if (body.action === "code") {
    const code = "W1-" + createOpaqueToken().slice(0, 22);
    const saved = await db.prepare(`INSERT INTO admin_windows_pairings(user_id,session_id,code_hash,expires_at)
      SELECT user_id,id,?,unixepoch()+300 FROM auth_sessions
      WHERE id=? AND user_id=? AND auth_method='github' AND datetime(expires_at)>datetime('now')
      ON CONFLICT(user_id) DO UPDATE SET session_id=excluded.session_id,code_hash=excluded.code_hash,
        expires_at=excluded.expires_at,consumed_by=NULL RETURNING expires_at`).bind(await sha256(code), token.id, admin.id)
      .first<{ expires_at: number }>();
    return saved ? reply({ code, expiresAt: saved.expires_at }) : reply({ error: "Vuelve a iniciar sesión para generar el código." }, 403);
  }
  if (!("id" in body) || typeof body.id !== "string" || !/^[a-f0-9-]{36}$/.test(body.id)) {
    return reply({ error: "Selecciona un equipo vinculado." }, 400);
  }
  if (!(await sessionGuard.first())) return reply({ error: "Vuelve a iniciar sesión para gestionar equipos." }, 403);
  const deviceId = body.id;
  if (body.action === "remove") {
    await db.prepare("DELETE FROM mobile_push_devices WHERE id=? AND user_id=? AND endpoint GLOB 'windows:*'")
      .bind(deviceId, admin.id).run();
    return reply({ removed: true });
  }
  if (body.action !== "preferences") return reply({ error: "Solicitud no válida." }, 400);
  const preferences = "preferences" in body ? readMobilePushPreferences(body.preferences, admin) : null;
  if (!preferences) return reply({ error: "Revisa qué avisos están disponibles para tu cuenta." }, 400);
  const saved = await db.prepare(`UPDATE mobile_push_devices SET enabled_kinds=?,audit_enabled=?
    WHERE id=? AND user_id=? AND endpoint GLOB 'windows:*' RETURNING id`)
    .bind(JSON.stringify(preferences), Number(includesMobilePushAudit(preferences)), deviceId, admin.id).first();
  return saved ? reply({ preferences }) : reply({ error: "Este equipo ya no está vinculado." }, 404);
}
