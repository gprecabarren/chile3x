import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { prepareNewsContent, prepareNewsSubmission } from "../lib/news-html.ts";

test("news preserves the supported rich text, links, and media without double-escaping", () => {
  const article = [
    "<h2>Noticias y anuncios</h2>",
    '<p><strong>Guía</strong> de A &amp; B con <a href="https://chile3x.cl/noticias?q=a&amp;b=c" target="_blank">enlace</a>.</p>',
    "<blockquote><ol><li><em>Primer paso</em></li></ol></blockquote>",
    '<figure><img src="/noticias/media/foto" alt="A &amp; B"><figcaption>Foto original</figcaption></figure>',
    '<p><a href="mailto:contacto@example.invalid">Correo</a> y <a href="tel:+56123456789">teléfono</a></p>',
  ].join("");
  const result = prepareNewsSubmission(article);

  assert.match(result.html, /<a href="https:\/\/chile3x\.cl\/noticias\?q=a&amp;b=c" rel="noreferrer">enlace<\/a>/);
  assert.match(result.html, /<blockquote><ol><li><em>Primer paso<\/em><\/li><\/ol><\/blockquote>/);
  assert.match(result.html, /<img src="\/noticias\/media\/foto" alt="A &amp; B" loading="lazy">/);
  assert.match(result.html, /<figcaption>Foto original<\/figcaption>/);
  assert.match(result.html, /href="mailto:contacto@example\.invalid"/);
  assert.match(result.html, /href="tel:\+56123456789"/);
  assert.doesNotMatch(result.html, /target=|&amp;amp;/);
  assert.deepEqual(prepareNewsContent(result.html), result);
  assert.match(result.text, /Guía de A & B con enlace/);
});

test("malformed fragments are serialized from safe nodes and cannot form new tags", () => {
  const article = [
    '<p id="ignore">Comparación: 1 <<editor-note></editor-note> 2.',
    '<!-- editorial comment --><script></script><iframe></iframe>',
    '<template><p>Plantilla descartada</p></template>',
    '<svg><text>Texto de otro espacio de nombres</text></svg>',
    '<p data-preview="ignore">Párrafo final',
  ].join("");
  const result = prepareNewsContent(article);
  assert.equal(result.html, "<p>Comparación: 1 &lt; 2.</p><p>Párrafo final</p>");
  assert.equal(result.text, "Comparación: 1 < 2. Párrafo final");
  assert.deepEqual(prepareNewsContent(result.html), result);
});

test("unsafe destinations lose links or images while valid text stays visible", () => {
  const article = [
    '<p><a href="//example.invalid/article">Origen ambiguo</a> ',
    '<a href="http://example.invalid/article">Sin HTTPS</a> ',
    '<a href="/noticias/media/../perfil/referencia">Fuera de medios</a></p>',
    '<img src="data:text/plain,placeholder"><img src="mailto:contacto@example.invalid">',
    '<img src="https://example.invalid/figure.jpg" title="discard" srcset="discard" alt="Foto">',
  ].join("");
  assert.equal(prepareNewsContent(article).html, '<p>Origen ambiguo Sin HTTPS Fuera de medios</p><img src="https://example.invalid/figure.jpg" alt="Foto" loading="lazy">');
});

test("the existing published guide keeps its headings, lists, and internal links", async () => {
  const guide = await readFile(new URL("../docs/content/como-funciona-chile3x.html", import.meta.url), "utf8");
  const { html, text } = prepareNewsContent(guide);

  assert.equal((html.match(/<blockquote><ol>/g) ?? []).length, 2);
  assert.ok((html.match(/href="https:\/\/chile3x\.cl\//g) ?? []).length >= 12);
  assert.match(text, /Si un administrador te ayuda/);
  assert.match(text, /no necesitas activar GPS/i);
});

test("both news writes and both renders normalize content", async () => {
  const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const [create, update, reader, publicPage, adminPage] = await Promise.all([
    read("app/api/admin/noticias/route.ts"),
    read("app/api/admin/noticias/[postId]/route.ts"),
    read("lib/news.ts"),
    read("app/noticias/[slug]/page.tsx"),
    read("app/admin/noticias/page.tsx"),
  ]);
  for (const route of [create, update]) {
    assert.match(route, /prepareNewsSubmission\(String\(form\.get\("content_html"\)/);
  }
  assert.match(reader, /prepareNewsContent\(row\.post\.contentHtml\)/);
  assert.match(reader, /contentHtml: content\.html/);
  assert.match(publicPage, /getNewsBySlug\(slug\)/);
  assert.match(adminPage, /contentHtml: prepareNewsContent\(selected\.contentHtml\)\.html/);
});
