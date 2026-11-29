import { and, count, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { getDb } from "@/db";
import {
  adminAuditLogs, agencyProfileClaims, bugReports, exclusiveContentAccess, exclusiveContentCollections, exclusiveContentMedia,
  forumAttachments, forumNotifications, forumPosts, forumReports, forumTopics, messageConversations, privateProfileSamples, privateSampleIntakes,
  profileMedia, profileReports, profiles, profileVerificationFiles, reviews, telegramModerationCases, users,
} from "@/db/schema";
import type { AccountUser, AdminUser } from "@/lib/auth";
import { adminHasCapability } from "@/lib/admin-permissions";
import { testingBugReportsPath } from "@/lib/admin-testing-policy";
import { FORUM_PAGE_SIZE } from "@/lib/forum-policy";
import { profilePublicPath } from "@/lib/profile";
import { getProfileAccess } from "@/lib/profile-access";
import { canManageSamples } from "@/lib/private-samples";
import { SAMPLE_ID } from "@/lib/private-sample-policy";
import { publicProfileCondition } from "@/lib/public-profile-visibility";
import { ACCOUNT_PUSH_SETTINGS, ADMIN_PUSH_SETTINGS, mobilePushReference, type MobilePushLink } from "./mobile-push-destination";
import { canOpenMobilePush, MOBILE_PUSH_MESSAGES } from "./mobile-push-options";

type Db = Awaited<ReturnType<typeof getDb>>;
const listings = "/admin/anuncios-publicaciones";
const ownListings = "/mi-cuenta#mis-anuncios";
const auditHistory = "/admin/actividad";
const sampleMediaActions = new Set(["sample.upload", "sample.remove_media", "sample.process_photo", "sample.reorder_media", "sample.cover"]);
const sampleShareActions = new Set(["sample.share", "sample.revoke", "sample.adopt_link", "sample.extend"]);
const listingNotices = new Set(["listing_created", "listing_updated", "listing_paused", "listing_resumed", "listing_status_admin",
  "approved", "listing_rejected", "listing_submitted", "listing_status"]);
const adminDocuments = new Set(["identity_pending", "medical_pending", "verification_admin"]);
const ownDocuments = new Set(["documents_received", "verification"]);

function pathWithQuery(path: string, query: Record<string, string>, anchor?: string) {
  return `${path}?${new URLSearchParams(query)}${anchor ? `#${anchor}` : ""}`;
}

async function adminListing(db: Db, admin: AdminUser, id: string, section?: "documentos-privados") {
  const [row] = await db.select({ trashedAt: profiles.trashedAt, type: profiles.type }).from(profiles).where(eq(profiles.id, id)).limit(1);
  if (!row) return null;
  if (row.trashedAt) return adminHasCapability(admin, "profiles.recycle") ? `${listings}/papelera` : listings;
  const anchor = section && row.type === "escort" ? `#${section}` : "";
  return `${listings}/${id}/editar${anchor}`;
}

async function sampleDestination(db: Db, admin: AdminUser, sampleId: string | null, action: string) {
  const samples = "/admin/muestras";
  if (!sampleId || !SAMPLE_ID.test(sampleId)) return action === "sample.delete" ? `${samples}?view=trash` : samples;
  const [sample] = await db.select({
    trashedAt: privateProfileSamples.trashedAt,
    migratedAt: privateProfileSamples.migratedAt,
    migratedProfileId: privateProfileSamples.migratedProfileId,
  }).from(privateProfileSamples).where(eq(privateProfileSamples.id, sampleId)).limit(1);
  if (!sample) return action === "sample.delete" ? `${samples}?view=trash` : samples;
  if (sample.trashedAt !== null) return `${samples}/${sampleId}#papelera-muestra`;
  if (sample.migratedAt) {
    const profileId = mobilePushReference(sample.migratedProfileId);
    return (profileId && await adminListing(db, admin, profileId)) || samples;
  }
  const anchor = sampleMediaActions.has(action) ? "#fotos-y-videos" : sampleShareActions.has(action) ? "#compartir-muestra" : "";
  return `${samples}/${sampleId}${anchor}`;
}

async function adminAudit(db: Db, admin: AdminUser, link: MobilePushLink) {
  const category = link.kind.slice("audit_".length);
  if (link.id) {
    const [row] = await db.select({
      type: adminAuditLogs.entityType, entity: adminAuditLogs.entityId, action: adminAuditLogs.action,
    }).from(adminAuditLogs).where(and(eq(adminAuditLogs.id, link.id), eq(adminAuditLogs.category, category))).limit(1);
    if (row) {
      if ((row.type === "sample" && !canManageSamples(admin))
        || (row.type === "account" && !adminHasCapability(admin, "accounts.manage"))) {
        return pathWithQuery(auditHistory, { area: category }, "eventos-administrativos");
      }
      const id = mobilePushReference(row.entity);
      if (row.type === "sample" && canManageSamples(admin)) return sampleDestination(db, admin, id, row.action);
      if (id && row.type === "profile" && adminHasCapability(admin, "profiles.moderate")) {
        const destination = await adminListing(db, admin, id);
        if (destination) return destination;
      }
      if (id && row.type === "account" && adminHasCapability(admin, "accounts.manage")) {
        const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, id)).limit(1);
        if (target) return `/admin/cuentas/${id}`;
      }
      if (id && row.type === "verification_document" && adminHasCapability(admin, "private.view")
        && adminHasCapability(admin, "profiles.moderate")) {
        const [file] = await db.select({ profileId: profileVerificationFiles.profileId }).from(profileVerificationFiles)
          .where(eq(profileVerificationFiles.id, id)).limit(1);
        const profileId = mobilePushReference(file?.profileId);
        if (profileId) {
          const destination = await adminListing(db, admin, profileId, "documentos-privados");
          if (destination) return destination;
        }
      }
      return pathWithQuery(auditHistory, { evento: link.id }, "eventos-administrativos");
    }
  }
  if (link.action?.startsWith("sample.") && canManageSamples(admin)) return sampleDestination(db, admin, null, link.action);
  return pathWithQuery(auditHistory, link.action ? { area: category, action: link.action } : { area: category }, "eventos-administrativos");
}

