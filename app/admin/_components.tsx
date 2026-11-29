import { ActionButton } from "@/app/ActionButton";
import type { PanelSearchEntry } from "@/app/PanelSectionSearch";
import { visibleAdminSettingsSections } from "@/lib/admin-settings-navigation";
import Link from "@/app/NavigationLink";
import type { ReactNode } from "react";
import { and, count, eq, isNull, or } from "drizzle-orm";
import type { AdminUser } from "@/lib/auth";
import { getDb } from "@/db";
import { bugReports, exclusiveContentMedia, profileMedia, profileReports, profiles, telegramModerationCases } from "@/db/schema";
import { ADMIN_ACCESS_LABELS, adminHasCapability } from "@/lib/admin-permissions";
import { mobilePushSections } from "@/lib/mobile-push-options";
import { canViewEmailHistory } from "@/lib/email-history-policy";
import { AdminWorkspace } from "./AdminWorkspace";
import { AdminSidebarLink } from "./AdminSidebarLink";
import { adminDisplayLogin } from "@/lib/admin-presentation";
import { AdminPendingCount } from "./AdminPendingCount";
import {ContentNavigation} from "./contenido/ContentNavigation";
import {ADMIN_CONTENT_SECTIONS} from "@/lib/admin-content-navigation";
import { PRIVATE_SAMPLES_ENABLED } from "@/lib/private-sample-policy";

async function getPendingProfilesCount() {
  try {
    const [pending] = await (await getDb())
      .select({ total: count() })
      .from(profiles)
      .where(and(eq(profiles.status, "pending"), isNull(profiles.trashedAt)));

    return Number(pending?.total ?? 0);
  } catch (error) {
    // The notification is helpful, but a transient D1 issue must never make
    // every administrator page unavailable.
    console.error("Unable to load pending profile count", error);
    return 0;
  }
}

async function getPendingReportsCount() {
  try {
    const [pending] = await (await getDb()).select({ total: count() }).from(profileReports).where(eq(profileReports.status, "pending"));
    return Number(pending?.total ?? 0);
  } catch (error) {
    console.error("Unable to load pending report count", error);
    return 0;
  }
}

async function getNewBugReportsCount() {
  try {
    const [pending] = await (await getDb()).select({ total: count() }).from(bugReports).where(eq(bugReports.status, "new"));
    return Number(pending?.total ?? 0);
  } catch (error) {
    console.error("Unable to load tester bug report count", error);
    return 0;
  }
}

async function getPendingMediaCount() {
  try {
    const db = await getDb();
    const [[publicMedia], [exclusiveMedia]] = await Promise.all([
      db.select({ total: count() }).from(profileMedia).where(and(or(eq(profileMedia.visibility, "public"), eq(profileMedia.isProfilePhoto, true)), eq(profileMedia.moderationStatus, "pending"))),
      db.select({ total: count() }).from(exclusiveContentMedia).where(eq(exclusiveContentMedia.moderationStatus, "pending")),
    ]);
    return Number(publicMedia?.total ?? 0) + Number(exclusiveMedia?.total ?? 0);
  } catch (error) {
    console.error("Unable to load pending media count", error);
    return 0;
  }
}

async function getOpenTelegramCasesCount() {
  try {
    const [pending] = await (await getDb()).select({ total: count() }).from(telegramModerationCases).where(eq(telegramModerationCases.status, "open"));
    return Number(pending?.total ?? 0);
  } catch (error) {
    console.error("Unable to load Telegram moderation count", error);
    return 0;
  }
}

type AdminNavigationEntry = PanelSearchEntry & { visible?: boolean; badge?: ReactNode; hasPending?: boolean; beta?: string };

