import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { newsPosts } from "@/db/schema";
import { assertSameOrigin, getCurrentAdmin } from "@/lib/auth";
import { adminHasCapability } from "@/lib/admin-permissions";
import { safeNewsCanonicalUrl, uniqueNewsSlug } from "@/lib/news";
import { prepareNewsSubmission } from "@/lib/news-html";
import { recordAdminAudit } from "@/lib/admin-audit";

export async function POST(request: NextRequest) {
  try { assertSameOrigin(request); } catch { return new Response("Solicitud no válida.", { status: 403 }); }
  const admin = await getCurrentAdmin(); if (!admin) return new Response("No autorizado.", { status: 401 });
  if (!adminHasCapability(admin, "news.manage")) return new Response("No tienes permiso para administrar noticias.", { status: 403 });
  const form = await request.formData();
  const title = String(form.get("title") ?? "").trim().slice(0, 140);
  const { html: contentHtml, text: contentText } = prepareNewsSubmission(String(form.get("content_html") ?? ""));
  if (title.length < 5 || contentText.length < 30) return NextResponse.redirect(new URL("/admin/noticias?error=content", request.url), 303);
  const status = form.get("status") === "published" ? "published" as const : "draft" as const; const now = new Date().toISOString();
  const id = `news_${crypto.randomUUID()}`; const slug = await uniqueNewsSlug(String(form.get("slug") ?? title));
  await (await getDb()).insert(newsPosts).values({ id, authorId: admin.id, title, slug, excerpt: String(form.get("excerpt") ?? "").trim().slice(0, 280), contentHtml, coverMediaId: String(form.get("cover_media_id") ?? "").trim() || null, status, seoTitle: String(form.get("seo_title") ?? "").trim().slice(0, 70) || null, metaDescription: String(form.get("meta_description") ?? "").trim().slice(0, 170) || null, focusKeyword: String(form.get("focus_keyword") ?? "").trim().slice(0, 100) || null, canonicalUrl: safeNewsCanonicalUrl(String(form.get("canonical_url") ?? "")), ogTitle: String(form.get("og_title") ?? "").trim().slice(0, 100) || null, ogDescription: String(form.get("og_description") ?? "").trim().slice(0, 200) || null, noindex: form.get("noindex") === "on", publishedAt: status === "published" ? now : null, updatedAt: now });
  await recordAdminAudit(admin, { category: "news", action: "news.create", summary: `Creó la noticia ${title}.`, entityType: "news", entityId: id, entityLabel: title, after: { title, slug, status, noindex: form.get("noindex") === "on" } });
  return NextResponse.redirect(new URL(`/admin/noticias?notice=created&edit=${id}`, request.url), 303);
}
