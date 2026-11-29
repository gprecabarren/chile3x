import { NextRequest } from "next/server";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { CollaborationConflict, expectedVersion, guardedBatch, conflictResponse, mutationRedirect } from "@/lib/collaboration";
import { siteSettings, telegramConfiguration } from "@/db/schema";
import { assertSameOrigin, getCurrentAdmin } from "@/lib/auth";
import { validateFaqEntries } from "@/lib/faq";
import { validatePublicationRules } from "@/lib/publication-rules";
import { recordAdminAudit } from "@/lib/admin-audit";
import { adminHasCapability } from "@/lib/admin-permissions";
import { normalizeTelegramCommunityUrl, TELEGRAM_CONFIG_ID } from "@/lib/telegram";
import { normalizePortalWhatsappPhone, validateWhatsappContacts, WHATSAPP_TEXT_LIMITS } from "@/lib/portal-whatsapp";
import { HOME_LAYOUTS } from "@/lib/home-layout-policy";
import { VISUAL_THEMES } from "@/lib/site-theme-policy";
import { settingsReturnPath } from "@/lib/admin-testing-policy";
import { parseHomeTexts } from "@/lib/home-content-policy";
import {publicSiteOrigin} from "@/lib/public-site-url";
import { readSiteAnnouncement, SITE_ANNOUNCEMENT_LIMIT } from "@/lib/site-announcement";

const allowedSettings = {
  listing_open: new Set(["closed", "waitlist", "open"]),
  moderation_mode: new Set(["manual", "manual_priority"]),
  billing_mode: new Set(["manual", "planned"]),
  maintenance_mode: new Set(["disabled", "enabled"]),
  home_layout: new Set<string>(HOME_LAYOUTS),
  visual_theme: new Set<string>(VISUAL_THEMES),
  account_help_enabled: new Set(["disabled", "enabled"]),
  robots_indexing: new Set(["enabled", "disabled"]),
  profile_gallery_watermark_enabled: new Set(["enabled", "disabled"]),
  profile_gallery_face_blur_enabled: new Set(["enabled", "disabled"]),
  apple_sign_in_status: new Set(["enabled", "disabled"]),
  whatsapp_panel_enabled: new Set(["enabled", "disabled"]),
};

function readText(formData: FormData, key: string, maximum: number) {
  const value = formData.get(key);
  if (typeof value !== "string" || value.length > maximum) return null;
  return value.trim();
}

