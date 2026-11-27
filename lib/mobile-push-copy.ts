import { ADMIN_AUDIT_ACTIONS } from "./admin-audit-actions";
import { MOBILE_PUSH_MESSAGES, type MobilePushNotice } from "./mobile-push-options";

// Only internal identifiers and event codes are persisted. Display handles are
// read at delivery, and never derived from a name, email or free-text field.
export type MobilePushContext = {
  action?: string;
  state?: string;
  previous?: string;
  source?: string;
  profile?: string;
  account?: string;
  conversation?: string;
  actor?: string;
  media?: string;
  document?: string;
  city?: string;
  hidden?: number;
};
export type MobilePushDetail = {
  context: MobilePushContext;
  quantity: number;
  profileHandle?: string | null;
  profileSlug?: string | null;
  accountHandle?: string | null;
  canManageAccounts?: boolean;
};

const safeId = (value: string | undefined) => value && /^[a-z0-9][a-z0-9_-]{0,119}$/i.test(value) ? value : null;
const handle = (value: string | null | undefined) => value && /^[a-z0-9][a-z0-9-]{0,63}$/i.test(value) ? `@${value}` : null;

function lookup<T>(values: Readonly<Record<string, T>>, key: string | undefined): T | undefined {
  return key && Object.hasOwn(values, key) ? values[key] : undefined;
}

const listingKinds = new Set(["approved", "listing_rejected", "listing_submitted", "listing_status",
  "listing_created", "listing_updated", "listing_paused", "listing_resumed", "listing_status_admin"]);
const listingStates: Record<string, { label: string; describe: (listing: string) => string }> = {
  approved: { label: "Aprobado", describe: listing => `Se aprobó ${listing}.` },
  draft: { label: "Borrador", describe: listing => `${listing} volvió a borrador.` },
  pending: { label: "En revisión", describe: listing => `Se envió ${listing} a revisión.` },
  rejected: { label: "Requiere cambios", describe: listing => `${listing} requiere cambios antes de publicarse.` },
  paused: { label: "Pausado", describe: listing => `Se pausó ${listing}.` },
  expired: { label: "Vencido", describe: listing => `Venció el período de publicación de ${listing}.` },
  hidden: { label: "Oculto", describe: listing => `Se ocultó ${listing} del directorio.` },
  shown: { label: "Visible", describe: listing => `Se quitó la pausa de visibilidad de ${listing}.` },
  trashed: { label: "En papelera", describe: listing => `Se envió ${listing} a la papelera.` },
  restored: { label: "Restaurado", describe: listing => `Se restauró ${listing} de la papelera.` },
};

function listingNotice(kind: string, detail: MobilePushDetail, fallback: MobilePushNotice) {
  const { context, profileHandle } = detail;
  const username = handle(profileHandle);
  const listing = username ? `el anuncio ${username}` : "el anuncio";
  const status = lookup(listingStates, context.state);
  if (!status) return fallback;
  const previous = lookup(listingStates, context.previous)?.label;
  const admin = ["listing_created", "listing_updated", "listing_paused", "listing_resumed", "listing_status_admin"].includes(kind);
  let body = status.describe(listing);
  if (context.previous === "paused" && context.state === "pending") {
    body = `Se solicitó reanudar ${listing}. Quedó en revisión.`;
  } else if (context.previous === "paused" && context.state === "approved") {
    body = context.hidden ? `Se aprobó la reactivación de ${listing}. Sigue oculto.` : `Se reanudó ${listing}.`;
  } else if (context.state === "approved" && context.hidden) {
    body += " Sigue oculto.";
  } else if (context.state === "hidden" && context.previous !== "approved") {
    body = `Se activó la opción de ocultar ${listing}.`;
  } else if (context.state === "restored" && context.source === "draft") {
    body = `Se restauró ${listing} de la papelera y quedó como borrador.`;
  } else if (admin && previous && ["approved", "draft", "rejected", "expired"].includes(context.state ?? "")) {
    const subject = username ?? "El anuncio";
    body = `${subject} pasó de «${previous}» a «${status.label}».`;
  }
  const profileId = safeId(context.profile);
  const url = context.state === "trashed"
    ? (admin ? "/admin/anuncios-publicaciones/papelera" : fallback.url)
    : profileId ? `${admin ? "/admin/anuncios-publicaciones" : "/mi-cuenta"}/${profileId}/editar` : fallback.url;
  return { body: body.replace(/^el anuncio/, "El anuncio"), url };
}

const accountStateCopy: Record<string, (user: string) => string> = {
  self_disabled: user => `${user} desactivó su cuenta.`,
  self_reactivated: user => `${user} reactivó su cuenta.`,
  blocked: user => `Administración bloqueó la cuenta de ${user}.`,
  unblocked: user => `Administración retiró el bloqueo de ${user}.`,
  unblocked_self_disabled: user => `Administración retiró el bloqueo de ${user}. La cuenta sigue desactivada por su titular.`,
};

