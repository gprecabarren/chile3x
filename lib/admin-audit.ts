import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { adminAuditLogs, adminGithubIdentities } from "@/db/schema";
import type { AdminUser } from "@/lib/auth";
import { recordOperationalEvent } from "@/lib/operations";
import type { ADMIN_AUDIT_CATEGORIES } from "@/lib/admin-audit-categories";
import { ADMIN_AUDIT_ACTIONS } from "@/lib/admin-audit-actions";

export { ADMIN_AUDIT_CATEGORIES } from "@/lib/admin-audit-categories";

export { ADMIN_AUDIT_ACTIONS };

export const ADMIN_AUDIT_ENTITY_TYPES = {
  agency_claim:"Vinculación de agencia",
  sample:"Muestra privada",
  legal_document: "Documento legal",
  forum_section: "Sección del foro",
  forum_topic: "Tema del foro",
  forum_post: "Respuesta del foro",
  admin: "Administrador",
  account: "Cuenta",
  account_deletion: "Eliminación de cuenta",
  profile: "Anuncio",
  story: "Historia",
  public_media: "Archivo público",
  exclusive_media: "Contenido exclusivo",
  exclusive_collection: "Biblioteca de contenido exclusivo",
  review: "Reseña",
  report: "Reporte",
  bug_report: "Reporte de tester",
  news: "Noticia",
  news_media: "Imagen de noticia",
  sponsor_group: "Grupo de sitios asociados",
  sponsor: "Sitio asociado",
  telegram_settings: "Configuración de Telegram",
  telegram_chat: "Chat de Telegram",
  telegram_bulletin: "Novedad",
  telegram_moderation: "Caso de moderación",
  telegram_member: "Miembro de Telegram",
  settings: "Configuración",
  verification_document: "Documento privado",
  report_evidence: "Evidencia privada",
} as const;

export type AdminAuditCategory = keyof typeof ADMIN_AUDIT_CATEGORIES;
export type AdminAuditAction = keyof typeof ADMIN_AUDIT_ACTIONS;
export type AdminAuditEntityType = keyof typeof ADMIN_AUDIT_ENTITY_TYPES;

type JsonObject = Record<string, unknown>;

export type AdminAuditInput = {
  category: AdminAuditCategory;
  action: AdminAuditAction;
  summary: string;
  entityType: AdminAuditEntityType;
  entityId?: string | null;
  entityLabel?: string | null;
  before?: JsonObject | null;
  after?: JsonObject | null;
  metadata?: JsonObject | null;
  outcome?: "success" | "failure";
};

const MAX_SNAPSHOT_LENGTH = 16_000;
const REDACTED_KEYS = /password|secret|token|hash|r2key/i;

function auditJson(value: JsonObject | null | undefined) {
  if (!value) return null;
  const serialized = JSON.stringify(value, (key, item) => REDACTED_KEYS.test(key) ? "[protegido]" : item);
  return serialized.length <= MAX_SNAPSHOT_LENGTH
    ? serialized
    : JSON.stringify({ truncated: true, preview: serialized.slice(0, MAX_SNAPSHOT_LENGTH) });
}

export function parseAuditJson(value: string | null): JsonObject | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as JsonObject : null;
  } catch {
    return null;
  }
}

/**
 * Audit recording is deliberately isolated from the requested operation. A
 * temporary logging failure is reported to Workers logs but never repeats or
 * rolls back an already-completed administrative action.
 */
export async function recordAdminAudit(actor: AdminUser, input: AdminAuditInput) {
  try {
    const db = await getDb();
    const [identity] = actor.githubLogin ? [{githubLogin:actor.githubLogin}] : await db.select({ githubLogin: adminGithubIdentities.githubLogin })
      .from(adminGithubIdentities)
      .where(eq(adminGithubIdentities.userId, actor.id))
      .limit(1);
    await db.insert(adminAuditLogs).values({
      id: `audit_${crypto.randomUUID()}`,
      actorUserId: actor.id,
      actorGithubLogin: identity?.githubLogin ?? actor.githubLogin,
      actorEmail: actor.email,
      actorName: actor.displayName,
      category: input.category,
      action: input.action,
      outcome: input.outcome ?? "success",
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      entityLabel: input.entityLabel ?? null,
      summary: input.summary.slice(0, 500),
      beforeData: auditJson(input.before),
      afterData: auditJson(input.after),
      metadata: auditJson(input.metadata),
    });
    return true;
  } catch (error) {
    console.error("Unable to record administrative audit event", {
      actorId: actor.id,
      action: input.action,
      entityId: input.entityId,
      error,
    });
    await recordOperationalEvent({ category: "audit", eventName: "admin.audit", outcome: "failure", detail: "No se pudo guardar un evento del historial administrativo." });
    return false;
  }
}