async function mediaDestination(db: Db, link: MobilePushLink) {
  const exclusive = link.kind === "exclusive_pending";
  if (!link.id) return MOBILE_PUSH_MESSAGES[link.kind].url;
  const file = link.file === "video" || link.file === "image" ? link.file : null;
  const filter: Record<string, string> = file ? { archivo: file } : {};
  if (exclusive) {
    const [row] = await db.select({ id: exclusiveContentMedia.id }).from(exclusiveContentMedia)
      .innerJoin(exclusiveContentCollections, eq(exclusiveContentMedia.collectionId, exclusiveContentCollections.id))
      .where(and(eq(exclusiveContentCollections.ownerId, link.id), file ? eq(exclusiveContentMedia.mediaType, file) : undefined)).limit(1);
    if (row) return pathWithQuery("/admin/medios", { tipo: "exclusive", cuenta: link.id, ...filter });
  } else {
    const [row] = await db.select({ id: profileMedia.id }).from(profileMedia).innerJoin(profiles, eq(profileMedia.profileId, profiles.id))
      .where(and(eq(profiles.id, link.id), isNull(profiles.trashedAt), or(eq(profileMedia.visibility, "public"), eq(profileMedia.isProfilePhoto, true)),
        file ? eq(profileMedia.mediaType, file) : undefined)).limit(1);
    if (row) return pathWithQuery("/admin/medios", { perfil: link.id, ...filter });
  }
  return MOBILE_PUSH_MESSAGES[link.kind].url;
}

async function forumReply(db: Db, id: string, adminId: string) {
  const [row] = await db.select({
    topic: forumNotifications.topicId, post: forumPosts.id, created: forumPosts.createdAt,
  }).from(forumNotifications).leftJoin(forumPosts, eq(forumPosts.id, forumNotifications.postId))
    .where(and(eq(forumNotifications.id, id), eq(forumNotifications.recipientId, adminId))).limit(1);
  if (!row) return null;
  const topic = mobilePushReference(row.topic);
  const post = mobilePushReference(row.post);
  if (!topic) return null;
  if (!post || !row.created) return `/foro/tema/${topic}`;
  const [older] = await db.select({ total: count() }).from(forumPosts).where(and(eq(forumPosts.topicId, topic),
    or(lt(forumPosts.createdAt, row.created), and(eq(forumPosts.createdAt, row.created), lt(forumPosts.id, post)))));
  const page = Math.floor(Number(older?.total ?? 0) / FORUM_PAGE_SIZE) + 1;
  return pathWithQuery(`/foro/tema/${topic}`, { pagina: String(page) }, post);
}