function adminNavigation({
  user,
  pendingCount,
  pendingMedia,
  pendingReports,
  pendingBugs,
  pendingTelegram,
}: {
  user: AdminUser;
  pendingCount: number;
  pendingMedia: number;
  pendingReports: number;
  pendingBugs: number;
  pendingTelegram: number;
}) {
  const canManageListings = adminHasCapability(user, "profiles.moderate");
  const canManageAccounts = adminHasCapability(user, "accounts.manage");
  const canManageSettings = adminHasCapability(user, "settings.manage");
  const entries: AdminNavigationEntry[] = [
    { href: "/admin/anuncios-publicaciones", label: "Anuncios", keywords: ["publicaciones", "perfiles", "aprobar publicación", "estado de revisión", "despublicar anuncio pausado", "papelera de anuncios", "reportes de actividad"], visible: canManageListings,
      hasPending: pendingCount > 0, badge: <AdminPendingCount key={pendingCount} kind="pendingProfiles" initial={pendingCount} /> },
    { href: "/admin/agencias", label: "Agencias y vinculaciones", keywords: ["traspasos", "invitaciones", "custodia", "asociar escort", "cambiar titular", "transferir perfil a cuenta", "revocar permiso de gestión"], visible: canManageAccounts && canManageListings },
    { href: "/admin/muestras", label: "Muestras privadas", keywords: ["previsualizaciones", "crear muestra", "link privado", "copiar enlace", "convertir a anuncio", "papelera de muestras"], visible: PRIVATE_SAMPLES_ENABLED && canManageAccounts && canManageListings },
    { href: "/admin/medios", label: "Medios", keywords: ["fotos", "imágenes", "videos", "aprobar archivos", "archivos en revisión", "documentos de identidad", "carnet", "exámenes médicos", "contenido exclusivo"], visible: adminHasCapability(user, "media.moderate"),
      hasPending: pendingMedia > 0, badge: <AdminPendingCount key={pendingMedia} kind="pendingMedia" initial={pendingMedia} /> },
    { href: "/admin/resenas", label: "Reseñas", keywords: ["comentarios", "opiniones", "moderar reseña", "eliminar comentario"], visible: adminHasCapability(user, "reviews.moderate") },
    { href: "/admin/reportes", label: "Reportes", keywords: ["denuncias", "denunciar perfil", "reclamos", "denuncia de usuario"], visible: adminHasCapability(user, "reports.manage"),
      hasPending: pendingReports > 0, badge: <AdminPendingCount key={pendingReports} kind="pendingReports" initial={pendingReports} /> },
    { href: "/admin/testing", label: "Testing", keywords: ["pruebas", "errores", "bugs", "control de calidad", "QA", "informar falla del sitio"], visible: adminHasCapability(user, "bugs.manage") || canManageSettings,
      hasPending: pendingBugs > 0, badge: <AdminPendingCount key={pendingBugs} kind="pendingBugs" initial={pendingBugs} /> },
    { href: "/admin/cuentas", label: "Cuentas", keywords: ["usuarios", "anunciantes", "buscar por correo", "cambiar contraseña", "verificar email", "bloquear cuenta", "crear cuenta anunciante"], visible: canManageAccounts },
    { href: "/admin/contenido", label: "Contenido del sitio", keywords: ["páginas", "diseño", "SEO"], visible: adminHasCapability(user, "news.manage") || canManageSettings },
    { href: "/admin/telegram", label: "Telegram", keywords: ["bot", "canal", "comunidad", "vincular Telegram", "moderación de chat"], visible: adminHasCapability(user, "telegram.view"), hasPending: pendingTelegram > 0,
      badge: <AdminPendingCount key={pendingTelegram} kind="pendingTelegram" initial={pendingTelegram} /> },
    { href: "/admin/actividad", label: "Actividad", keywords: ["auditoría", "historial", "movimientos administrativos", "ver quién hizo un cambio", "clics de WhatsApp", "cuentas registradas"], visible: adminHasCapability(user, "audit.view") },
    { href: "/admin/avisos-moviles", label: "Notificaciones", keywords: ["avisos", "instalar app", "iOS", "Android", "Chrome", "alertas del teléfono", "notificaciones push", "no llegan avisos"], visible: mobilePushSections(user).length > 0 },
    { href: "/admin/correos", label: "Historial correos", keywords: ["correo", "email", "envíos", "correo fallido", "ver si se envió un correo", "entrega de email"], visible: canViewEmailHistory(user) },
    { href: "/admin/configuracion", label: "Configuración", keywords: ["ajustes", "opciones"], visible: canManageSettings },
    { href: "/foro", label: "Foro", keywords: ["comunidad", "temas y conversaciones"], beta: "beta privada", visible: adminHasCapability(user, "forum.manage") },
    { href: "/admin/administradores", label: "Administradores", keywords: ["autorización de acceso", "GitHub", "roles", "revocar permisos", "cerrar sesiones de administrador", "agregar moderador"], visible: adminHasCapability(user, "admins.manage") },
    { href: "/admin/ayuda", label: "Ayuda", keywords: ["soporte", "guías", "manual", "paso a paso", "preguntas frecuentes de administración"], beta: "beta" },
  ];
  return entries.filter(entry => entry.visible !== false);
}

