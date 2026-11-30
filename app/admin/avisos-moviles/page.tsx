import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { mobilePushSections } from "@/lib/mobile-push-options";
import { MobilePushSettings } from "@/app/MobilePushSettings";
import { WINDOWS_PUSH_SETTINGS } from "@/lib/admin-windows-push";
import { AdminPageHeading, AdminShell } from "../_components";
import "../../mobile-push-settings.css";

export const dynamic = "force-dynamic";

export default async function Page() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/api/auth/github/start?return_to=/admin/avisos-moviles");
  if (!mobilePushSections(admin).length) redirect("/admin/acceso-denegado?reason=permission");
  return <AdminShell user={admin}><div className="admin-content">
    <AdminPageHeading eyebrow="ADMINISTRACIÓN" title="Notificaciones" description="Configura qué avisos administrativos quieres recibir en cada dispositivo." backHref="/admin" />
    <MobilePushSettings windowsSettingsHref={WINDOWS_PUSH_SETTINGS} />
  </div></AdminShell>;
}
