import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyMediaOptionToSelection } from '../lib/gallery-media-options.ts';

const source = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('secondary fields share one collapsed group; important optional fields remain visible', async () => {
  const form = await source('app/mi-cuenta/ProfileForm.tsx');
  const start = form.indexOf('<details ref={optionalRef}'), end = form.lastIndexOf('</details>');
  const optional = form.slice(start, end), core = form.slice(form.indexOf('<form ref='), start);
  assert.ok(start > 0 && end > start);
  assert.match(optional, /Características opcionales/);
  assert.doesNotMatch(optional.slice(0, optional.indexOf('>')), /\bopen\b/);
  for (const name of ['price_30_min', 'price_60_min', 'price_moment', 'price_night', 'price_amount', 'currency', 'nationality', 'height_cm', 'weight_kg', 'languages', 'travel_city', 'agency_years', 'website', 'instagram_url', 'room_type', 'deposit', 'wifi', 'contact_phone', 'contact_email', 'contact_telegram', 'services_included', 'services_additional']) {
    assert.ok(optional.includes(`name="${name}"`), `${name} belongs to optional group`);
    assert.ok(!core.includes(`name="${name}"`), `${name} must not appear in core`);
  }
  for (const name of ['type', 'display_name', 'region', 'city', 'short_description', 'description', 'contact_whatsapp', 'handle', 'tier', 'comuna', 'reference_location', 'tags', 'gender', 'age']) {
    assert.ok(core.includes(`name="${name}"`), `${name} stays in core`);
    assert.ok(!optional.includes(`name="${name}"`));
  }
  assert.doesNotMatch(form, /name="artist_name"|Nombre artista|className="language-selector"/);
  assert.match(form, /onInvalidCapture=[\s\S]*parent instanceof HTMLDetailsElement\) parent.open = true/);
  assert.match(form, /sessionStorage.setItem/);
  assert.match(core, /name="gender" required/);
  assert.match(core, /name="age" type="number" required min="18" max="99"/);
  for (const name of ['handle', 'comuna', 'reference_location']) assert.doesNotMatch(core.match(new RegExp(`<input name="${name}"[^>]+>`))?.[0] ?? '', /\brequired\b/);
  assert.match(optional, /mayor confianza[\s\S]*filtros del directorio/);
  assert.ok(core.indexOf('Categoría de visibilidad') < core.indexOf('02 · UBICACIÓN'));
  assert.doesNotMatch(await source('lib/profile-submission.ts'), /"artist_name"/);
});