export async function adminMobilePushDestination(admin: AdminUser, link: MobilePushLink): Promise<string> {
  const { kind, id } = link;
  if (!canOpenMobilePush(kind, admin)) return "/admin";
  if (kind === "test") return ADMIN_PUSH_SETTINGS;
  if (kind === "intake_created" && !canManageSamples(admin)) return "/admin";
  const fallback = MOBILE_PUSH_MESSAGES[kind].url;
  const db = await getDb();
  if (kind.startsWith("audit_")) return adminAudit(db, admin, link);
  if (kind === "media_pending" || kind === "exclusive_pending") return mediaDestination(db, link);
  if (!id) return fallback;
  if (kind === "registration" || kind === "account_changes") {
    if (!adminHasCapability(admin, "accounts.manage")) return fallback;
    const [row] = await db.select({ id: users.id }).from(users).where(eq(users.id, id)).limit(1);
    return row ? `/admin/cuentas/${id}` : fallback;
  }
  if (listingNotices.has(kind) || adminDocuments.has(kind)) {
    return (await adminListing(db, admin, id, adminDocuments.has(kind) ? "documentos-privados" : undefined)) ?? fallback;
  }
  if (kind === "review_pending") {
    const [row] = await db.select({ status: reviews.status }).from(reviews).where(eq(reviews.id, id)).limit(1);
    if (row && (row.status === "pending" || row.status === "approved")) return pathWithQuery(fallback, { estado: row.status, resena: id }, `resena-${id}`);
  }
  if (kind === "report_pending") {
    const [row] = await db.select({ status: profileReports.status }).from(profileReports).where(eq(profileReports.id, id)).limit(1);
    if (row) return pathWithQuery(fallback, { estado: row.status }, `reporte-${id}`);
  }
  if (kind === "bug_pending" || kind === "bug_reply") {
    const [row] = await db.select({ status: bugReports.status }).from(bugReports).where(eq(bugReports.id, id)).limit(1);
    if (row) return `${testingBugReportsPath(row.status)}#reporte-${id}`;
  }
  if (kind === "intake_created") {
    const [row] = await db.select({ id: privateSampleIntakes.id }).from(privateSampleIntakes).where(eq(privateSampleIntakes.id, id)).limit(1);
    if (row) return pathWithQuery(fallback, { ficha: id }, `ficha-${id}`);
  }
  if (kind === "agency_claim_pending") {
    const [row] = await db.select({ expiresAt: agencyProfileClaims.expiresAt }).from(agencyProfileClaims)
      .where(and(eq(agencyProfileClaims.id, id), inArray(agencyProfileClaims.status, ["pending", "accepted"]))).limit(1);
    if (row && row.expiresAt > Date.now()) return pathWithQuery(fallback, { traspaso: id }, `traspaso-${id}`);
  }
  if (kind === "forum_reply") return (await forumReply(db, id, admin.id)) ?? fallback;
  if (kind === "forum_report") {
    if (link.file === "adjunto") {
      const [row] = await db.select({ id: forumAttachments.id }).from(forumAttachments)
        .innerJoin(forumPosts, eq(forumPosts.id, forumAttachments.postId)).innerJoin(forumTopics, eq(forumTopics.id, forumPosts.topicId))
        .where(and(eq(forumAttachments.id, id), eq(forumAttachments.moderationStatus, "pending"), isNull(forumAttachments.deletedAt),
          isNull(forumPosts.trashedAt), isNull(forumTopics.trashedAt))).limit(1);
      return row
        ? pathWithQuery(fallback, { adjunto: id }, `adjunto-${id}`) : `${fallback}#adjuntos-pendientes`;
    }
    const [row] = await db.select({ status: forumReports.status }).from(forumReports).where(eq(forumReports.id, id)).limit(1);
    if (row) return pathWithQuery(fallback, { reporte: id, ...(row.status !== "open" ? { cerradas: "1" } : {}) }, `reporte-${id}`);
  }
  if (kind === "telegram_case") {
    const [row] = await db.select({ id: telegramModerationCases.id }).from(telegramModerationCases).where(eq(telegramModerationCases.id, id)).limit(1);
    if (row) return pathWithQuery("/admin/telegram", { case_id: id }, `caso-${id}`);
  }
  return fallback;
}

