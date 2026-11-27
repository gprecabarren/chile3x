import { ADMIN_AUDIT_CATEGORIES } from "./admin-audit-categories";
import { adminHasCapability, type AdminAccessLevel, type AdminCapability } from "./admin-permissions";

const sections = {
  messages: "Mensajes",
  listings: "Mis anuncios",
  community: "Comunidad y contenido privado",
  agencies: "Agencias y permisos",
  account: "Mi cuenta y soporte",
  registrations: "Altas y formularios",
  moderation: "Colas de moderación",
  team: "Soporte y comunidad",
  audit: "Historial administrativo",
} as const;

type Section = keyof typeof sections;
type Notice = { body: string; url: string };
type PushOption = {
  section: Section;
  label: string;
  notice: Notice;
  defaultEnabled?: boolean;
  audience: "account" | "admin";
  testerOnly?: boolean;
  capabilities?: readonly AdminCapability[];
};
type MobilePushViewer = { role: string; accessLevel?: AdminAccessLevel | null };
type StoredPreferences = { enabled_kinds: string | null; audit_enabled: number };
export type MobilePushSection = { id: Section; title: string; options: { kind: string; label: string }[] };

const ownListings = "/mi-cuenta#mis-anuncios";
const ownAgency = "/mi-cuenta#agencias";
const activity = "/admin/actividad";
const adminNotifications = `${activity}?notify_state=unread`;

function forAccount(section: Section, label: string, body: string, url: string, defaultEnabled = false, testerOnly = false): PushOption {
  return { audience: "account", section, label, notice: { body, url }, defaultEnabled, testerOnly };
}

function forAdmin(section: Section, label: string, body: string, url: string, capabilities: readonly AdminCapability[], defaultEnabled = false): PushOption {
  return { audience: "admin", section, label, notice: { body, url }, capabilities, defaultEnabled };
}

const options: Record<string, PushOption> = {
  message: forAccount("messages", "Mensajes internos nuevos", "Tienes un mensaje nuevo.", "/mi-cuenta/mensajes", true),
  approved: forAccount("listings", "Aprobaciones de anuncios", "Se aprobó uno de tus anuncios.", ownListings, true),
  listing_rejected: forAccount("listings", "Rechazos de anuncios", "Se actualizó la revisión de uno de tus anuncios.", ownListings),
  listing_status: forAccount("listings", "Pausas y vencimientos", "Cambió la disponibilidad de uno de tus anuncios.", ownListings),
  verification: forAccount("listings", "Verificaciones de identidad y revisión médica", "Se actualizó una verificación de tu anuncio.", ownListings),
  media_approved: forAccount("listings", "Aprobaciones de fotos y videos", "Se aprobó material de uno de tus anuncios.", ownListings),
  media_rejected: forAccount("listings", "Rechazos de fotos y videos", "Se actualizó la revisión de material de tu anuncio.", ownListings),
  review_received: forAccount("community", "Comentarios recibidos en mis anuncios", "Recibiste un comentario en uno de tus anuncios.", "/mi-cuenta/comentarios"),
  review_decision: forAccount("community", "Moderación de los comentarios que publiqué", "Cambió el estado de uno de tus comentarios.", "/mi-cuenta/comentarios"),
  exclusive_media: forAccount("community", "Revisión de mi galería privada", "Se revisó material de tu galería privada.", "/mi-cuenta/contenido"),
  exclusive_access: forAccount("community", "Acceso concedido a galerías privadas", "Tienes un nuevo acceso a contenido privado.", "/mi-cuenta/contenido"),
  city_arrival: forAccount("community", "Avisos de ciudad que solicité", "Un anuncio llegó a una ciudad para la que pediste un aviso.", "/directorio"),
  agency_invite: forAccount("agencies", "Invitaciones de agencias", "Recibiste una invitación de agencia.", ownAgency),
  agency_claim: forAccount("agencies", "Propuestas de traspaso de anuncios", "Recibiste una propuesta de vinculación.", ownAgency),
  agency_change: forAccount("agencies", "Respuestas y cambios en vinculaciones", "Hay novedades en tus vinculaciones con agencias.", ownAgency),
  report_decision: forAccount("account", "Estado de mis reportes", "Cambió el estado de uno de tus reportes.", "/mi-cuenta/reportes"),
  account_security: forAccount("account", "Cambios de contraseña y métodos de acceso", "Cambió un método de acceso de tu cuenta.", "/mi-cuenta/datos-personales"),
  testing_update: forAccount("account", "Respuestas y estados de mis reportes de prueba", "Hay novedades en uno de tus reportes de prueba.", "/mi-cuenta/pruebas", false, true),
  registration: forAdmin("registrations", "Nuevos registros de cuentas", "Hay un nuevo registro.", `${adminNotifications}&notify_kind=account_registered#notificaciones`, ["audit.view"], true),
  intake_created: forAdmin("registrations", "Fichas recibidas por formulario", "Llegó una ficha para revisar.", "/admin/muestras/fichas-formulario", ["accounts.manage", "profiles.moderate"]),
  listing_created: forAdmin("moderation", "Envíos de anuncios nuevos", "Hay un anuncio nuevo para revisar.", `${adminNotifications}&notify_kind=profile_created#notificaciones`, ["profiles.moderate"], true),
  listing_updated: forAdmin("moderation", "Cambios de anuncios enviados a revisión", "Hay cambios de un anuncio para revisar.", `${adminNotifications}&notify_kind=profile_updated#notificaciones`, ["profiles.moderate"], true),
  media_pending: forAdmin("moderation", "Fotos, videos y contenido exclusivo pendientes", "Hay material pendiente de revisión.", `${adminNotifications}&notify_kind=media_uploaded#notificaciones`, ["media.moderate"], true),
  review_pending: forAdmin("moderation", "Nuevas reseñas en anuncios", "Se registró una nueva reseña.", "/admin/resenas", ["reviews.moderate"]),
  report_pending: forAdmin("moderation", "Nuevos reportes sobre anuncios", "Llegó un reporte sobre un anuncio.", "/admin/reportes", ["reports.manage"]),
  agency_claim_pending: forAdmin("moderation", "Vinculaciones de agencia por comprobar", "Hay una vinculación de agencia para comprobar.", "/admin/agencias", ["accounts.manage", "profiles.moderate"]),
  bug_pending: forAdmin("team", "Nuevos reportes de testing", "Llegó un reporte de prueba.", "/admin/testing", ["bugs.manage"]),
  bug_reply: forAdmin("team", "Respuestas de testers a reportes", "Un tester respondió a un reporte de prueba.", "/admin/testing", ["bugs.manage"]),
  forum_reply: forAdmin("team", "Respuestas en temas del foro que sigo", "Hay una respuesta en un tema del foro que sigues.", "/foro/notificaciones", ["forum.manage"]),
  forum_report: forAdmin("team", "Reportes y archivos pendientes del foro privado", "Hay actividad del foro pendiente de moderación.", "/foro/moderacion", ["forum.manage"]),
  telegram_case: forAdmin("team", "Casos nuevos de moderación de Telegram", "Hay un caso pendiente en la comunidad.", "/admin/telegram#moderacion", ["telegram.moderate"]),
  ...Object.fromEntries(Object.entries(ADMIN_AUDIT_CATEGORIES).map(([category, label]) => [
    `audit_${category}`,
    forAdmin("audit", label, "Hay movimientos en el historial administrativo.", `${activity}?area=${category}#eventos-administrativos`, ["audit.view"]),
  ])),
};

