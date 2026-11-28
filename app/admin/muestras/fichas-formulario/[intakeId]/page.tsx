import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { ActionAnchor } from "@/app/ActionButton";
import { getDb } from "@/db";
import { privateSampleIntakes } from "@/db/schema";
import { adminAuditDate } from "@/lib/admin-audit-date";
import { getCurrentAdmin } from "@/lib/auth";
import { availabilityDays, tagLabels } from "@/lib/profile";
import { intakeListHref, readIntakeFilters } from "@/lib/private-sample-intake-filters";
import { SAMPLE_INTAKE_ID, SAMPLE_INTAKES_ADMIN_PATH, sampleForm } from "@/lib/private-sample-policy";
import { canManageSamples } from "@/lib/private-samples";
import { privatePageMetadata } from "@/lib/seo";
import { AdminPageHeading, AdminShell } from "../../../_components";
import "../intake-list.css";

export const dynamic = "force-dynamic";
export const metadata = privatePageMetadata({
  title: "Ficha recibida",
  description: "Consulta privada de los datos enviados en el formulario.",
  path: SAMPLE_INTAKES_ADMIN_PATH,
});

const groups = [
  { title: "Perfil y descripción", fields: [
    ["display_name", "Nombre visible"], ["handle", "Usuario del anuncio"], ["gender", "Género"],
    ["age", "Edad"], ["tags", "Etiquetas"], ["short_description", "Descripción breve"], ["description", "Descripción completa"],
  ] },
  { title: "Ubicación y viajes", fields: [
    ["region", "Región"], ["city", "Ciudad"], ["comuna", "Sector"], ["reference_location", "Referencia"],
    ["travel_city", "Ciudad del próximo viaje"], ["travel_start", "Desde"], ["travel_end", "Hasta"], ["travel_note", "Nota de viaje"],
  ] },
  { title: "Contacto y redes", fields: [
    ["contact_whatsapp", "WhatsApp principal"], ["contact_whatsapp_alt", "WhatsApp alternativo"],
    ["contact_phone", "Teléfono alternativo"], ["contact_telegram", "Telegram"], ["contact_methods", "Métodos preferidos"],
    ["contact_email", "Correo de contacto"], ["account_email", "Correo para la futura cuenta"],
    ["instagram_url", "Instagram"], ["arsmate_url", "Arsmate"], ["onlyfans_url", "OnlyFans"],
  ] },
  { title: "Precios, promociones y servicios", fields: [
    ["currency", "Moneda"], ["price_amount", "Monto referencial"], ["price_30_min", "30 minutos"],
    ["price_60_min", "60 minutos"], ["price_moment", "Momento"], ["price_night", "Noche"],
    ["promotions", "Descuentos o promociones"], ["services_included", "Servicios incluidos"],
    ["services_additional", "Servicios adicionales"],
  ] },
  { title: "Características", fields: [
    ["nationality", "Nacionalidad"], ["skin_color", "Color de piel"], ["languages", "Idiomas"],
    ["height_cm", "Estatura (cm)"], ["weight_kg", "Peso (kg)"], ["measurements", "Medidas corporales"],
    ["hair_color", "Color de pelo"], ["body_type", "Tipo de cuerpo"], ["bust_size", "Tamaño de busto"],
  ] },
  { title: "Disponibilidad", fields: [
    ["legacy_schedule", "Horario"], ...availabilityDays.map(({ key, label }) => [`availability_${key}`, label]),
  ] },
];

function readFields(json: string) {
  try {
    return sampleForm(json);
  } catch {
    return null;
  }
}

function fieldValue(form: FormData, field: string) {
  if (field.startsWith("availability_")) {
    if (!form.has(`${field}_enabled`)) return "";
    const opens = form.get(`${field}_opens`);
    const closes = form.get(`${field}_closes`);
    return opens && closes ? `${opens} a ${closes}` : "Disponible";
  }
  return form.getAll(field).filter(value => typeof value === "string" && value.trim()).map(value =>
    field === "tags" && Object.hasOwn(tagLabels, String(value)) ? tagLabels[String(value) as keyof typeof tagLabels] : value,
  ).join(", ");
}

type Props = {
  params: Promise<{ intakeId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function IntakeDetailPage({ params, searchParams }: Props) {
  const [{ intakeId }, query, admin] = await Promise.all([params, searchParams, getCurrentAdmin()]);
  const backHref = intakeListHref(readIntakeFilters(query));
  if (!SAMPLE_INTAKE_ID.test(intakeId)) notFound();
  if (!admin) {
    const returnTo = `${SAMPLE_INTAKES_ADMIN_PATH}/${intakeId}${backHref.slice(SAMPLE_INTAKES_ADMIN_PATH.length)}`;
    redirect(`/api/auth/github/start?return_to=${encodeURIComponent(returnTo)}`);
  }
  if (!canManageSamples(admin)) redirect("/admin/acceso-denegado?reason=permission");

  const [intake] = await (await getDb()).select().from(privateSampleIntakes)
    .where(eq(privateSampleIntakes.id, intakeId)).limit(1);
  if (!intake) notFound();
  const form = readFields(intake.formJson);
  if (form && intake.accountEmail) form.set("account_email", intake.accountEmail);
  const receivedAt = adminAuditDate(intake.createdAt);
  const sampleAction = intake.sampleId
    ? <ActionAnchor className="button button-outline" href={`/admin/muestras/${intake.sampleId}`}>Abrir muestra</ActionAnchor>
    : !intake.processedAt && form
      ? <ActionAnchor className="button button-primary" href={`/admin/muestras/nueva?ficha=${intake.id}`}>Preparar muestra</ActionAnchor>
      : null;

  return <AdminShell user={admin}><div className="admin-content samples-admin-content intake-admin intake-detail">
    <AdminPageHeading eyebrow="FICHA RECIBIDA" title={intake.displayName} description={`Recibida el ${receivedAt}`} backHref={backHref}>
      {sampleAction && <div className="sample-heading-actions">{sampleAction}</div>}
    </AdminPageHeading>
    {form ? groups.map(({ title, fields }) => {
      const values = fields.map(([field, label]) => ({ field, label, value: fieldValue(form, field) })).filter(row => row.value);
      return values.length > 0 && <section className="sample-admin-card intake-detail-card" key={title}>
        <h2>{title}</h2>
        <dl>{values.map(({ field, label, value }) => <div key={field} className={field.includes("description") || field === "promotions" ? "intake-detail-wide" : undefined}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>)}</dl>
      </section>;
    }) : <p className="admin-notice">No se pudieron leer los datos guardados de esta ficha.</p>}
  </div></AdminShell>;
}
