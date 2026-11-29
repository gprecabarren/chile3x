import assert from "node:assert/strict";
import test from "node:test";
import { publicCacheKey, isCacheableDocument, preventPrivateCaching } from "../worker/public-cache.ts";
import { safeAdminReturnTo, safeAccountReturnTo } from "../lib/safe-return-to.ts";
import { registrationStateFromForm, encodeRegistrationState, decodeRegistrationState } from "../lib/registration-state.ts";

const request = (path = "/", headers = {}, method = "GET") => new Request(`https://chile3x.cl${path}`, { headers, method });

test("authenticated visitors never read or populate shared page caches, including home", () => {
  for (const path of ["/", "/escorts", "/escorts/valdivia", "/perfil/demo", "/noticias/ejemplo", "/.rsc"]) {
    for (const headers of [{ cookie: "chile3x_user_session=valid" }, { cookie: "consent=1; chile3x_admin_session=expired" }, { cookie: "chile3x_user_session=" }, { authorization: "Bearer example" }]) {
      assert.equal(publicCacheKey(request(path, headers)), null, path);
    }
  }
});

test("HTML cache is isolated by deployment and cannot collide with router payloads or legacy entries", () => {
  const html = publicCacheKey(request("/noticias?pagina=2"), "worker-version-123");
  assert.ok(html);
  assert.equal(new URL(html.url).searchParams.get("pagina"), "2");
  assert.equal(new URL(html.url).searchParams.get("__chile3x_cache"), "worker-version-123");
  assert.notEqual(html.url, request("/noticias?pagina=2").url);
  for (const headers of [{ rsc: "1" }, { accept: "text/x-component" }, { "next-router-state-tree": "[]" }, { "x-vinext-mounted-slots": "x" }]) {
    assert.equal(publicCacheKey(request("/escorts", headers)), null);
  }
  assert.equal(publicCacheKey(request("/escorts.rsc")), null);
  assert.equal(publicCacheKey(request("/", {}, "POST")), null);
  for (const path of ["/admin", "/mi-cuenta", "/registro", "/api/auth/login", "/restablecer-clave"]) assert.equal(publicCacheKey(request(path)), null);
});

test("randomized directory documents bypass shared HTML on entry, filtering and pagination", () => {
  for(const path of ['/escorts','/escorts/concepcion','/escorts?categoria=contenido','/escorts/concepcion?orden=9231&pagina=2','/agencias','/arriendos']) assert.equal(publicCacheKey(request(path)),null,path);
  for(const path of ['/','/noticias','/faq']) assert.ok(publicCacheKey(request(path)),path);
});

test('individual listings are always rechecked before anonymous rendering', () => {
  for (const path of ['/perfil/@example', '/perfil/example', '/perfil/@example?return_to=%2Fescorts']) {
    assert.equal(publicCacheKey(request(path)), null, path);
  }
});

test("cookies, errors and non-document bodies never become shared cache entries", () => {
  assert.ok(isCacheableDocument(new Response("ok", { headers: { "content-type": "text/html" } })));
  for (const headers of [{ "set-cookie": "session=x" }, { vary: "*" }, { "content-type": "text/x-component" }, { "content-type": "application/json" }]) {
    assert.equal(isCacheableDocument(new Response("ok", { headers: { "content-type": "text/html", ...headers } })), false);
  }
  assert.equal(isCacheableDocument(new Response("error", { status: 500, headers: { "content-type": "text/html" } })), false);
  const privateResponse = preventPrivateCaching(new Response("private", { status: 303, headers: { location: "/mi-cuenta", "set-cookie": "session=new" } }));
  assert.equal(privateResponse.status, 303);
  assert.equal(privateResponse.headers.get("location"), "/mi-cuenta");
  assert.equal(privateResponse.headers.get("set-cookie"), "session=new");
  assert.match(privateResponse.headers.get("cache-control"), /private, no-store/);
});