// These two names are still present in the queues of devices that haven't
// saved individual choices since the update.
const legacyNotices: Record<string, Notice> = {
  moderation: { body: "Hay novedades para revisar.", url: `${adminNotifications}#notificaciones` },
  audit: { body: "Hay movimientos en el historial administrativo.", url: `${activity}#eventos-administrativos` },
  test: { body: "Tu dispositivo recibe las notificaciones de Chile3X.", url: "/" },
};

export const MOBILE_PUSH_MESSAGES: Readonly<Record<string, Notice>> = {
  ...Object.fromEntries(Object.entries(options).map(([kind, option]) => [kind, option.notice])),
  ...legacyNotices,
};

function availableOptions(viewer: MobilePushViewer) {
  return Object.entries(options).filter(([, option]) => {
    if (viewer.role !== "admin") return option.audience === "account" && (!option.testerOnly || viewer.role === "tester");
    const admin = viewer.accessLevel ? { accessLevel: viewer.accessLevel } : null;
    return option.audience === "admin" && option.capabilities?.every(capability => adminHasCapability(admin, capability));
  });
}

export function mobilePushSections(viewer: MobilePushViewer): MobilePushSection[] {
  const allowed = availableOptions(viewer);
  return (Object.keys(sections) as Section[]).flatMap(id => {
    const items = allowed.flatMap(([kind, option]) => option.section === id ? [{ kind, label: option.label }] : []);
    return items.length ? [{ id, title: sections[id], options: items }] : [];
  });
}

export function readMobilePushPreferences(value: unknown, viewer: MobilePushViewer): string[] | null {
  if (!Array.isArray(value) || value.length > Object.keys(options).length) return null;
  const chosen = new Set<unknown>(value);
  const allowed = availableOptions(viewer).filter(([kind]) => chosen.has(kind)).map(([kind]) => kind);
  return chosen.size === allowed.length && chosen.size === value.length ? allowed : null;
}

export function effectiveMobilePushPreferences(viewer: MobilePushViewer, stored?: StoredPreferences | null) {
  const available = availableOptions(viewer);
  if (stored?.enabled_kinds != null) {
    const enabled = new Set<unknown>(JSON.parse(stored.enabled_kinds));
    return available.filter(([kind]) => enabled.has(kind)).map(([kind]) => kind);
  }
  return available.filter(([, option]) => option.defaultEnabled || (option.section === "audit" && stored?.audit_enabled === 1))
    .map(([kind]) => kind);
}

export function canDeliverMobilePush(kind: string, viewer: MobilePushViewer, stored: StoredPreferences) {
  if (kind === "test") return availableOptions(viewer).length > 0;
  if (kind === "moderation" || kind === "audit") {
    const admin = viewer.role === "admin" && viewer.accessLevel ? { accessLevel: viewer.accessLevel } : null;
    return stored.enabled_kinds === null && adminHasCapability(admin, "audit.view")
      && (kind !== "audit" || stored.audit_enabled === 1);
  }
  return effectiveMobilePushPreferences(viewer, stored).includes(kind);
}

export function includesMobilePushAudit(preferences: string[]) {
  return preferences.some(kind => options[kind]?.section === "audit");
}
