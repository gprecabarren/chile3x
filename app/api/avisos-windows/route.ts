import { hasAdministrativeEmailConflict } from "@/lib/admin-email";
import { confirmWindowsPairing, pollWindowsPush, readWindowsPairing, WINDOWS_PAIR_CODE, WINDOWS_PUSH_REVISION, WINDOWS_PUSH_SETTINGS, windowsPushDevice } from "@/lib/admin-windows-push";
import { sha256 } from "@/lib/auth";
import { readBoundedJson, RequestBodyError } from "@/lib/bounded-json";
import { mobilePushBody } from "@/lib/mobile-push-copy";

const headers = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };
const reply = (body: object, status = 200) => Response.json(body, { headers, status });
const disconnected = () => reply({ error: "La vinculación ya no está activa. Vuelve a vincular este equipo." }, 401);

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (w_[A-Za-z0-9_-]{43})$/i)?.[1];
  if (!token) return reply({ error: "Abre la app de Windows y vincúlala desde el panel administrativo." }, 401);
  let body: unknown;
  try { body = await readBoundedJson(request, 2048); }
  catch (error) {
    if (error instanceof RequestBodyError) return reply({ error: error.message }, error.status);
    throw error;
  }
  if (!body || typeof body !== "object" || !("action" in body)) return reply({ error: "Solicitud no válida." }, 400);
  const { env: { DB: db } } = await import("cloudflare:workers");
  const tokenHash = "windows:" + await sha256(token);
  if (body.action === "pair") {
    const code = "code" in body && typeof body.code === "string" ? body.code.trim() : "";
    if (!WINDOWS_PAIR_CODE.test(code)) return reply({ error: "Copia el código completo desde el panel." }, 400);
    const gate = await readWindowsPairing(db, await sha256(code), tokenHash, crypto.randomUUID());
    if (!gate || await hasAdministrativeEmailConflict(gate.user_id, gate.protected_email)
      || !(await confirmWindowsPairing(db, gate))) {
      return reply({ error: "El código venció, ya se usó o la sesión cambió. Genera otro desde el panel." }, 409);
    }
    return reply({ paired: true });
  }

  const device = await windowsPushDevice(db, tokenHash);
  if (!device) return disconnected();
  const canRead = async () => !await hasAdministrativeEmailConflict(device.user_id, device.protected_email);
  if (body.action === "disconnect") {
    await db.prepare("DELETE FROM mobile_push_devices WHERE id=? AND endpoint GLOB 'windows:*'").bind(device.id).run();
    return reply({ paired: false });
  }
  if (body.action === "test") {
    const sent = await db.prepare(`UPDATE mobile_push_devices SET last_test_at=unixepoch()
      WHERE id=? AND (last_test_at IS NULL OR last_test_at<=unixepoch()-60) RETURNING id`).bind(device.id).first();
    if (!sent) return reply({ error: "Espera un minuto antes de probar de nuevo." }, 429);
    if (!(await canRead())) return disconnected();
    return reply({ notification: { id: crypto.randomUUID().replaceAll("-", ""), title: "Chile3X",
      body: mobilePushBody("test"), path: WINDOWS_PUSH_SETTINGS } });
  }
  if (body.action !== "poll") return reply({ error: "Solicitud no válida." }, 400);
  const acknowledged = "acknowledged" in body ? body.acknowledged : [];
  if (!Array.isArray(acknowledged) || acknowledged.length > 20
    || !acknowledged.every(id => typeof id === "string" && WINDOWS_PUSH_REVISION.test(id))) {
    return reply({ error: "La lista de avisos confirmados no es válida." }, 400);
  }
  const notifications = await pollWindowsPush(db, device.id, acknowledged, canRead);
  return notifications ? reply({ notifications, intervalSeconds: 60 }) : disconnected();
}