function accountNotice(kind: string, detail: MobilePushDetail, fallback: MobilePushNotice) {
  const { context, accountHandle, canManageAccounts } = detail;
  const username = handle(accountHandle);
  const accountId = safeId(context.account);
  const url = canManageAccounts && accountId ? `/admin/cuentas/${accountId}`
    : context.source === "admin" ? "/admin/actividad?area=accounts&action=account.create#eventos-administrativos" : fallback.url;
  if (kind === "registration") {
    const body = context.source === "admin"
      ? `Administración creó la cuenta${username ? ` ${username}` : ""}.`
      : (username ? `${username} creó su cuenta en Chile3X.` : fallback.body);
    return { body, url };
  }
  return { body: lookup(accountStateCopy, context.state)?.(username ?? "La persona titular") ?? fallback.body, url };
}

const mediaKinds = new Set(["media_pending", "exclusive_pending", "media_submitted", "media_approved", "media_rejected", "exclusive_media"]);
const documents = { identity: "el documento de identidad", medical: "el examen médico" };

function mediaNotice(kind: string, detail: MobilePushDetail, fallback: MobilePushNotice) {
  const { context, quantity } = detail;
  const exclusive = kind === "exclusive_pending" || kind === "exclusive_media";
  const count = Math.max(1, quantity);
  const plural = count > 1;
  const media = lookup({
    cover: plural ? `${count} versiones de la foto de perfil` : "la foto de perfil",
    image: plural ? `${count} fotos` : "una foto",
    video: plural ? `${count} videos` : "un video",
  }, context.media);
  if (!media) return fallback;
  const listing = !exclusive ? handle(detail.profileHandle) : null;
  const scope = exclusive ? " de contenido exclusivo" : listing ? ` del anuncio ${listing}` : " del anuncio";
  const pending = kind === "media_pending" || kind === "exclusive_pending";
  const state = pending ? "pending" : context.state;
  const verb = lookup({
    pending: plural ? "Se recibieron" : "Se recibió",
    approved: plural ? "Se aprobaron" : "Se aprobó",
    rejected: plural ? "Se rechazaron" : "Se rechazó",
  }, state);
  if (!verb) return fallback;
  const profileId = safeId(context.profile);
  const accountId = safeId(context.account);
  const scoped = profileId ? `&perfil=${profileId}` : accountId ? `&cuenta=${accountId}` : "";
  const url = pending
    ? `/admin/medios?estado=pending${exclusive ? "&tipo=exclusive" : ""}${scoped}&archivo=${context.media === "video" ? "video" : "image"}`
    : !exclusive && profileId ? `/mi-cuenta/${profileId}/editar#fotos-y-videos` : fallback.url;
  return { body: `${verb} ${media}${scope}${state === "pending" ? " para revisión" : ""}.`, url };
}

function documentNotice(kind: string, detail: MobilePushDetail, fallback: MobilePushNotice) {
  const { context } = detail;
  const name = lookup(documents, context.document);
  if (!name) return fallback;
  const admin = ["identity_pending", "medical_pending", "verification_admin"].includes(kind);
  const profileId = safeId(context.profile);
  const url = profileId ? `${admin ? "/admin/anuncios-publicaciones" : "/mi-cuenta"}/${profileId}/editar#documentos-privados` : fallback.url;
  const body = lookup({
    receive: `Se recibió ${name} para revisión.`,
    replace: `Se reemplazó ${name} y quedó en revisión.`,
    reviewed: context.document === "medical"
      ? (admin ? "Se completó la revisión de un examen médico." : "Terminó la revisión de tu examen médico.")
      : (admin ? "Se completó una verificación de identidad." : "Se verificó la identidad de tu anuncio."),
    unreviewed: "La verificación de identidad volvió a quedar sin revisar.",
    not_requested: "La revisión médica quedó sin solicitud.",
  }, context.state);
  return { body: body ?? fallback.body, url };
}

const eventCopy: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  review_decision: {
    approved: "Publicaron tu comentario.",
    rejected: "Rechazaron tu comentario.",
    removed: "Retiraron tu comentario publicado.",
  },
  agency_change: {
    accepted: "Aceptaron una invitación de tu agencia.",
    declined: "Rechazaron una propuesta de vinculación con una agencia.",
    completed: "Se completó el traspaso de un anuncio de agencia a la cuenta verificada.",
    revoked: "Se retiró una vinculación de agencia o su permiso de gestión.",
  },
  report_decision: {
    pending: "Reabrieron tu reporte. Está pendiente de revisión.",
    reviewed: "Revisaron tu reporte.",
    resolved: "Resolvieron tu reporte.",
    dismissed: "Archivaron tu reporte sin aplicar una medida.",
  },
  testing_update: {
    reply: "Administración respondió a tu reporte de prueba.",
    new: "Tu reporte de prueba volvió a la cola de ingreso.",
    reviewing: "Empezaron a revisar tu reporte de prueba.",
    waiting_tester: "Tu reporte de prueba espera tu respuesta.",
    in_progress: "Están trabajando en tu reporte de prueba.",
    resolved: "Marcaron tu reporte de prueba como resuelto.",
    closed: "Cerraron tu reporte de prueba.",
  },
};