export async function accountMobilePushDestination(user: AccountUser, link: MobilePushLink): Promise<string> {
  const { kind, id } = link;
  if (user.role === "admin" || !canOpenMobilePush(kind, user)) return "/mi-cuenta";
  if (kind === "test") return ACCOUNT_PUSH_SETTINGS;
  const fallback = MOBILE_PUSH_MESSAGES[kind].url;
  if (kind === "account_security") return `${fallback}#accesos`;
  if (kind === "exclusive_access_removed") return `${fallback}#contenido-desbloqueado`;
  if (!id) return fallback;
  if (listingNotices.has(kind) || ownDocuments.has(kind) || kind.startsWith("media_")) {
    const files = kind.startsWith("media_");
    const docs = ownDocuments.has(kind);
    const access = await getProfileAccess(id, user.id, docs ? "documents" : "edit");
    if (!access) return ownListings;
    const anchor = files ? "#fotos-y-videos" : docs && access.profile.type === "escort" ? "#documentos-privados" : "";
    return `/mi-cuenta/${id}/editar${anchor}`;
  }
  const db = await getDb();
  if (kind === "message") {
    const [row] = await db.select({ id: messageConversations.id }).from(messageConversations).where(and(eq(messageConversations.id, id),
      or(eq(messageConversations.ownerUserId, user.id), eq(messageConversations.visitorUserId, user.id)))).limit(1);
    if (row) return pathWithQuery(fallback, { conversacion: id });
  }
  if (kind === "city_arrival") {
    const [row] = await db.select({ handle: profiles.handle, slug: profiles.slug }).from(profiles)
      .where(and(eq(profiles.id, id), eq(profiles.isDemo, false), publicProfileCondition)).limit(1);
    if (row) return profilePublicPath(row);
  }
  if (kind === "review_received" || kind === "review_decision") {
    const [row] = await db.select({ profileId: reviews.profileId, authorId: reviews.authorId, status: reviews.status })
      .from(reviews).where(eq(reviews.id, id)).limit(1);
    if (kind === "review_decision") {
      return row?.authorId === user.id && (row.status === "approved" || row.status === "pending")
        ? pathWithQuery(fallback, { enviada: id }, `enviada-${id}`) : `${fallback}#resenas-enviadas`;
    }
    if (row && (row.status === "approved" || row.status === "pending") && await getProfileAccess(row.profileId, user.id, "edit")) {
      return pathWithQuery(fallback, { recibida: id }, `recibida-${id}`);
    }
    return `${fallback}#comentarios-recibidos`;
  }
  if (kind === "report_decision") {
    const [row] = await db.select({ id: profileReports.id }).from(profileReports)
      .where(and(eq(profileReports.id, id), eq(profileReports.reporterId, user.id))).limit(1);
    if (row) return `${fallback}#reporte-${id}`;
  }
  if (kind === "testing_update") {
    const [row] = await db.select({ id: bugReports.id }).from(bugReports)
      .where(and(eq(bugReports.id, id), eq(bugReports.reporterId, user.id))).limit(1);
    if (row) return `${fallback}#reporte-${id}`;
  }
  if (kind === "exclusive_access") {
    const [row] = await db.select({ id: exclusiveContentAccess.id }).from(exclusiveContentAccess)
      .innerJoin(exclusiveContentCollections, eq(exclusiveContentCollections.id, exclusiveContentAccess.collectionId))
      .innerJoin(users, eq(users.id, exclusiveContentCollections.ownerId))
      .where(and(eq(exclusiveContentAccess.collectionId, id), eq(exclusiveContentAccess.userId, user.id), eq(users.isActive, true))).limit(1);
    return `${fallback}#${row ? `coleccion-${id}` : "contenido-desbloqueado"}`;
  }
  return fallback;
}