function configurationReturnTo(formData: FormData) {
  const value = readText(formData, "return_to", 120);
  return settingsReturnPath(value);
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
  } catch {
    return new Response("Solicitud no válida.", { status: 403 });
  }

  const admin = await getCurrentAdmin();
  if (!admin) return new Response("No autorizado.", { status: 401 });
  if (!adminHasCapability(admin, "settings.manage")) return new Response("No tienes permiso para cambiar la configuración.", { status: 403 });

  const formData = await request.formData();
  if (formData.has("home_layout") && formData.getAll("home_layout").length !== 1) {
    return new Response("Elige un único diseño del home.", { status: 400 });
  }
  if (formData.has("visual_theme") && formData.getAll("visual_theme").length !== 1) return new Response("Elige un único tema visual.", { status: 400 });
  const updatedAt = new Date().toISOString();
  const rows: Array<{ key: string; value: string; updatedBy: string; updatedAt: string }> = [];
  const set = (key: string, value: string) => rows.push({ key, value, updatedBy: admin.id, updatedAt });
  if (formData.has("site_announcement_enabled") || formData.has("site_announcement_message") || formData.has("site_announcement_speed")) {
    if (!adminHasCapability(admin, "announcement.manage")) return new Response("El aviso está reservado al propietario del sitio.", { status: 403 });
    const announcement = readSiteAnnouncement(formData);
    if (!announcement) return new Response(`Revisa el estado y la velocidad del aviso. Para mostrarlo, escribe un mensaje de hasta ${SITE_ANNOUNCEMENT_LIMIT} caracteres.`, { status: 400 });
    set("site_announcement_enabled", announcement.enabled);
    set("site_announcement_message", announcement.text);
    if (announcement.speed) set("site_announcement_speed", announcement.speed);
  }
  for(const layout of ["classic","compact"] as const){
    const key=`home_content_${layout}`;if(!formData.has(key))continue;
    const value=formData.get(key);if(typeof value!=="string"||value.length>40_000)return new Response("Contenido del home demasiado extenso.",{status:400});
    try{set(key,JSON.stringify(parseHomeTexts(value,layout,true)));}catch(error){return new Response(error instanceof Error?error.message:"Contenido no válido.",{status:400});}
  }

  for (const [key, allowed] of Object.entries(allowedSettings)) {
    if (!formData.has(key)) continue;
    const value = formData.get(key);
    if (typeof value !== "string" || !allowed.has(value)) return new Response("Configuración no válida.", { status: 400 });
    set(key, value);
  }

  const siteTitle = formData.has("site_title") ? readText(formData, "site_title", 90) : undefined;
  const siteDescription = formData.has("site_description") ? readText(formData, "site_description", 180) : undefined;
  const siteUrl = formData.has("site_url") ? readText(formData, "site_url", 180) : undefined;
  if (siteTitle !== undefined) {
    if (!siteTitle) return new Response("El título global es obligatorio.", { status: 400 });
    set("site_title", siteTitle);
  }
  if (siteDescription !== undefined) {
    if (!siteDescription) return new Response("La descripción global es obligatoria.", { status: 400 });
    set("site_description", siteDescription);
  }
  if (siteUrl !== undefined) {
    const origin=siteUrl?publicSiteOrigin(siteUrl):null;
    if(!origin)return new Response("La URL pública debe ser un dominio HTTPS, sin rutas, puertos, credenciales ni direcciones locales del PC.",{status:400});
    set("site_url", origin);
  }

  const optionalText = [
    ["social_title",90],["social_description",180],
    ["google_site_verification", 180], ["google_analytics_id", 20], ["google_oauth_client_id", 180], ["contact_whatsapp", 22],
    ["contact_telegram", 180], ["contact_instagram", 180], ["contact_email", 180],
    ["apple_services_id", 180], ["apple_team_id", 10], ["apple_key_id", 10], ["apple_primary_app_id", 180],
    ["contact_whatsapp_label", WHATSAPP_TEXT_LIMITS.label], ["contact_whatsapp_description", WHATSAPP_TEXT_LIMITS.description], ["contact_whatsapp_message", WHATSAPP_TEXT_LIMITS.message],
    ["whatsapp_button_label", WHATSAPP_TEXT_LIMITS.button], ["whatsapp_panel_title", WHATSAPP_TEXT_LIMITS.title], ["whatsapp_panel_description", WHATSAPP_TEXT_LIMITS.explanation],
  ] as const;
  const values: Record<string, string> = {};
  for (const [key, maximum] of optionalText) {
    if (!formData.has(key)) continue;
    const value = readText(formData, key, maximum);
    if (value === null) return new Response("Configuración no válida.", { status: 400 });
    values[key] = value;
    set(key, value);
  }

  if (values.google_analytics_id && !/^G-[A-Z0-9]{6,15}$/.test(values.google_analytics_id)) return new Response("El identificador de Analytics no tiene un formato válido.", { status: 400 });
  if (values.google_oauth_client_id && !/^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(values.google_oauth_client_id)) return new Response("El ID del cliente de Google no tiene un formato válido.", { status: 400 });
  if (values.apple_services_id && !/^[A-Za-z0-9.-]{3,180}$/.test(values.apple_services_id)) return new Response("El Services ID de Apple no tiene un formato válido.", { status: 400 });
  if (values.apple_primary_app_id && !/^[A-Za-z0-9.-]{3,180}$/.test(values.apple_primary_app_id)) return new Response("El App ID principal de Apple no tiene un formato válido.", { status: 400 });
  if (values.apple_team_id && !/^[A-Z0-9]{10}$/.test(values.apple_team_id)) return new Response("El Team ID de Apple debe tener 10 caracteres en mayúsculas.", { status: 400 });
  if (values.apple_key_id && !/^[A-Z0-9]{10}$/.test(values.apple_key_id)) return new Response("El Key ID de Apple debe tener 10 caracteres en mayúsculas.", { status: 400 });
  if (formData.get("apple_sign_in_status") === "enabled") {
    if (!values.apple_services_id || !values.apple_team_id || !values.apple_key_id || !values.apple_primary_app_id) return new Response("Completa todos los identificadores de Apple antes de activar el acceso.", { status: 400 });
    try {
      const { env } = await import("cloudflare:workers");
      if (!env.APPLE_PRIVATE_KEY || !env.APPLE_TOKEN_ENCRYPTION_KEY) return new Response("Configura APPLE_PRIVATE_KEY y APPLE_TOKEN_ENCRYPTION_KEY en Cloudflare antes de activar Apple.", { status: 400 });
    } catch {
      return new Response("No fue posible verificar los secretos de Apple.", { status: 503 });
    }
  }
  if (Object.hasOwn(values, "contact_whatsapp")) {
    const phone = normalizePortalWhatsappPhone(values.contact_whatsapp);
    if (phone === null) return new Response("El WhatsApp de soporte no tiene un formato válido. Incluye el código del país.", { status: 400 });
    values.contact_whatsapp = phone;
    const row = rows.find(item => item.key === "contact_whatsapp");
    if (row) row.value = phone;
  }
  for (const key of ["contact_whatsapp_label", "contact_whatsapp_description", "contact_whatsapp_message", "whatsapp_button_label", "whatsapp_panel_title", "whatsapp_panel_description"]) {
    if (Object.hasOwn(values, key) && !values[key]) return new Response("Completa los textos de contacto y del panel flotante.", { status: 400 });
  }
  if (formData.has("whatsapp_extra_contacts")) {
    const input = readText(formData, "whatsapp_extra_contacts", 16000);
    const contacts = input === null ? null : validateWhatsappContacts(input);
    if (contacts === null) return new Response("Revisa los WhatsApp adicionales: nombres, textos, números, identificadores y visibilidad deben ser válidos.", { status: 400 });
    set("whatsapp_extra_contacts", JSON.stringify(contacts));
  }
  if (Object.hasOwn(values, "contact_telegram")) {
    const normalizedTelegram = normalizeTelegramCommunityUrl(values.contact_telegram);
    if (normalizedTelegram === null) return new Response("Telegram debe ser un usuario, comunidad o invitación t.me válida.", { status: 400 });
    values.contact_telegram = normalizedTelegram;
    const telegramRow = rows.find((row) => row.key === "contact_telegram");
    if (telegramRow) telegramRow.value = normalizedTelegram;
  }
  if (values.contact_instagram && !(/^@?[A-Za-z0-9._]{1,30}$/.test(values.contact_instagram) || /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]+\/?$/i.test(values.contact_instagram))) return new Response("Instagram debe ser un usuario o enlace de Instagram válido.", { status: 400 });
  if (values.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.contact_email)) return new Response("El correo de contacto no tiene un formato válido.", { status: 400 });

  if (formData.has("faq_entries")) {
    const entries = readText(formData, "faq_entries", 14000);
    const validatedEntries = entries && validateFaqEntries(entries);
    if (!validatedEntries) return new Response("Las preguntas frecuentes no tienen un formato válido.", { status: 400 });
    set("faq_entries", JSON.stringify(validatedEntries));
  }
  if (formData.has("publication_rules")) {
    const rules = readText(formData, "publication_rules", 32000);
    const validatedRules = rules && validatePublicationRules(rules);
    if (!validatedRules) return new Response("Las reglas de publicación no tienen un formato válido.", { status: 400 });
    set("publication_rules", JSON.stringify(validatedRules));
    set("publication_rules_updated_at", updatedAt);
  }
  if (!rows.length) return new Response("No se recibieron cambios.", { status: 400 });

  const db = await getDb();
  const previousRows = await db.select({ key: siteSettings.key, value: siteSettings.value })
    .from(siteSettings)
    .where(inArray(siteSettings.key, rows.map((row) => row.key)));
  const before = Object.fromEntries(previousRows.map((row) => [row.key, row.value]));
  const statements=rows.map(row=>db.insert(siteSettings).values(row).onConflictDoUpdate({
      target: siteSettings.key,
      set: { value: row.value, updatedBy: admin.id, updatedAt: row.updatedAt },
    }));
  const [first,...rest]=statements;if(!first)return new Response("No se recibieron cambios.",{status:400});
  try{await guardedBatch(expectedVersion(formData,"settings:site"),[first,...rest,...(Object.hasOwn(values,"contact_telegram")?[db.insert(telegramConfiguration).values({id:TELEGRAM_CONFIG_ID,publicCommunityUrl:values.contact_telegram,updatedBy:admin.id,updatedAt}).onConflictDoUpdate({target:telegramConfiguration.id,set:{publicCommunityUrl:values.contact_telegram,updatedBy:admin.id,updatedAt}})]:[])],admin.id);}catch(error){if(error instanceof CollaborationConflict)return conflictResponse();throw error;}
  await recordAdminAudit(admin, { category: "settings", action: "settings.update", summary: `Modificó ${rows.length} ${rows.length === 1 ? "ajuste" : "ajustes"} del sitio.`, entityType: "settings", entityId: configurationReturnTo(formData), entityLabel: "Configuración del sitio", before, after: Object.fromEntries(rows.map((row) => [row.key, row.value])), metadata: { changedKeys: rows.map((row) => row.key) } });

  const url = new URL(configurationReturnTo(formData), request.url);
  url.searchParams.set("saved", "1");
  return mutationRedirect(request,url);
}