function activityNotice(kind: string, detail: MobilePushDetail, fallback: MobilePushNotice) {
  const { context } = detail;
  const action = lookup(ADMIN_AUDIT_ACTIONS, context.action);
  if (!action || !context.action) return fallback;
  const actor = handle(context.actor);
  const failure = context.state === "failure";
  const repetitions = detail.quantity > 1 ? ` (${detail.quantity} registros)` : "";
  const body = failure
    ? `${actor ? `${actor} · ` : ""}Falló la acción «${action}»${repetitions}.`
    : `${actor ? `${actor} ${action[0].toLowerCase() + action.slice(1)}` : action}${repetitions}.`;
  return { body, url: `/admin/actividad?area=${kind.slice(6)}&action=${encodeURIComponent(context.action)}${failure ? "&result=failure" : ""}#eventos-administrativos` };
}

export function mobilePushNotice(kind: string, detail?: MobilePushDetail): MobilePushNotice {
  const fallback = MOBILE_PUSH_MESSAGES[kind];
  if (!detail) return fallback;
  const { context, quantity } = detail;
  if (kind === "registration" || kind === "account_changes") return accountNotice(kind, detail, fallback);
  if (kind.startsWith("audit_")) return activityNotice(kind, detail, fallback);
  if (listingKinds.has(kind)) return listingNotice(kind, detail, fallback);
  if (mediaKinds.has(kind)) return mediaNotice(kind, detail, fallback);
  if (["documents_received", "verification", "identity_pending", "medical_pending", "verification_admin"].includes(kind)) {
    return documentNotice(kind, detail, fallback);
  }
  if (kind === "message") {
    const conversation = safeId(context.conversation);
    const body = context.source === "visitor"
      ? (quantity > 1 ? `Recibiste ${quantity} mensajes en el chat de tu anuncio.` : "Recibiste una consulta en el chat de tu anuncio.")
      : (quantity > 1 ? `Recibiste ${quantity} respuestas en el chat de un anuncio.` : "Recibiste una respuesta en el chat de un anuncio.");
    return { body, url: conversation ? `/mi-cuenta/mensajes?conversacion=${conversation}` : fallback.url };
  }
  if (kind === "review_received" || kind === "review_pending") {
    const listing = handle(detail.profileHandle);
    const action = kind === "review_pending" ? "Se recibió un comentario para moderar"
      : context.state === "approved" ? "Publicaron un comentario" : "Recibiste un comentario pendiente de moderación";
    return { body: `${action}${listing ? ` en ${listing}` : ""}.`, url: fallback.url };
  }
  if (kind === "city_arrival") {
    const name = handle(detail.profileHandle);
    const slug = detail.profileSlug && safeId(detail.profileSlug);
    const city = context.city && /^[\p{L}0-9 .'-]{1,80}$/u.test(context.city) ? context.city : null;
    return {
      body: city ? `${name ?? "El anuncio que sigues"} volvió a estar disponible en ${city}.` : fallback.body,
      url: name ? `/perfil/${name}` : slug ? `/perfil/${slug}` : fallback.url,
    };
  }
  if (kind === "account_security") {
    const provider = lookup({ google: "Google", apple: "Apple", x: "X" }, context.source);
    const body = lookup({
      password_created: "Se creó una contraseña para tu cuenta.",
      password_changed: "Cambió la contraseña de tu cuenta.",
      linked: provider ? `Se vinculó ${provider} a tu cuenta.` : undefined,
      unlinked: provider ? `Se desvinculó ${provider} de tu cuenta.` : undefined,
    }, context.action);
    return { body: body ?? fallback.body, url: `${fallback.url}#accesos` };
  }
  if (kind === "forum_report" && context.action === "attachment") {
    const file = lookup({ image: "una imagen", video: "un video" }, context.media) ?? "un archivo";
    return { ...fallback, body: `Se subió ${file} al foro privado para moderación.` };
  }
  if (kind === "telegram_case") {
    const action = lookup({ observed: "un caso que requiere revisión", warn: "una advertencia", delete: "una eliminación de mensaje",
      restrict: "una restricción", ban: "un veto", unban: "un levantamiento de veto" }, context.action);
    return { ...fallback, body: action ? `Telegram registró ${action} para moderación.` : fallback.body };
  }
  return { ...fallback, body: lookup(eventCopy[kind] ?? {}, context.action ?? context.state) ?? fallback.body };
}