test("anonymous city variants remain bounded and isolated, with authenticated traffic excluded", () => {
  const cities = new Set(["linares", "concepcion"]);
  const key = (cookie, path = "/") => publicCacheKey(request(path, cookie ? { cookie } : {}), "version-city", cities);
  const linares = key("chile3x_preferred_city_v2=linares");
  const concepcion = key("chile3x_preferred_city_v2=concepcion");
  assert.ok(linares && concepcion);
  assert.notEqual(linares.url, concepcion.url);
  assert.notEqual(linares.url, key("").url);
  assert.equal(new URL(linares.url).searchParams.get("__chile3x_city"), "linares");
  assert.equal(new URL(key("", "/?__chile3x_city=linares").url).searchParams.has("__chile3x_city"), false);
  assert.equal(new URL(key("chile3x_preferred_city_v2=concepcion", "/?__chile3x_city=linares").url).searchParams.get("__chile3x_city"), "concepcion");
  for (const cookie of ["chile3x_preferred_city_v2=unknown", "chile3x_preferred_city_v2=", "chile3x_preferred_city_v2=linares; chile3x_preferred_city_v2=concepcion", "chile3x_user_session=valid; chile3x_preferred_city_v2=linares", "chile3x_admin_session=expired; chile3x_preferred_city_v2=linares"]) assert.equal(key(cookie), null, cookie);
  assert.equal(key("chile3x_preferred_city_v2=linares", "/escorts.rsc"), null);
});

test("return links reject external or malformed destinations and preserve filters and anchors", () => {
  for (const value of [null, "", "https://[", "https://evil.test/admin", "//evil.test/admin", "/\\evil.test/admin", "/\t/evil.test/admin", "/admin/../../outside", "/administrador"]) {
    assert.equal(safeAdminReturnTo(value), "/admin", String(value));
  }
  assert.equal(safeAdminReturnTo("/admin/anuncios-publicaciones?page=2#anuncio"), "/admin/anuncios-publicaciones?page=2#anuncio");
  for (const denied of ["/admin/acceso-denegado", "/admin/acceso-denegado?reason=permission"]) assert.equal(safeAdminReturnTo(denied), "/admin");
  assert.equal(safeAdminReturnTo("/foro"), "/foro");
  assert.equal(safeAdminReturnTo("/foro/tema/ftopic_example?pagina=2#responder"), "/foro/tema/ftopic_example?pagina=2#responder");
  for (const value of ["/foros", "//evil.test/foro", "/foro/../../outside"]) assert.equal(safeAdminReturnTo(value), "/admin");
  assert.equal(safeAccountReturnTo("/foro"), "/mi-cuenta");
  assert.equal(safeAccountReturnTo("/perfil/demo?return_to=x#resenas"), "/perfil/demo?return_to=x#resenas");
  assert.equal(safeAccountReturnTo("/mi-cuenta/nuevo-perfil"), "/mi-cuenta/nuevo-perfil");
  assert.equal(safeAccountReturnTo("/admin"), "/mi-cuenta");
  assert.equal(safeAccountReturnTo("//evil.test/mi-cuenta"), "/mi-cuenta");
});

test("registration retry state preserves non-password fields only and tolerates damaged cookies", () => {
  const form = new FormData();
  form.set("display_name", "Prueba");
  form.set("email", "prueba@example.invalid");
  form.set("account_city", "Valdivia");
  form.set("adult_confirmed", "yes");
  form.set("password", "never-store-this");
  form.set("password_confirmation", "never-store-this");
  form.set("cf-turnstile-response", "token-not-to-store");
  const encoded = encodeRegistrationState(registrationStateFromForm(form));
  assert.doesNotMatch(encoded, /never-store|token-not-to-store|password/);
  const decoded = decodeRegistrationState(encoded);
  assert.equal(decoded.email, "prueba@example.invalid");
  assert.equal(decoded.city, "Valdivia");
  assert.equal(decoded.adultConfirmed, true);
  assert.equal(decodeRegistrationState("%bad-json"), null);
});
