import { ADMIN_AUDIT_ACTIONS } from "./admin-audit-actions";
import { ADMIN_AUDIT_CATEGORIES } from "./admin-audit-categories";
import type { MobilePushContext } from "./mobile-push-copy";
import { mobilePushAudience } from "./mobile-push-options";

export const ADMIN_PUSH_SETTINGS = "/admin/avisos-moviles";
export const ACCOUNT_PUSH_SETTINGS = "/mi-cuenta/avisos-moviles";

export function mobilePushReference(value: unknown) {
  return typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,119}$/i.test(value) ? value : null;
}

function auditAction(value: unknown) {
  return typeof value === "string" && Object.hasOwn(ADMIN_AUDIT_ACTIONS, value) ? value : null;
}

export function mobilePushOpenPath(kind: string, context?: MobilePushContext) {
  const admin = kind === "test" ? context?.source === "admin" : mobilePushAudience(kind) === "admin";
  const reference = kind.startsWith("audit_") ? context?.audit : context?.reference ?? context?.conversation ?? context?.profile ?? context?.account;
  const action = kind.startsWith("audit_") && !reference ? auditAction(context?.action) : null;
  const id = mobilePushReference(reference);
  let file: MobilePushLink["file"] = null;
  if (kind === "media_pending" || kind === "exclusive_pending") {
    if (context?.media === "video") file = "video";
    if (context?.media === "image" || context?.media === "cover") file = "image";
  }
  if (kind === "forum_report" && context?.action === "attachment") file = "adjunto";
  return mobilePushLinkPath({ kind, id, action, file }, admin ? "admin" : "account");
}

export function readMobilePushLink(params: URLSearchParams, audience: "admin" | "account"): MobilePushLink {
  const candidate = params.get("tipo");
  const kind = candidate === "test" || (candidate && mobilePushAudience(candidate) === audience) ? candidate : "test";
  const file = params.get("archivo");
  return {
    kind,
    id: kind === "test" ? null : mobilePushReference(params.get("id")),
    action: kind.startsWith("audit_") ? auditAction(params.get("accion")) : null,
    file: file === "image" || file === "video" || file === "adjunto" ? file : null,
  };
}

export type MobilePushLink = {
  kind: string;
  id: string | null;
  action: string | null;
  file: "image" | "video" | "adjunto" | null;
};

export function mobilePushLinkPath(link: MobilePushLink, audience: "admin" | "account") {
  // The authenticated handler derives the destination from the kind and current record.
  const path = audience === "admin" ? ADMIN_PUSH_SETTINGS : ACCOUNT_PUSH_SETTINGS;
  const params = new URLSearchParams({ tipo: link.kind });
  if (link.id) params.set("id", link.id);
  if (link.action) params.set("accion", link.action);
  if (link.file) params.set("archivo", link.file);
  return `${path}/abrir?${params}`;
}

// Installed service workers already accept these two panel paths and preserve
// the query. They can open new notices before updating their allowlist.
export function legacyMobilePushPath(destination: string) {
  const panel = destination.startsWith("/admin/") ? "/admin/actividad" : "/mi-cuenta";
  return `${panel}?${new URLSearchParams({ aviso_movil: destination.split("?")[1] })}`;
}

export function resolveLegacyMobilePush(url: URL) {
  const audience = url.pathname === "/admin/actividad" ? "admin" : url.pathname === "/mi-cuenta" ? "account" : null;
  const notice = url.searchParams.get("aviso_movil");
  if (!audience || !notice || notice.length > 512) return null;
  return mobilePushLinkPath(readMobilePushLink(new URLSearchParams(notice), audience), audience);
}

export function mobilePushLandingPath(path: string) {
  if (!path.includes("#")) return path;
  const url = new URL(path, "https://chile3x.invalid");
  url.searchParams.set("desde_aviso", "1");
  return url.pathname + url.search + url.hash;
}

export function mobilePushRedirect(request: Request, path: string) {
  return new Response(null, { status: 303, headers: {
    location: new URL(path, request.url).href,
    "cache-control": "private, no-store",
    "x-robots-tag": "noindex, nofollow",
    "referrer-policy": "no-referrer",
  } });
}

export function preserveAuditNoticeAfterSignIn(request: Request, response: Response) {
  const url = new URL(request.url);
  const location = response.headers.get("location");
  if (request.method !== "GET" || url.pathname !== "/admin/actividad" || !location || response.status !== 307) return response;
  const signIn = new URL(location, url);
  if (signIn.origin !== url.origin || signIn.pathname !== "/api/auth/github/start") return response;
  const filters = new URLSearchParams();
  const event = mobilePushReference(url.searchParams.get("evento"));
  const area = url.searchParams.get("area");
  const action = auditAction(url.searchParams.get("action"));
  if (event) filters.set("evento", event);
  if (area && Object.hasOwn(ADMIN_AUDIT_CATEGORIES, area)) filters.set("area", area);
  if (action) filters.set("action", action);
  if (!filters.size) return response;
  if (url.searchParams.get("result") === "failure") filters.set("result", "failure");
  // Use the incoming URL because the renderer can issue the sign-in redirect
  // before it makes page search parameters available.
  signIn.searchParams.set("return_to", `/admin/actividad?${filters}#eventos-administrativos`);
  const headers = new Headers(response.headers);
  headers.set("location", signIn.href);
  headers.set("referrer-policy", "no-referrer");
  return new Response(null, { status: 303, headers });
}
