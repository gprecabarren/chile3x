import { ActionAnchor, ActionButton } from "@/app/ActionButton";
import { ActionIcon } from "@/app/ActionIcon";
import { currentTravelAgenda } from "@/lib/travel-date-policy";
import { PrivateSampleShell } from "@/app/muestra/PrivateSampleShell";
import type { Metadata } from "next";
import { Suspense } from 'react';
import { CityPopularProfiles,CityPopularFallback } from '../CityPopularProfiles';
import { MediaVideo } from "@/app/MediaVideo";
import Image from "next/image";
import { publicProfileAge } from "@/lib/profile-age";
import { isContentOnly, publicProfileTypeLabel } from "@/lib/profile-content-category";
import Link from "@/app/NavigationLink"; import { ReviewScope } from "@/app/admin/ReviewScope";
import { notFound, redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { profileMedia } from "@/db/schema";
import { DirectoryShell, PortalContactIcon, ProfileCard } from "@/app/directorio/_components";
import { ProfileStoryTrigger, StoryRail } from "@/app/historias/StoryRail";
import { ProfileViewTracker } from "../ProfileViewTracker";
import { getCityPath, getProfileDisplayTags, getPublicProfileForRoute, getPublicProfileSeoForRoute, getPublicProfiles, type PublicProfile, type PublicProfileSeo } from "@/lib/directory";
import { getAvailabilityStatus, isAvailableEveryDay24Hours, profilePublicPath, readAvailability, readProfilePrices } from "@/lib/profile";
import { getActiveStories } from "@/lib/stories";
import { getCurrentAdmin, getCurrentUser, safeAdminReturnTo } from "@/lib/auth";
import { adminHasCapability } from "@/lib/admin-permissions";
import { getProfileEngagement } from "@/lib/profile-interactions";
import { ProfileEngagementActions } from "../ProfileEngagementActions";
import { ProfileReviews } from "../ProfileReviews";
import { getApprovedReviewsPage, getOwnPendingReviews } from "@/lib/profile-interactions";
import { getAdminWhatsappStatistics } from "@/lib/profile-contact-statistics";
import { ProfilePhotoLink, ProfilePhotoViewer } from "../ProfilePhotoViewer";
import { ProfileGalleryLayout } from "../ProfileGalleryLayout";
import { ProfileLocationCard } from "../ProfileLocationCard";
import { getVerificationDocuments } from "@/lib/verification-documents";
import { getExclusiveContentForProfile } from "@/lib/exclusive-content";
import { ProfileSafetyActions } from "../ProfileSafetyActions";
import { TrackedContactLink } from "../TrackedContactLink";
import { safeJsonLd } from "@/lib/json-ld";
import { socialCardImageUrl } from "@/lib/seo";
import { formatRegionName, cityDirectory } from "@/app/locations";
import { profileSeoTitle, profileSeoDescription as buildProfileSeoDescription } from "@/lib/profile-seo-content";
import { profilePublicFacts } from "@/lib/profile-public-facts";
import { ProfileVerificationBadge } from "../ProfileVerificationBadge";
import { ProfileOnlineBadge } from "@/app/ProfileOnlineBadge";
import { ProfileCityAlertPanel } from "../ProfileCityAlertPanel";
import { getActiveProfileCityAlerts, getProfileAlertCities } from "@/lib/profile-city-alerts";
import { InternalChatButton } from "../InternalChatButton";
import { ApproveAllProfileMedia } from "@/app/admin/medios/ApproveAllProfileMedia";
import { bulkMediaMessages, MAX_BULK_MEDIA } from "@/lib/media-bulk-review";

export const dynamic = "force-dynamic";

type ProfilePageProps = { params: Promise<{ slug: string }>; searchParams: Promise<{ return_to?: string; media_notice?: string }>; sample?: PublicProfile };

function profileSeoDescription(profile: Pick<PublicProfileSeo, "type" | "displayName" | "city" | "region" | "shortDescription"> & { contentOnly?: boolean; details?: { metadata: Record<string, string> } }) {
  return buildProfileSeoDescription(profile, formatRegionName(profile.region));
}

function phoneDigits(value: string | null) {
  return (value ?? "").replace(/\D/g, "");
}

function safeExternalUrl(value: string | undefined, allowedHost?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) return null;
    if (allowedHost && !(url.hostname === allowedHost || url.hostname.endsWith(`.${allowedHost}`))) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function contactLinks(profile: PublicProfile) {
  const whatsappNumber = phoneDigits(profile.contactWhatsapp);
  const alternateWhatsapp = profile.details.metadata.contact_whatsapp_alt;
  const callNumber = phoneDigits(profile.details.contactPhone) || whatsappNumber;
  const telegramUsername = (profile.contactTelegram ?? "").replace(/^@/, "");
  const message = encodeURIComponent(`Hola ${profile.displayName}, vi tu perfil en Chile3X y quisiera consultar disponibilidad.`);
  return {
    whatsapp: whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${message}` : null,
    alternateWhatsapp: /^[0-9]{8,15}$/.test(alternateWhatsapp ?? "") && alternateWhatsapp !== whatsappNumber ? `https://wa.me/${alternateWhatsapp}?text=${message}` : null,
    call: callNumber ? `tel:${callNumber}` : null,
    telegram: /^[A-Za-z0-9_]{3,64}$/.test(telegramUsername) ? `https://t.me/${telegramUsername}` : null,
    email: profile.details.contactEmail ? `mailto:${profile.details.contactEmail}` : null,
    instagram: safeExternalUrl(profile.details.metadata.instagram_url, "instagram.com"),
    arsmate: safeExternalUrl(profile.details.metadata.arsmate_url, "arsmate.com"),
    onlyfans: safeExternalUrl(profile.details.metadata.onlyfans_url, "onlyfans.com"),
  };
}

function serviceFilterPath(profile: PublicProfile, kind: "included" | "additional", service: string) {
  const destination = profile.type === "escort" ? "/escorts" : profile.type === "agency" ? "/agencias" : "/arriendos";
  const params = new URLSearchParams({ ciudad: profile.city, [kind === "included" ? "incluido" : "adicional"]: service });
  return `${destination}?${params.toString()}`;
}

export async function generateMetadata({ params }: ProfilePageProps): Promise<Metadata> {
  const { slug } = await params;
  const [profile, admin] = await Promise.all([getPublicProfileSeoForRoute(slug), getCurrentAdmin()]);
  if (!profile) return { title: "Vista previa privada del anuncio", robots: { index: false, follow: false, noarchive: true } };
  const socialImage = profile.socialImageId ? `/media/${profile.socialImageId}` : socialCardImageUrl;
  return {
    title: profileSeoTitle(profile),
    description: profileSeoDescription(profile),
    alternates: { canonical: profilePublicPath(profile) },
    openGraph: { title: profileSeoTitle(profile), description: profileSeoDescription(profile), url: profilePublicPath(profile), locale: "es_CL", type: "profile", siteName: "Chile3X", images: [{ url: socialImage, alt: `${profile.displayName}, ${profile.city}` }] },
    twitter: { card: "summary_large_image", title: profileSeoTitle(profile), description: profileSeoDescription(profile), images: [socialImage] },
    robots: profile.isDemo || admin ? { index: false, follow: false } : undefined,
  };
}

export default async function PublicProfilePage({ params, searchParams, sample }: ProfilePageProps) {
  const { slug } = await params;
  const [admin, viewer, query] = await Promise.all([sample ? Promise.resolve(null) : getCurrentAdmin(), sample ? Promise.resolve(null) : getCurrentUser(), searchParams]);
  const canModerateProfile = adminHasCapability(admin, "profiles.moderate");
  const canModerateMedia = adminHasCapability(admin, "media.moderate");
  const canModerateReviews = adminHasCapability(admin, "reviews.moderate");
  const canViewPrivateDocuments = adminHasCapability(admin, "private.view");
  const profile = sample ?? await getPublicProfileForRoute(slug, {
    includeUnapproved: canModerateProfile,
    viewerId: viewer?.id,
    previewOwnerId: viewer?.id,
    includePendingMedia: canModerateMedia,
  });
  if (!profile) notFound();
  if (!sample && profile.handle && decodeURIComponent(slug) !== `@${profile.handle}`) redirect(profilePublicPath(profile));
  const profileRouteValue = profile.handle ? `@${profile.handle}` : profile.slug;
  const requestedReturnTo = query.return_to ?? "";
  const adminReturnTo = requestedReturnTo.startsWith("/admin/") ? safeAdminReturnTo(requestedReturnTo) : "/admin/anuncios-publicaciones";
  const previewPath = `${profilePublicPath(profile)}?return_to=${encodeURIComponent(adminReturnTo)}`;
  const isAdminPreview = canModerateProfile && !profile.isPublic;
  const reviewableMedia = canModerateMedia && profile.media.length
    ? await (await getDb()).select().from(profileMedia).where(and(eq(profileMedia.profileId, profile.id), eq(profileMedia.visibility, "public"), inArray(profileMedia.id, profile.media.map(file => file.id)))).limit(MAX_BULK_MEDIA + 1)
    : [];
  const relatedProfileIds = profile.type === "agency" ? profile.memberIds : profile.agencyIds;
  const facts = profilePublicFacts(profile.type, profile.details.metadata);
  const websiteHref = profile.type === "agency" && !sample ? safeExternalUrl(profile.details.metadata.website) : null;
  const tags = getProfileDisplayTags(profile);
  const location = [profile.comuna, profile.city, formatRegionName(profile.region)].filter(Boolean).join(", ");
  const schema = { "@context": "https://schema.org", "@type": profile.type === "agency" ? "Organization" : profile.type === "rental" ? "Accommodation" : "Person", name: profile.displayName, description: profileSeoDescription(profile), address: { "@type": "PostalAddress", addressLocality: profile.city, addressRegion: formatRegionName(profile.region), addressCountry: "CL" } };
  const contacts = contactLinks(profile);
  const contactButtons = [
    ["whatsapp", contacts.whatsapp, "WhatsApp", "contact-whatsapp"],
    ["telegram", contacts.telegram, "Telegram", "contact-telegram"],
    ["call", contacts.call, "Llamar", "contact-call"],
    ["email", contacts.email, "Correo", "contact-email"],
  ] as const;
  const hasDirectContact = Boolean(contacts.alternateWhatsapp) || contactButtons.some(([, href]) => href);
  const socialButtons = [
    ["instagram", contacts.instagram, "Instagram", "contact-instagram"],
    ["arsmate", profile.type !== "rental" ? contacts.arsmate : null, "Arsmate", "contact-arsmate"],
    ["onlyfans", profile.type !== "rental" ? contacts.onlyfans : null, "OnlyFans", "contact-onlyfans"],
  ] as const;
  const videoCallHref = profile.type === "escort" && profile.servicesIncluded.includes("Videollamada") && contacts.whatsapp
    ? contacts.whatsapp.replace(/text=[^&]*/, `text=${encodeURIComponent(`Hola ${profile.displayName}, vi que ofreces videollamada en Chile3X y quisiera consultar.`)}`)
    : null;
  const prices = (isContentOnly(profile) ? [] : readProfilePrices(profile.details)).map((price) => ({
    ...price,
    label: profile.type === "rental" && price.label === "Tarifa informada" ? "Valor mensual" : price.label,
  }));
  const availability = readAvailability(profile.details.metadata.availability);
  const allDayEveryDay = isAvailableEveryDay24Hours(availability);
  const availabilityStatus = getAvailabilityStatus(availability, new Date(), profile.type === "escort" ? "atiende" : "abre");
  const showCityAlerts = (Boolean(sample) || profile.isPublic) && profile.type === "escort" && !isContentOnly(profile) && !profile.isDemo;
  const [relatedProfiles, stories, approvedReviewsPage, verificationDocuments, exclusiveContent, cityAlertCities, activeCityAlerts, viewerProfileAccess, engagement, ownPendingReviews, adminWhatsappStatistics] = await Promise.all([
    relatedProfileIds.length ? getPublicProfiles({ includeUnapproved: canModerateProfile, viewerId: viewer?.id, profileIds: relatedProfileIds, coverOnly: true }) : Promise.resolve([]),
    sample ? Promise.resolve([]) : getActiveStories({ profileId: profile.id }),
    sample ? Promise.resolve({reviews:[],total:0,hasMore:false}) : getApprovedReviewsPage(profile.id),
    canViewPrivateDocuments && profile.type === "escort" ? getVerificationDocuments(profile.id) : Promise.resolve([]),
    sample ? Promise.resolve({collection:null,media:[],hasAccess:false}) : getExclusiveContentForProfile(profile.id, { viewerId: viewer?.id, isAdmin: canModerateMedia }),
    sample ? Promise.resolve(cityDirectory.map(item => item.city)) : showCityAlerts ? getProfileAlertCities() : Promise.resolve([]),
    !sample && showCityAlerts ? getActiveProfileCityAlerts(profile.id, viewer?.id) : Promise.resolve([]),
    viewer ? (await import("@/lib/profile-access")).getProfileAccess(profile.id,viewer.id,"edit") : Promise.resolve(null),
    sample ? Promise.resolve({favoritesCount:0,likesCount:0,viewerHasFavorite:false,viewerHasLike:false}) : profile.isPublic ? getProfileEngagement(profile.id, viewer?.id) : Promise.resolve(null),
    viewer ? getOwnPendingReviews(profile.id, viewer.id) : Promise.resolve([]),
    canModerateProfile ? getAdminWhatsappStatistics(profile.id) : Promise.resolve(null),
  ]);
  const viewerOwnsProfile=Boolean(viewerProfileAccess);
  const reviewManagementHref = canModerateReviews
    ? `/admin/resenas?perfil=${encodeURIComponent(profile.id)}`
    : viewerOwnsProfile ? `/mi-cuenta/comentarios?perfil=${encodeURIComponent(profile.id)}` : undefined;
  const agencyProfiles = profile.type === "escort" ? relatedProfiles : [];
  const agencyMembers = profile.type === "agency" ? relatedProfiles : [];
  const coverImage = profile.media.find((media) => media.mediaType === "image" && media.isProfilePhoto) ?? profile.media.find((media) => media.mediaType === "image");
  const exclusiveMedia = exclusiveContent.media;
  const age = publicProfileAge(profile.type,profile.details.metadata);
  const hasExclusiveAccess = exclusiveMedia.length > 0 && exclusiveContent.hasAccess;
  const travel = profile.type === "escort" && !isContentOnly(profile) ? currentTravelAgenda(profile.details.metadata) : null;

  const ProfileShell = sample ? PrivateSampleShell : DirectoryShell;
  return (
    <ProfilePhotoViewer key={profile.id} photos={profile.media.filter(media => media.mediaType === "image").map((media, index) => ({ id: media.id, url: media.url, alt: media.altText ?? `Foto ${index + 1} de ${profile.displayName}` }))}><ProfileShell advertiserWhatsapp={{ profileId: profile.id, name: profile.displayName, href: profile.isPublic && !profile.isDemo ? contacts.whatsapp : null, alternateHref: profile.isPublic && !profile.isDemo ? contacts.alternateWhatsapp : null, unavailableMessage: profile.isDemo ? "Este es un anuncio de prueba: no representa un servicio ni tiene contacto disponible." : !profile.isPublic ? "Esta es una vista previa privada de un anuncio no publicado." : undefined }}>
      {profile.isPublic && !profile.isDemo && <ProfileViewTracker profileId={profile.id} />}
      {profile.isPublic && !profile.isDemo && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(schema) }} />}
      {canModerateProfile && <div className="profile-admin-tools"><ReviewScope resource={`profile:${profile.id}`} revision={profile.revision ?? 0}><section className="admin-profile-review-bar"><Link className="admin-profile-back-link" href={adminReturnTo}><ActionIcon name="back"/>Volver a perfiles</Link><div><p>{isAdminPreview ? "VISTA DE MODERACIÓN" : "ADMINISTRACIÓN DEL AVISO"}</p><h2>{isAdminPreview ? "Este aviso no es público todavía" : "Gestiona este aviso publicado"}</h2><span>Revísalo como lo ve el público y actualiza su estado, verificación o prioridad en el inicio. Los documentos privados nunca aparecen en la ficha pública.</span>{canModerateMedia && <Link className="admin-profile-media-link" href={`/admin/medios?perfil=${encodeURIComponent(profile.id)}`}>Revisar fotos y videos de este anuncio</Link>}</div><form action={`/api/admin/profiles/${profile.id}/status`} method="post" className="admin-profile-review-form"><input type="hidden" name="return_to" value={previewPath} /><label>Publicación<select name="status" defaultValue={profile.status}><option value="draft">Borrador</option><option value="pending">En revisión</option><option value="approved">Aprobar y publicar</option><option value="paused">Pausado</option><option value="rejected">Requiere cambios</option><option value="expired">Vencido</option></select></label><label>Perfil verificado<select name="verification_status" defaultValue={profile.verificationStatus}><option value="unreviewed">No verificado</option><option value="in_review">Verificación en curso</option><option value="reviewed">Verificado ✓</option></select></label>{profile.type === "escort" && <label>Revisión médica<select name="health_review_status" defaultValue={profile.healthReviewStatus}><option value="not_requested">No solicitada</option><option value="in_review">En revisión</option><option value="reviewed">Revisada</option></select></label>}<label className="admin-featured-toggle"><input name="is_featured" type="checkbox" defaultChecked={profile.isFeatured} />Destacar en el inicio</label><ActionButton className="button button-primary" type="submit">Guardar decisión</ActionButton></form></section>
      {adminHasCapability(admin, "profiles.recycle") && <details className="admin-profile-trash-bar profile-trash-control is-destructive"><summary><ActionIcon name="trash"/>Enviar este anuncio a la papelera</summary><form action={`/api/admin/profiles/${profile.id}/papelera`} method="post"><input type="hidden" name="review_key" value={`profile:${profile.id}`} /><input type="hidden" name="review_revision" value={profile.revision ?? 0} /><input type="hidden" name="action" value="trash" /><input type="hidden" name="return_to" value="/admin/anuncios-publicaciones/papelera" /><p>La ficha dejará de ser pública y sus datos quedarán disponibles en la papelera administrativa.</p><label>Escribe PAPELERA<input name="confirmation" required autoComplete="off" /></label><ActionButton className="button button-danger" type="submit">Confirmar envío</ActionButton></form></details>}</ReviewScope></div>}
      {adminWhatsappStatistics && <section className="admin-profile-whatsapp-stat" aria-label="Contador privado de WhatsApp"><div><p className="eyebrow">SOLO ADMINISTRACIÓN</p><h2>Clics en WhatsApp del anuncio</h2><p>Pulsaciones registradas; no confirma mensajes enviados ni personas únicas. El histórico anterior al 10 de octubre cuenta una interacción por navegador y día.</p></div><strong>{adminWhatsappStatistics.clicks.toLocaleString("es-CL")}</strong><small>{adminWhatsappStatistics.dailyBrowsers.toLocaleString("es-CL")} contactos únicos diarios acumulados</small></section>}
      {canModerateMedia && <section className="profile-bulk-media-review">{query.media_notice && bulkMediaMessages[query.media_notice] && <p className="admin-notice" role="status">{bulkMediaMessages[query.media_notice]}</p>}<ApproveAllProfileMedia revision={profile.revision ?? 0} profileId={profile.id} files={reviewableMedia} returnTo={previewPath} /></section>}
      {canModerateMedia && profile.isPublic && reviewableMedia.some(file => file.moderationStatus !== "approved") && <aside className="profile-private-preview-notice" role="status"><strong>Revisión administrativa de archivos</strong><p>Esta vista incluye archivos pendientes. El público solo ve los archivos aprobados; publicar el anuncio no aprueba sus fotos ni videos.</p></aside>}
      {verificationDocuments.length > 0 && <section className="admin-private-documents"><strong>Documentos privados de verificación</strong>{verificationDocuments.map((document) => <a key={document.kind} href={`/api/perfiles/${profile.id}/documentos/${document.kind}`}>{document.kind === "identity" ? "Descargar carnet" : "Descargar examen médico"}</a>)}</section>}
      {viewerOwnsProfile && <aside className="profile-owner-edit-bar" aria-label="Administrar mi anuncio"><div><strong>{viewerProfileAccess?.isOwner?"Este es tu anuncio":"Gestionas este anuncio"}</strong><span>Edita sus datos, fotos y videos desde tu cuenta.</span></div><Link className="button button-outline" href={`/mi-cuenta/${profile.id}/editar`} prefetch={false}>Editar anuncio</Link></aside>}
      {!profile.isPublic && <aside className="profile-private-preview-notice" role="status"><strong>Vista previa privada</strong><p>{sample ? "Así podría verse tu anuncio. Cualquier persona con el enlace puede ver la muestra mientras el acceso esté habilitado. Los botones de contacto son demostrativos." : "Así se verá tu anuncio al publicarse. Tu cuenta titular, administración autorizada, gestores autorizados y destinatarios de una vinculación vigente pueden acceder a esta vista; no aparece en el directorio ni en Google. Las fotos y videos pendientes todavía necesitan aprobación."}</p></aside>}
      <section className="profile-page-shell">
        <div className={`profile-page-visual${coverImage ? " has-image" : ""}`}>{coverImage ? <><ProfilePhotoLink className="profile-cover-photo-trigger" mediaId={coverImage.id} href={coverImage.url} aria-label={`Ampliar foto principal de ${profile.displayName}`}><Image className="profile-page-cover" src={coverImage.url} alt={coverImage.altText ?? `Foto de ${profile.displayName}`} fill priority unoptimized sizes="(max-width: 900px) 100vw, 45vw" style={{ objectFit: "scale-down" }} /></ProfilePhotoLink><ProfilePhotoLink className="profile-full-photo-link" mediaId={coverImage.id} href={coverImage.url}>Ver foto completa ⤢</ProfilePhotoLink></> : <span>{profile.displayName.slice(0, 1)}</span>}{stories.length > 0 && <span className="profile-story-photo-marker" aria-hidden="true" />}</div>
        <div className="profile-page-summary">
          <p className="eyebrow">{publicProfileTypeLabel(profile).toUpperCase()} · {profile.city.toUpperCase()}</p>
          <div className="profile-page-title">{profile.agencyManaged&&<p className="profile-agency-management-note">Perfil gestionado por una agencia con autorización de la persona anunciante.</p>}<h1>{profile.displayName}{age!==null&&<small className="profile-heading-age" aria-label={`${age} años`}>, {age}</small>}</h1>{profile.verificationStatus === "reviewed" && profile.type === "escort" && <ProfileVerificationBadge displayName={profile.displayName} imageUrl={coverImage?.url ?? null} verifiedAt={profile.verifiedAt} />}{!sample && profile.isPublic && !profile.isDemo && <ProfileOnlineBadge agencyManaged={profile.agencyManaged} profileId={profile.id} initialOnline={profile.isOnline} large />}</div>
          {profile.handle && <p className="profile-public-handle">@{profile.handle}</p>}
          <p className="profile-page-location">{sample ? <a role="link" aria-disabled="true">{location}</a> : <Link href={getCityPath(profile.city)}>{location}</Link>}</p>
          <div className="public-tag-row">{tags.map((tag) => <span key={tag} className={`public-tag ${tag.toLowerCase().replaceAll(" ", "-")}`}>{tag}</span>)}</div>
          {stories.length > 0 && <ProfileStoryTrigger stories={stories} />}
          <p className="profile-page-description">{profile.description}</p>
          {profile.isDemo && <p className="profile-test-notice">Ficha de prueba: no representa un servicio disponible. Los mensajes y comentarios se utilizan para comprobar el funcionamiento de Chile3X.</p>}
          {prices.length > 0 && <section className="profile-price-panel"><p className="eyebrow">VALORES REFERENCIALES</p><div>{prices.map((price) => <article key={price.label}><span>{price.label}</span><strong>${price.amount.toLocaleString("es-CL")} {price.currency}</strong></article>)}</div></section>}
          {!profile.isDemo && (hasDirectContact || socialButtons.some(([, href]) => href) || ((Boolean(sample) || profile.isPublic) && !viewerOwnsProfile)) && <section className="profile-contact-box">
            <div className="profile-contact-heading"><p className="eyebrow">CONTACTO</p><h2>Habla directamente con {profile.displayName}</h2></div>
            <div className="profile-contact-channels">
            {hasDirectContact && <div className="profile-contact-group"><span>Contacto directo</span><div className="profile-contact-actions">{contactButtons.map(([key, href, label, className]) => href && <TrackedContactLink preview={Boolean(sample)} profileId={profile.id} kind={key} key={key} className={`button ${className}`} href={href} target={key === "call" || key === "email" ? undefined : "_blank"} rel={key === "call" || key === "email" ? undefined : "noreferrer"} aria-label={label} title={label}><PortalContactIcon kind={key} /><span className="sr-only">{label}</span></TrackedContactLink>)}{contacts.alternateWhatsapp && <TrackedContactLink preview={Boolean(sample)} profileId={profile.id} kind="whatsapp" className="button contact-whatsapp contact-whatsapp-alternate" href={contacts.alternateWhatsapp} target="_blank" rel="noreferrer"><PortalContactIcon kind="whatsapp" /><span>WhatsApp #2</span></TrackedContactLink>}{videoCallHref && <TrackedContactLink preview={Boolean(sample)} profileId={profile.id} kind="videocall" className="button contact-videocall" href={videoCallHref} target="_blank" rel="noreferrer" aria-label="Consultar por videollamada" title="Videollamada"><PortalContactIcon kind="videocall" /><span className="sr-only">Videollamada</span></TrackedContactLink>}</div></div>}
            {socialButtons.some(([, href]) => href) && <div className="profile-contact-group"><span>Redes y plataformas</span><div className="profile-contact-actions">{socialButtons.map(([key, href, label, className]) => href && <TrackedContactLink preview={Boolean(sample)} profileId={profile.id} kind={key} key={key} className={`button ${className}`} href={href} target="_blank" rel="noreferrer" aria-label={label} title={label}><PortalContactIcon kind={key} /><span className="sr-only">{label}</span></TrackedContactLink>)}</div></div>}
            {(Boolean(sample) || profile.isPublic) && !viewerOwnsProfile && <div className="profile-contact-group profile-internal-chat-group"><span>Mensajería de Chile3X</span><InternalChatButton preview={Boolean(sample)} profileId={profile.id} signedIn={Boolean(viewer)} loginHref={`/ingresar?return_to=${encodeURIComponent(profilePublicPath(profile))}`} /></div>}
            </div>
          </section>}
          {profile.isDemo && profile.isPublic && !viewerOwnsProfile && <section className="profile-contact-box"><div className="profile-contact-heading"><p className="eyebrow">MENSAJERÍA DE CHILE3X</p><h2>Probar el chat con {profile.displayName}</h2></div><InternalChatButton preview={Boolean(sample)} profileId={profile.id} signedIn={Boolean(viewer)} loginHref={`/ingresar?return_to=${encodeURIComponent(profilePublicPath(profile))}`} /></section>}
          {engagement && <ProfileEngagementActions preview={Boolean(sample)} profileId={profile.id} profileSlug={profileRouteValue} displayName={profile.displayName} signedIn={Boolean(viewer)} initialEngagement={engagement} />}
          {(sample || profile.isPublic) && <ProfileSafetyActions preview={Boolean(sample)} profileId={profile.id} profileSlug={profileRouteValue} displayName={profile.displayName} signedIn={Boolean(viewer)} viewerOwnsProfile={viewerOwnsProfile} />}
        </div>
      </section>
      {profile.media.some((media) => media.mediaType === "image" && !media.isProfilePhoto) && <section className="profile-media-gallery" aria-label={`Fotos de ${profile.displayName}`}>
        <ProfileGalleryLayout heading={<div><p className="eyebrow">GALERÍA</p><h2>Fotos</h2></div>} kind="photos" count={profile.media.filter(media => media.mediaType === "image" && !media.isProfilePhoto).length}><div className="profile-media-grid">{profile.media.filter((media) => media.mediaType === "image" && !media.isProfilePhoto).map((media, index) => <figure key={media.id}><ProfilePhotoLink mediaId={media.id} href={media.url} aria-label={`Ver foto ${index + 1} completa de ${profile.displayName}`}><Image src={media.url} alt={media.altText ?? `Foto ${index + 1} de ${profile.displayName}`} fill unoptimized sizes="(max-width: 620px) 100vw, (max-width: 900px) 50vw, 33vw" style={{ objectFit: "scale-down" }} /></ProfilePhotoLink></figure>)}</div></ProfileGalleryLayout>
      </section>}
      {profile.media.some((media) => media.mediaType === "video") && <section className="profile-media-gallery profile-video-gallery" aria-label={`Videos de ${profile.displayName}`}><ProfileGalleryLayout heading={<div><p className="eyebrow">GALERÍA</p><h2>Videos</h2></div>} kind="videos" count={profile.media.filter(media => media.mediaType === "video").length}><div className="profile-video-grid">{profile.media.filter((media) => media.mediaType === "video").map((media, index) => <figure key={media.id}><MediaVideo src={media.url} contentType={media.contentType} label={`Video ${index + 1} de ${profile.displayName}`} /></figure>)}</div></ProfileGalleryLayout></section>}
      {exclusiveMedia.length > 0 && <section className={`profile-exclusive-gallery${hasExclusiveAccess ? " is-unlocked" : " is-locked"}`}><div><p className="eyebrow">CONTENIDO EXCLUSIVO</p><h2>{hasExclusiveAccess ? "Contenido desbloqueado" : "Galería privada"}</h2><p>{hasExclusiveAccess ? "Tu cuenta fue autorizada directamente por la persona anunciante." : "Consulta directamente a la persona anunciante para solicitar acceso. Chile3X no procesa este pago."}</p></div><div className="exclusive-media-grid">{exclusiveMedia.map((media, index) => hasExclusiveAccess ? <figure key={media.id}>{media.mediaType === "image" ? <Image src={`/contenido/${media.id}`} alt={`Contenido exclusivo ${index + 1} de ${profile.displayName}`} fill unoptimized sizes="(max-width: 620px) 90vw, 33vw" /> : <MediaVideo src={`/contenido/${media.id}`} contentType={media.contentType} label="Video exclusivo" />}</figure> : <figure className="exclusive-media-locked" key={media.id}><span aria-hidden="true"><ActionIcon name="lock"/></span><strong>Contenido privado</strong></figure>)}</div></section>}
      <div id="historias"><StoryRail stories={stories} profileOnly /></div>
      <section className="profile-detail-layout">
        <div className="profile-detail-main">
          {(availability.length > 0 || profile.details.schedule) && <section className="profile-detail-section availability-detail-section"><div className="availability-detail-heading"><div><h2>Disponibilidad</h2>{allDayEveryDay ? <p className="availability-open availability-247">Todos los días · 24 horas <span>24/7</span></p> : availabilityStatus && <p className={availabilityStatus.isOpen ? "availability-open" : "availability-closed"}>{availabilityStatus.text}</p>}</div>{availabilityStatus && <span aria-hidden="true" className={availabilityStatus.isOpen ? "availability-status-dot is-open" : "availability-status-dot"} />}</div>{!allDayEveryDay && (availability.length > 0 ? <dl className="availability-list">{availability.map((day) => <div key={day.key}><dt>{day.label}</dt><dd>{day.opensAt === "00:00" && day.closesAt === "24:00" ? "24 horas" : `${day.opensAt} – ${day.closesAt === "24:00" ? "medianoche" : day.closesAt}`}</dd></div>)}</dl> : <p>{profile.details.schedule}</p>)}</section>}
          {travel && <section className="profile-detail-section travel-agenda-public"><p className="eyebrow">AGENDA DE VIAJES</p><h2>Próxima visita a {travel.city}</h2><p><strong>{new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long" }).format(new Date(`${travel.start}T12:00:00Z`))}</strong> al <strong>{new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${travel.end}T12:00:00Z`))}</strong></p>{travel.note && <p>{travel.note}</p>}<small>Información referencial: el aviso continúa publicado en {profile.city}.</small></section>}
          {facts.length > 0 && <section className="profile-detail-section"><h2>{profile.type === "rental" ? "Características" : "Información del perfil"}</h2><dl className="profile-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{label === "Sitio web" && websiteHref ? <ActionAnchor className="profile-website-link" href={websiteHref} target="_blank" rel="ugc noopener noreferrer">{value}<ActionIcon name="open" /></ActionAnchor> : value}</dd></div>)}</dl></section>}
          {profile.type !== "rental" && !isContentOnly(profile) && (profile.servicesIncluded.length > 0 || profile.servicesAdditional.length > 0) && <section className="profile-detail-section service-detail-section"><h2>Servicios</h2><p className="service-filter-hint">Selecciona un servicio para ver resultados inicialmente en {profile.city}; después puedes ajustar los filtros.</p><div>{profile.servicesIncluded.length > 0 && <article><h3>Incluidos</h3><ul>{profile.servicesIncluded.map((item) => <li key={item}>{sample ? <a role="link" aria-disabled="true">{item}</a> : <Link href={serviceFilterPath(profile, "included", item)}>{item}</Link>}</li>)}</ul></article>}{profile.servicesAdditional.length > 0 && <article><h3>Adicionales</h3><ul>{profile.servicesAdditional.map((item) => <li key={item}>{sample ? <a role="link" aria-disabled="true">{item}</a> : <Link href={serviceFilterPath(profile, "additional", item)}>{item}</Link>}</li>)}</ul></article>}</div></section>}
        </div>
        <ProfileLocationCard city={profile.city} region={profile.region} referenceLocation={profile.details.referenceLocation} preview={Boolean(sample)} />
      </section>
      {profile.type === "agency" && <section className="profile-association-section"><p className="eyebrow">PERFILES ASOCIADOS</p><h2>Escorts de {profile.displayName}</h2><p>Incluye perfiles publicados que gestiona la agencia con autorización y perfiles cuyos titulares aceptaron asociarse.</p><div className="public-profile-grid">{agencyMembers.map((member) => <ProfileCard profile={member} key={member.id} />)}</div>{agencyMembers.length === 0 && <p className="association-empty">No hay perfiles asociados para mostrar.</p>}</section>}
      {profile.type === "escort" && agencyProfiles.length > 0 && <section className="profile-association-section compact"><p className="eyebrow">ASOCIACIONES ACEPTADAS</p><h2>Agencias relacionadas</h2><div className="public-profile-grid">{agencyProfiles.map((agency) => <ProfileCard profile={agency} key={agency.id} />)}</div></section>}
      {(sample || profile.isPublic || canModerateProfile || viewerOwnsProfile) && <ProfileReviews preview={!profile.isPublic} managementHref={reviewManagementHref} profileId={profile.id} profileSlug={profileRouteValue} signedIn={Boolean(viewer)} viewerOwnsProfile={viewerOwnsProfile} reviews={approvedReviewsPage.reviews} totalReviews={approvedReviewsPage.total} initialHasMore={approvedReviewsPage.hasMore} ownPendingReviews={ownPendingReviews} />}
      {showCityAlerts && <ProfileCityAlertPanel preview={Boolean(sample)} profileId={profile.id} profileSlug={profileRouteValue} displayName={profile.displayName} currentCity={profile.city} availableCities={cityAlertCities} signedIn={Boolean(viewer)} viewerOwnsProfile={viewerOwnsProfile} initialAlerts={activeCityAlerts} />}
      {!sample && <Suspense fallback={<CityPopularFallback city={profile.city}/>}><CityPopularProfiles city={profile.city} profileId={profile.id} viewerId={viewer?.id} directoryHref={isContentOnly(profile)?`/venta-contenido?ciudad=${encodeURIComponent(profile.city)}`:profile.type==='escort'?getCityPath(profile.city):`/${profile.type==='rental'?'arriendos':'agencias'}?ciudad=${encodeURIComponent(profile.city)}`} directoryLabel={`Ver ${isContentOnly(profile)?'venta de contenido':profile.type==='escort'?'escorts':profile.type==='rental'?'arriendos':'agencias'} en ${profile.city}`}/></Suspense>}
    </ProfileShell></ProfilePhotoViewer>
  );
}
