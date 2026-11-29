import Link from "@/app/NavigationLink";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { adminHasCapability } from "@/lib/admin-permissions";
import { visibleAdminSettingsSections } from "@/lib/admin-settings-navigation";
import { AdminPageHeading, AdminShell } from "../_components";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/api/auth/github/start?return_to=/admin/configuracion");
  if (!adminHasCapability(admin, "settings.manage")) redirect("/admin/acceso-denegado?reason=permission");
  const params = await searchParams;
  const visibleSections = visibleAdminSettingsSections(admin);

  return <AdminShell user={admin}><div className="admin-content">
    <AdminPageHeading eyebrow="CONFIGURACIÓN DEL PORTAL" title="Configuración" description="Cada área tiene su propia pantalla para que puedas ajustar el sitio sin mezclar ajustes operativos, SEO y contenido." backHref="/admin" />
    {params.saved === "1" && <p className="admin-success" role="status">Configuración guardada.</p>}
    <section className="admin-settings-hub" aria-label="Categorías de configuración">
      {visibleSections.map(({ slug, label, description }, index) => <Link prefetch={false} href={`/admin/configuracion/${slug}`} key={slug}><span>{String(index + 1).padStart(2, "0")}</span><div><p>{label}</p><small>{description}</small></div><b>→</b></Link>)}
    </section>
  </div></AdminShell>;
}
