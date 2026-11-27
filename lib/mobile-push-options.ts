import { ADMIN_AUDIT_CATEGORIES } from "./admin-audit-categories";
import { adminHasCapability, type AdminAccessLevel, type AdminCapability } from "./admin-permissions";

const sections = {
  messages: "Mensajes",
  listings: "Mis anuncios",
  community: "Comunidad y contenido privado",
  agencies: "Agencias y permisos",
  account: "Mi cuenta y soporte",
  registrations: "Cuentas y formularios",
  publication: "Publicación de anuncios",
  moderation: "Archivos, reseñas y reportes",
  team: "Soporte y comunidad",
  audit: "Historial administrativo",
} as const;

type Section = keyof typeof sections;
export type MobilePushNotice = { body: string; url: string };
type PushOption = {
  section: Section;
  label: string;
  notice: MobilePushNotice;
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
  listing_rejected: forAccount("listings", "Anuncios que requieren cambios", "Uno de tus anuncios requiere cambios antes de publicarse.", ownListings, true),
  listing_submitted: forAccount("listings", "Confirmación de envío a revisión", "Tu anuncio quedó en revisión.", ownListings),
  listing_status: forAccount("listings", "Pausas, reanudaciones y otros estados", "Cambió el estado de uno de tus anuncios.", ownListings, true),
  documents_received: forAccount("listings", "Confirmación de recepción de documentos privados", "Se recibió tu documento privado para revisión.", ownListings),
  verification: forAccount("listings", "Resultados de identidad y revisión médica", "Se actualizó el estado de una verificación de tu anuncio.", ownListings),
  media_submitted: forAccount("listings", "Confirmación de envío de fotos y videos", "Se recibió un archivo de tu anuncio para revisión.", ownListings),
  media_approved: forAccount("listings", "Aprobaciones de fotos y videos", "Se aprobó material de uno de tus anuncios.", ownListings),
  media_rejected: forAccount("listings", "Rechazos de fotos y videos", "Rechazaron un archivo de tu anuncio.", ownListings),
  review_received: forAccount("community", "Comentarios recibidos en mis anuncios", "Recibiste un comentario en uno de tus anuncios.", "/mi-cuenta/comentarios"),
  review_decision: forAccount("community", "Moderación de los comentarios que publiqué", "Cambió el estado de uno de tus comentarios.", "/mi-cuenta/comentarios"),
  exclusive_media: forAccount("community", "Revisión de mi galería privada", "Se revisó material de tu galería privada.", "/mi-cuenta/contenido"),
  exclusive_access: forAccount("community", "Acceso concedido a galerías privadas", "Te concedieron acceso a una galería privada.", "/mi-cuenta/contenido"),
  exclusive_access_removed: forAccount("community", "Retiro de acceso a galerías privadas", "Se retiró un acceso a una galería privada.", "/mi-cuenta/contenido"),
  city_arrival: forAccount("community", "Avisos de ciudad que solicité", "Un anuncio llegó a una ciudad para la que pediste un aviso.", "/directorio"),
  agency_invite: forAccount("agencies", "Invitaciones de agencias", "Una agencia invitó a vincular tu anuncio.", ownAgency),
  agency_claim: forAccount("agencies", "Propuestas de traspaso de anuncios", "Una agencia propuso transferir un anuncio a tu cuenta.", ownAgency),
  agency_change: forAccount("agencies", "Respuestas y cambios en vinculaciones", "Hay novedades en tus vinculaciones con agencias.", ownAgency),
  report_decision: forAccount("account", "Estado de mis reportes", "Cambió el estado de uno de tus reportes.", "/mi-cuenta/reportes"),
  account_security: forAccount("account", "Cambios de contraseña y métodos de acceso", "Cambió un método de acceso de tu cuenta.", "/mi-cuenta/datos-personales"),
  email_verified: forAccount("account", "Confirmación de correo verificado", "Confirmamos el correo de tu cuenta.", "/mi-cuenta/datos-personales"),
  testing_update: forAccount("account", "Respuestas y estados de mis reportes de prueba", "Hay novedades en uno de tus reportes de prueba.", "/mi-cuenta/pruebas", false, true),
  registration: forAdmin("registrations", "Nuevas cuentas y registros", "Se creó una cuenta de Chile3X.", `${adminNotifications}&notify_kind=account_registered#notificaciones`, ["audit.view"], true),
  account_changes: forAdmin("registrations", "Desactivaciones, bloqueos y reactivaciones", "Cambió el estado de una cuenta.", "/admin/cuentas", ["accounts.manage"], true),
  intake_created: forAdmin("registrations", "Fichas recibidas por formulario", "Se envió una ficha de perfil por el formulario.", "/admin/muestras/fichas-formulario", ["accounts.manage", "profiles.moderate"]),
  listing_created: forAdmin("publication", "Anuncios nuevos enviados a revisión", "Se envió un anuncio nuevo a revisión.", "/admin/anuncios-publicaciones?estado=pending", ["profiles.moderate"], true),
  listing_updated: forAdmin("publication", "Anuncios existentes enviados a revisión", "Se envió a revisión un anuncio existente.", "/admin/anuncios-publicaciones?estado=pending", ["profiles.moderate"], true),
  listing_paused: forAdmin("publication", "Pausas y anuncios ocultos", "Se pausó un anuncio.", "/admin/anuncios-publicaciones", ["profiles.moderate"], true),
  listing_resumed: forAdmin("publication", "Reanudaciones y solicitudes de reactivación", "Se actualizó la reactivación de un anuncio.", "/admin/anuncios-publicaciones", ["profiles.moderate"], true),
  listing_status_admin: forAdmin("publication", "Aprobaciones, rechazos y otros estados", "Cambió el estado de un anuncio.", "/admin/anuncios-publicaciones", ["profiles.moderate"], true),
  media_pending: forAdmin("moderation", "Fotos y videos nuevos pendientes de revisión", "Se recibió un archivo para revisión.", "/admin/medios?estado=pending", ["media.moderate"], true),
  exclusive_pending: forAdmin("moderation", "Contenido exclusivo pendiente de revisión", "Se recibió material exclusivo para revisión.", "/admin/medios?tipo=exclusive&estado=pending", ["media.moderate"], true),
  identity_pending: forAdmin("moderation", "Documentos de identidad pendientes", "Se recibió un documento de identidad para revisión.", "/admin/anuncios-publicaciones", ["profiles.moderate", "private.view"], true),
  medical_pending: forAdmin("moderation", "Exámenes médicos pendientes", "Se recibió un examen médico para revisión.", "/admin/anuncios-publicaciones", ["profiles.moderate", "private.view"], true),
  verification_admin: forAdmin("moderation", "Resultados de identidad y revisión médica", "Cambió el estado de una verificación.", "/admin/anuncios-publicaciones", ["profiles.moderate", "private.view"]),
  review_pending: forAdmin("moderation", "Nuevas reseñas en anuncios", "Se registró una nueva reseña.", "/admin/resenas", ["reviews.moderate"]),
  report_pending: forAdmin("moderation", "Nuevos reportes sobre anuncios", "Llegó un reporte sobre un anuncio.", "/admin/reportes", ["reports.manage"]),
  agency_claim_pending: forAdmin("moderation", "Traspasos de agencia aceptados para comprobar", "El destinatario aceptó el traspaso de un anuncio. Falta la revisión de Administración.", "/admin/agencias", ["accounts.manage", "profiles.moderate"]),
  bug_pending: forAdmin("team", "Nuevos reportes de testing", "Un tester envió un nuevo reporte de prueba.", "/admin/testing", ["bugs.manage"]),
  bug_reply: forAdmin("team", "Respuestas de testers a reportes", "Un tester respondió a un reporte de prueba.", "/admin/testing", ["bugs.manage"]),
  forum_reply: forAdmin("team", "Respuestas en temas del foro que sigo", "Hay una respuesta en un tema del foro que sigues.", "/foro/notificaciones", ["forum.manage"]),
  forum_report: forAdmin("team", "Reportes y archivos pendientes del foro privado", "Se reportó un mensaje del foro privado para moderación.", "/foro/moderacion", ["forum.manage"]),
  telegram_case: forAdmin("team", "Casos nuevos de moderación de Telegram", "Hay un caso pendiente en la comunidad.", "/admin/telegram#moderacion", ["telegram.moderate"]),
  ...Object.fromEntries(Object.entries(ADMIN_AUDIT_CATEGORIES).map(([category, label]) => [
    `audit_${category}`,
    forAdmin("audit", label, `Se registró un evento en «${label}».`, `${activity}?area=${category}#eventos-administrativos`, ["audit.view"]),
  ])),
};

