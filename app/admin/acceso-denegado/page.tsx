import { ActionAnchor, ActionButton } from "@/app/ActionButton";
import Link from "@/app/NavigationLink";
import { getCurrentAdmin } from "@/lib/auth";
import { ResumeAdminSession } from "./ResumeAdminSession";
import { RestartGithubLogin } from "./RestartGithubLogin";
import "./access-denied.css";

export const dynamic = "force-dynamic";

export default async function AccessDeniedPage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const reason = (await searchParams).reason;
  // A repeated/expired callback or an old denial URL is not a revoked grant.
  // Always revalidate the administrative session; never trust a public account.
  const loginError = reason === "oauth_invalid" || reason === "oauth_provider" || reason === "oauth_session";
  const admin = await getCurrentAdmin();
  if (reason === "github_retry") return <main className="admin-denied"><p>CHILE3X · ADMINISTRACIÓN</p><RestartGithubLogin /></main>;
  // vinext probes page components with empty parameters before real rendering.
  // A query-dependent server redirect would incorrectly swallow permission
  // denials in that probe. Resume only after the actual page is hydrated.
  const resumeSession = Boolean(admin && (!reason || loginError));
  const emailConflict = reason === "email_conflict";
  const loginMessage = reason === "oauth_invalid"
    ? "Este intento de acceso venció, ya se utilizó o no pudo verificarse. Puedes iniciar un intento nuevo con tu cuenta habitual de GitHub."
    : reason === "oauth_session"
      ? "Chile3X no pudo guardar la sesión en este navegador. Vuelve a intentar desde el panel."
      : "La conexión con GitHub se interrumpió. Puedes volver a intentar con tu cuenta habitual.";
  return (
    <main className="admin-denied">
      <p>CHILE3X &middot; ADMINISTRACI&#211;N</p>
      {resumeSession || loginError ? <ResumeAdminSession initialConfirmed={resumeSession} failureMessage={loginMessage} /> : <><h1>Este acceso no está autorizado.</h1><span>{emailConflict ? "El correo verificado de esta identidad de GitHub ya pertenece a una cuenta de anunciante o tester. Por seguridad, un mismo correo no puede usarse en ambos paneles." : reason === "permission" ? "No tienes el permiso necesario para esta sección. Puedes volver al panel o solicitar ese permiso a la persona propietaria." : "Tu identidad de GitHub no tiene acceso a esta sección o su autorización fue revocada. Si formas parte del equipo, solicita el permiso correspondiente a la persona propietaria."}</span></>}
      {!admin && !loginError && <p className="admin-denied-account-help">Comprueba que elegiste el usuario de GitHub autorizado por Chile3X y que esa cuenta tiene verificado el correo administrativo. El correo de autorización de GitHub confirma la conexión de la aplicación; el acceso al panel depende de la autorización de Chile3X.</p>}
      <div className="admin-denied-actions">
        {admin && <ActionAnchor className="button button-primary" href="/admin">Volver al panel</ActionAnchor>}
        {loginError
          ? <ActionAnchor className={`button ${admin ? "button-outline" : "button-primary"}`} href="/api/auth/github/start">Reintentar con GitHub</ActionAnchor>
          : <form action="/api/auth/logout" method="post"><input type="hidden" name="intent" value="github_retry" /><ActionButton type="submit" className={`button ${admin ? "button-outline" : "button-primary"}`}>Elegir otra cuenta de GitHub</ActionButton></form>}
        <Link className="button button-outline" href="/">Ir al sitio</Link>
      </div>
    </main>
  );
}
