import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { BRAND_APPLE_ICON, BRAND_ICON_SIZES, BRAND_SHORTCUT_ICON } from '../lib/brand-icon-paths.ts';

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const bytes = path => readFile(new URL('../public/' + path, import.meta.url));

test('home target icon uses centered SVG geometry instead of a font-dependent glyph', async () => {
  const [component, css] = await Promise.all(['app/HomeLocationSummary.tsx', 'app/home-discovery.css'].map(source));
  assert.match(component, /home-location-symbol" aria-hidden="true"><svg viewBox="0 0 24 24"/);
  assert.match(component, /<circle cx="12" cy="12" r="7" \/><path d="M12 2v20M2 12h20"/);
  assert.doesNotMatch(component, /⌖/);
  assert.match(css, /\.home-location-symbol > svg\s*\{ display:block; width:20px; height:20px;/);
  assert.match(css, /@media\(max-width:760px\)[\s\S]*?\.home-location-symbol\s*\{[^}]*translateX\(-4px\)/);
});

test('footer has one shared divider, with no duplicate lines or padding on desktop or stacked mobile text', async () => {
  const css = await source('app/footer-access.css');
  assert.match(css, /\.public-footer-bottom\s*\{ padding-top:18px; border-top:1px solid #272b39;/);
  assert.match(css, /\.public-footer-bottom > span, \.public-footer-bottom \.public-footer-meta > span\s*\{ padding-top:0; border-top:0;/);
});

test('the favicon, installed app and masked Android launcher use opaque black Chile3X icons', async () => {
  const layout = await source('app/layout.tsx');
  const manifest = JSON.parse(await source('public/site.webmanifest'));
  const require = createRequire(import.meta.resolve('wrangler'));
  const sharp = createRequire(require.resolve('miniflare'))('sharp');
  const pairs = [
    ['favicon-48.png', BRAND_ICON_SIZES[0].url],
    ['favicon-192.png', BRAND_ICON_SIZES[1].url],
    ['favicon-512.png', BRAND_ICON_SIZES[2].url],
    ['favicon.ico', BRAND_SHORTCUT_ICON],
    ['apple-touch-icon.png', BRAND_APPLE_ICON],
  ];
  const hash = value => createHash('sha256').update(value).digest('hex');
  for (const [oldPath, freshPath] of pairs) {
    assert.equal(hash(await bytes(oldPath)), hash(await bytes(freshPath.slice(1))), freshPath);
  }
  assert.ok(manifest.icons.find(icon => icon.purpose === 'maskable' && icon.sizes === '512x512'));
  for (const src of [...manifest.icons.map(icon => icon.src), BRAND_APPLE_ICON]) {
    const icon = sharp(await bytes(src.slice(1)));
    const metadata = await icon.metadata();
    assert.equal(metadata.hasAlpha, false, src);
    const { data, info } = await icon.raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([...data.subarray(0, 3)], [0, 0, 0], src);
    assert.deepEqual([...data.subarray(-3)], [0, 0, 0], src);
    if (src.includes('maskable')) {
      for (let y = 0; y < info.height; y++) {
        for (let x = 0; x < info.width; x++) {
          if (Math.hypot(x - 255.5, y - 255.5) > 204.8) assert.equal(data[(y * info.width + x) * 3], 0);
        }
      }
    }
  }
  assert.match(layout, /BRAND_ICON_SIZES[\s\S]+?BRAND_SHORTCUT_ICON[\s\S]+?BRAND_APPLE_ICON/);
  assert.match(layout, /manifest: "\/site\.webmanifest\?v=\d{8}"/);
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.scope, "/");
  const icons = layout.slice(layout.indexOf('icons:'), layout.indexOf('manifest:'));
  assert.doesNotMatch(icons, /arsmate|onlyfans|https?:\/\//i);
});
