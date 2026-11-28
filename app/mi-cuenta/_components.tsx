import { countAgencyNotices } from "@/lib/agency-management";
import { ActionButton } from "@/app/ActionButton";
import type { PanelSearchEntry } from "@/app/PanelSectionSearch";
import Link from "@/app/NavigationLink";
import type { ReactNode } from "react";
import type { AccountUser } from "@/lib/auth";
import { AccountWorkspace } from "./AccountWorkspace";
import { AccountNavigationLink } from "./AccountNavigationLink";
import { PresenceHeartbeat } from "@/app/PresenceHeartbeat";
import { countUnreadMessages } from "@/lib/internal-messages";
import { countPendingReceivedReviews } from "@/lib/profile-interactions";
import { emailVerificationDeadline, emailVerificationState } from "@/lib/email-verification-policy";
import { EmailVerificationNotice } from "@/app/EmailVerificationNotice";
import { getSiteSettings } from "@/lib/site-settings";
import { MessageNotifications, PendingReviewsNotice, UnreadMessagesBadge, UnreadMessagesNotice } from "@/app/MessageNotifications";
import { PortalWhatsappScope } from "@/app/directorio/_components";

type AccountNavigationEntry = PanelSearchEntry & { badge?: ReactNode; grouped?: boolean; beta?: boolean; visible?: boolean };

function accountNavigation(user: AccountUser, helpEnabled: boolean) {
  const entries: AccountNavigationEntry[] = [
    { href: "/mi-cuenta#mis-anuncios", label: "Mis anuncios", keywords: ["publicaciones", "crear", "editar"] },
    { href: "/mi-cuenta#agencias", label: "Agencias y permisos", keywords: ["vinculaciones", "invitaciones", "traspasos"] },
    { href: "/mi-cuenta/historias", label: "Historias", keywords: ["estados", "subir"] },
    { href: "/mi-cuenta/mensajes", label: "Mensajes", keywords: ["bandeja", "chat"], badge: <UnreadMessagesBadge /> },
    { href: "/mi-cuenta/avisos-moviles", label: "Notificaciones", keywords: ["avisos", "app", "iOS", "Android", "Chrome"] },
    { href: "/mi-cuenta/contenido", label: "Mi contenido", keywords: ["galería privada", "exclusivo", "fotos", "videos"] },
    { href: "/mi-cuenta/datos-personales", label: "Mis datos", keywords: ["configuración", "correo", "contraseña", "sesiones", "seguridad"] },
    { href: "/mi-cuenta/favoritos", label: "Favoritos y comentarios", keywords: ["guardados", "reseñas"], grouped: true, badge: <UnreadMessagesBadge reviews /> },
    { href: "/mi-cuenta/reportes", label: "Mis reportes", keywords: ["denuncias"] },
    { href: "/mi-cuenta/telegram", label: "Telegram" },
    { href: "/mi-cuenta/pruebas", label: "Mis pruebas", keywords: ["testing", "bugs"], visible: user.role === "tester" },
    { href: "/mi-cuenta/bloqueados", label: "Anuncios ocultos", keywords: ["bloqueados"] },
    { href: "/mi-cuenta/ayuda", label: "Ayuda", keywords: ["soporte", "guías"], visible: helpEnabled, beta: true },
  ];
  return entries.filter(entry => entry.visible !== false);
}

function AccountNavigation({ entries }: { entries: AccountNavigationEntry[] }) {
  return <nav aria-label="Navegación de cuenta">
    {entries.map(({ href, label, badge, grouped, beta }) => <AccountNavigationLink
      href={href} key={href} grouped={grouped} className={badge ? "account-messages-link" : undefined}
    >{label}{beta && <small>beta</small>}{badge}</AccountNavigationLink>)}
    <details className="account-legal-links">
      <summary>Información</summary>
      <div>
        <a href="/terminos">Términos</a>
        <a href="/privacidad">Privacidad</a>
        <a href="/reglas-de-publicacion">Reglas de publicación</a>
      </div>
    </details>
  </nav>;
}

export async function AccountShell({ user, children, showActivityNotices = true }: { user: AccountUser; children: ReactNode; showActivityNotices?: boolean }) {
  const [unreadMessages, pendingReviews, settings,agencyInvitations] = await Promise.all([countUnreadMessages(user.id), countPendingReceivedReviews(user.id), getSiteSettings(),countAgencyNotices(user.id)]);
  const entries = accountNavigation(user, settings.account_help_enabled === "enabled");
  const overview = { href: "/mi-cuenta", label: "Resumen", keywords: ["inicio", "panel", "mi cuenta"] };
  const searchEntries = [overview, ...entries.map(({ href, label, keywords }) => ({ href, label, keywords }))];
  const toolbarBrand = <a className="account-brand-home" href="/mi-cuenta">MI CUENTA</a>;
  const identity = <><div className="account-sidebar-identity"><a className="account-home-link" href="/mi-cuenta" title={user.email} aria-label={`Ir a mi cuenta: ${user.email}`}><strong>{user.displayName || "Mi cuenta"}</strong><small>{user.email}</small></a></div><form action="/api/auth/session/logout" method="post"><ActionButton type="submit" title="Cerrar la sesión de esta cuenta">Cerrar sesión</ActionButton></form></>;
  return (
    <PortalWhatsappScope showFloating={false}><MessageNotifications initialUnread={unreadMessages} initialPendingReviews={pendingReviews} initialAgencyInvitations={agencyInvitations}><AccountWorkspace
      overview={<AccountNavigationLink className="panel-sidebar-summary" href={overview.href}>{overview.label}</AccountNavigationLink>}
      toolbarBrand={toolbarBrand}
      navigation={<AccountNavigation entries={entries} />}
      searchEntries={searchEntries}
      identity={identity}
    >
      <PresenceHeartbeat />
      {emailVerificationState(user) === "grace" && <EmailVerificationNotice deadline={emailVerificationDeadline(user)} />}
      {showActivityNotices && <UnreadMessagesNotice />}
      {showActivityNotices && <PendingReviewsNotice />}
      {children}
    </AccountWorkspace></MessageNotifications></PortalWhatsappScope>
  );
}

export function AccountHeading({ eyebrow, title, description, children, backHref }: { eyebrow: string; title: string; description: string; children?: ReactNode; backHref?: string }) {
  return (
    <section className="account-heading">
      <div>{backHref && <Link className="page-back-link" href={backHref}>← Volver</Link>}<p>{eyebrow}</p><h1>{title}</h1><span>{description}</span></div>
      {children}
    </section>
  );
}
