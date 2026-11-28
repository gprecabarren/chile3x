import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { mobilePushSections } from "@/lib/mobile-push-options";
import { ActionAnchor } from "@/app/ActionButton";
import { MobilePushSettings } from "@/app/MobilePushSettings";
import { AdminPageHeading, AdminShell } from "../_components";
import "../../mobile-push-settings.css";

export const dynamic = "force-dynamic";

export default async function Page() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/api/auth/github/start?return_to=/admin/avisos-moviles");
  if (!mobilePushSections(admin).length) redirect("/admin/acceso-denegado?reason=permission");
  return <AdminShell user={admin}><div className="admin-content">
    <AdminPageHeading eyebrow="ADMINISTRACIÓN" title="Notificaciones" description="Elige qué avisos administrativos quieres recibir en el navegador o en la app web." backHref="/admin">
      <ActionAnchor className="button button-outline" href="/admin/avisos-windows">Gestionar avisos en Windows</ActionAnchor>
    </AdminPageHeading>
    <MobilePushSettings />
  </div></AdminShell>;
}