// These two names are still present in the queues of devices that haven't
// saved individual choices since the update.
const legacyNotices: Record<string, MobilePushNotice> = {
  moderation: { body: "Hay novedades para revisar.", url: `${adminNotifications}#notificaciones` },
  audit: { body: "Abre el historial para consultar la acción registrada.", url: `${activity}#eventos-administrativos` },
  test: { body: "Tu dispositivo recibe las notificaciones de Chile3X.", url: "/mi-cuenta/avisos-moviles" },
};

export const MOBILE_PUSH_MESSAGES: Readonly<Record<string, MobilePushNotice>> = {
  ...Object.fromEntries(Object.entries(options).map(([kind, option]) => [kind, option.notice])),
  ...legacyNotices,
};

function availableOptions(viewer: MobilePushViewer) {
  return Object.entries(options).filter(([, option]) => viewerCanOpen(option, viewer));
}

function viewerCanOpen(option: PushOption, viewer: MobilePushViewer) {
  if (viewer.role !== "admin") return option.audience === "account" && (!option.testerOnly || viewer.role === "tester");
  const admin = viewer.accessLevel ? { accessLevel: viewer.accessLevel } : null;
  return option.audience === "admin" && option.capabilities?.every(capability => adminHasCapability(admin, capability));
}

export function mobilePushAudience(kind: string) {
  if (kind === "moderation" || kind === "audit") return "admin";
  return Object.hasOwn(options, kind) ? options[kind].audience : null;
}

export function canOpenMobilePush(kind: string, viewer: MobilePushViewer) {
  if (kind === "test") return availableOptions(viewer).length > 0;
  if (kind === "moderation" || kind === "audit") {
    return viewer.role === "admin" && adminHasCapability(viewer.accessLevel ? { accessLevel: viewer.accessLevel } : null, "audit.view");
  }
  return Object.hasOwn(options, kind) && Boolean(viewerCanOpen(options[kind], viewer));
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