test('new escort listings default to VIP and display descending tiers without changing existing listings', async () => {
  const form = await source('app/mi-cuenta/ProfileForm.tsx');
  assert.match(form, /const visibilityTiers = \["vip", "premium", "bronze"\] as const/);
  assert.match(form, /useState\(initial\?\.tier \?\? "vip"\)/);
  assert.match(form, /<select name="tier" value=\{selectedTier\}/);
  assert.equal((form.match(/visibilityTiers\.map\(\(tier\)/g) ?? []).length, 2, 'both dropdown and chips use descending tiers');
  assert.match(form, /type === "rental" && <input name="tier" type="hidden" value="bronze"/);
  assert.match(form, /Ej\. Valentina Masajes/);
  assert.doesNotMatch(form, /Valentina Spa/);
  assert.match(form, /Dale más fuerza a tu anuncio[\s\S]*mayor confianza[\s\S]*filtros del directorio/);
  assert.doesNotMatch(form, /garantizan una mejor posición en Google/);
});

test('global media controls preserve crops/regions and include video watermarks while preserving uploaded files', () => {
  const region = [{ x: 0.2, y: 0.3, width: 0.1, height: 0.1 }];
  const photo = { id: 'photo', image: true, status: 'failed', watermark: false, blurFaces: false, prepared: { name: 'old.jpg' }, file: { name: 'cropped.jpg' }, originalFile: { name: 'original.jpg' }, faceRegions: region, detail: 'old' };
  const done = { ...photo, id: 'done', status: 'completed' }, video = { ...photo, id: 'video', image: false, trim: { start: 5, end: 12 } }, already = { ...photo, id: 'already', watermark: true };
  const original = [photo, done, video, already];
  const result = applyMediaOptionToSelection(original, 'watermark', true);
  assert.equal(result[0].watermark, true); assert.equal(result[0].prepared, undefined); assert.equal(result[0].status, 'ready');
  assert.equal(result[0].file, photo.file); assert.equal(result[0].faceRegions, region);
  assert.equal(result[1], done); assert.equal(result[2].watermark, true); assert.equal(result[2].prepared, undefined); assert.equal(result[2].file, video.originalFile); assert.equal(result[3], already);
  assert.equal(result[2].trim, video.trim);
  assert.equal(photo.watermark, false); assert.ok(photo.prepared);
  const blurred = applyMediaOptionToSelection(result, 'blurFaces', true);
  assert.equal(blurred[0].blurFaces, true); assert.equal(blurred[0].watermark, true);
  assert.equal(blurred[2], result[2], 'facial blur never changes a video or its prepared result');
  const unblurred = applyMediaOptionToSelection(blurred, 'blurFaces', false);
  assert.equal(unblurred[0].blurFaces, false); assert.equal(unblurred[0].faceRegions, region);
});

test('video-only batches toggle every pending video without touching photos, trim or completed uploads', () => {
  const originalFile = { name: 'original.mp4' }, prepared = { name: 'marked.mp4' }, trim = { start: 1, end: 3 };
  const video = { image: false, status: 'ready', watermark: true, blurFaces: false, prepared, file: prepared, originalFile, trim, detail: 'Prepared' };
  const photo = { ...video, image: true }, done = { ...video, status: 'completed' };
  const off = applyMediaOptionToSelection([video, photo, done], 'watermark', false, 'video');
  assert.equal(off[0].watermark, false); assert.equal(off[0].prepared, undefined); assert.equal(off[0].file, originalFile); assert.equal(off[0].trim, trim);
  assert.equal(off[1], photo); assert.equal(off[2], done); assert.equal(video.prepared, prepared);
  const on = applyMediaOptionToSelection(off, 'watermark', true, 'video');
  assert.equal(on[0].watermark, true); assert.equal(on[0].file, originalFile); assert.equal(on[0].trim, trim);
  assert.equal(applyMediaOptionToSelection(on, 'watermark', true, 'video')[0], on[0], 'an unchanged option keeps its cache');
});

test('private preview authorization is route-scoped and excluded from public indexing and metrics', async () => {
  const [directory, profile, account, edit, media, cache] = await Promise.all([
    source('lib/directory.ts'), source('app/perfil/[slug]/page.tsx'), source('app/mi-cuenta/page.tsx'), source('app/mi-cuenta/[profileId]/editar/page.tsx'), source('app/media/[mediaId]/route.ts'), source('worker/public-cache.ts'),
  ]);
  assert.match(directory, /or\(publicProfileCondition, previewAccess\)/);
  assert.match(directory, /conditions.push\(isNull\(profiles.trashedAt\)\)/);
  assert.match(directory, /inArray\(profileMedia.moderationStatus, \["approved", "pending"\]\)/);
  assert.match(directory, /eq\(profileMedia.visibility, "public"\)/);
  assert.match(profile, /previewOwnerId: viewer\?\.id/);
  assert.match(profile, /Vista previa privada del anuncio[\s\S]*index: false, follow: false/);
  assert.match(profile, /profile.isPublic && !profile.isDemo && <ProfileViewTracker/);
  assert.match(profile, /profile.isPublic && !profile.isDemo && <script/);
  assert.match(profile, /if \(!profile\) notFound\(\)/);
  assert.match(account, /Previsualizar anuncio/); assert.match(edit, /Previsualizar anuncio/);
  assert.match(media, /!record.profile.ownerHiddenAt/); assert.match(media, /getProfileAccess\(record.profile.id,user.id,"preview"\)/);
  assert.match(cache, /private, no-store/);
  const calls = directory.match(/getPublicProfiles\(\{[^}]*previewOwnerId[^}]*\}\)/g) ?? [];
  assert.equal(calls.length, 3, 'only handle/legacy/slug detail route passes preview ownership');
});

test('the listing detail uses specific administrative permissions for private data and controls', async () => {
  const profile = await source('app/perfil/[slug]/page.tsx');
  assert.match(profile, /canModerateProfile = adminHasCapability\(admin, "profiles.moderate"\)/);
  assert.match(profile, /canModerateMedia = adminHasCapability\(admin, "media.moderate"\)/);
  assert.match(profile, /canModerateReviews = adminHasCapability\(admin, "reviews.moderate"\)/);
  assert.match(profile, /canViewPrivateDocuments = adminHasCapability\(admin, "private.view"\)/);
  assert.match(profile, /getPublicProfileForRoute\(slug, \{\s*includeUnapproved: canModerateProfile,\s*viewerId: viewer\?\.id,\s*previewOwnerId: viewer\?\.id,\s*includePendingMedia: canModerateMedia/);
  assert.match(profile, /getPublicProfiles\(\{ includeUnapproved: canModerateProfile/);
  assert.match(profile, /canViewPrivateDocuments && profile.type === "escort" \? getVerificationDocuments\(profile.id\)/);
  assert.match(profile, /getExclusiveContentForProfile\(profile.id, \{ viewerId: viewer\?\.id, isAdmin: canModerateMedia \}\)/);
  assert.match(profile, /canModerateProfile && <div className="profile-admin-tools"/);
  assert.match(profile, /canModerateMedia && <section className="profile-bulk-media-review"/);
  assert.match(profile, /reviewManagementHref = canModerateReviews\s*\? `\/admin\/resenas/);
});