export async function AdminShell({ user, children }: { user: AdminUser; children: ReactNode }) {
  const displayLogin=adminDisplayLogin(user);
  const [pendingCount, pendingMedia, pendingReports, pendingBugs, pendingTelegram] = await Promise.all([
    adminHasCapability(user, "profiles.moderate") ? getPendingProfilesCount() : 0,
    adminHasCapability(user, "media.moderate") ? getPendingMediaCount() : 0,
    adminHasCapability(user, "reports.manage") ? getPendingReportsCount() : 0,
    adminHasCapability(user, "bugs.manage") ? getNewBugReportsCount() : 0,
    adminHasCapability(user, "telegram.view") ? getOpenTelegramCasesCount() : 0,
  ]);
  const entries = adminNavigation({ user, pendingCount, pendingMedia, pendingReports, pendingBugs, pendingTelegram });
  const overview = { href: "/admin", label: "Resumen", keywords: ["inicio", "panel"] };
  const content = ADMIN_CONTENT_SECTIONS.filter(section => adminHasCapability(user, section.capability));
  const searchEntries: PanelSearchEntry[] = [
    overview,
    ...entries.map(({ href, label, keywords }) => ({ href, label, keywords })),
    ...content.map(({ href, label, scope, description, action }) => ({ href, label, keywords: [scope, action, description] })),
    ...visibleAdminSettingsSections(user).map(({ slug, label, keywords }) => ({ href: "/admin/configuracion/" + slug, label, keywords })),
  ];
  if (entries.some(entry => entry.href === "/admin/muestras")) {
    searchEntries.push({ href: "/admin/muestras/fichas-formulario", label: "Fichas formulario", keywords: ["recibidas", "muestras", "formulario público", "solicitudes recibidas", "datos enviados por anunciante", "preparar una muestra"] });
  }
  if (entries.some(entry => entry.href === "/admin/avisos-moviles")) {
    searchEntries.push({ href: "/admin/avisos-windows", label: "Avisos en Windows", keywords: ["app de escritorio", "notificaciones Windows", "vincular equipo", "instalador", "Defender"] });
  }
  if (adminHasCapability(user, "settings.manage")) {
    searchEntries.push({ href: "/admin/ayuda/guias", label: "Administrar guías de ayuda", keywords: ["editar guía", "crear respuesta", "borrador de ayuda", "publicar instrucciones"] });
  }
  const toolbarBrand=<a className="admin-home-link" href="/admin" aria-label="Ir al resumen de administración">ADMINISTRADOR</a>;
  const identity=<><div className="admin-sidebar-identity"><div><strong title={`@${displayLogin}`}>@{displayLogin}</strong><small>{ADMIN_ACCESS_LABELS[user.accessLevel]} · Sesión administrativa</small></div></div><form action="/api/auth/logout" method="post"><ActionButton type="submit" title="Cerrar la sesión administrativa">Cerrar sesión administrador</ActionButton></form></>;
  return <AdminWorkspace
    overview={<AdminSidebarLink href={overview.href}>{overview.label}</AdminSidebarLink>}
    toolbarBrand={toolbarBrand}
    identity={identity}
    searchEntries={searchEntries}
    navigation={entries.map(({ href, label, beta, badge, hasPending }) => <AdminSidebarLink key={href} href={href} className={hasPending ? "admin-nav-alert" : undefined}>
        {label}{beta && <small>{beta}</small>}{badge}
      </AdminSidebarLink>)}
  ><ContentNavigation hrefs={content.map(section => section.href)} />{children}</AdminWorkspace>;
}

export function AdminPageHeading({ eyebrow, title, description, children, backHref }: {
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
  backHref?: string;
}) {
  return (
    <section className="admin-heading">
      <div>
        {backHref && <Link className="page-back-link" href={backHref} prefetch={false}>← Volver</Link>}
        <p>{eyebrow}</p>
        <h1>{title}</h1>
        <span>{description}</span>
      </div>
      {children}
    </section>
  );
}
