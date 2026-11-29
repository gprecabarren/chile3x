import { redirect } from "next/navigation";
import { WINDOWS_PUSH_SETTINGS } from "@/lib/admin-windows-push";
import { getCurrentAdmin } from "@/lib/auth";
import { mobilePushSections } from "@/lib/mobile-push-options";
import { privatePageMetadata } from "@/lib/seo";
import { AdminPageHeading, AdminShell } from "../_components";
import { WindowsPushSettings } from "./WindowsPushSettings";
import "../../mobile-push-settings.css";
import "./windows-push.css";

export const dynamic = "force-dynamic";
export const metadata = privatePageMetadata({ title: "Avisos en Windows", description: "Gestiona los equipos administrativos vinculados.", path: WINDOWS_PUSH_SETTINGS });

export default async function Page() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/api/auth/github/start?return_to=" + WINDOWS_PUSH_SETTINGS);
  if (!mobilePushSections(admin).length) redirect("/admin/acceso-denegado?reason=permission");
  return <AdminShell user={admin}><div className="admin-content">
    <AdminPageHeading eyebrow="ADMINISTRACIÓN" title="Avisos en Windows" description="Instala Chile3X como app web o administra la aplicación de escritorio que ya tienes." backHref="/admin/avisos-moviles" />
    <WindowsPushSettings />
  </div></AdminShell>;
}
