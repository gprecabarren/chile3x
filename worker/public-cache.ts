import { readHomeLayout } from "../lib/home-layout-policy.ts";
import { readVisualTheme } from "../lib/site-theme-policy.ts";

const CACHE_VERSION = "anonymous-documents-v6";
export const PUBLIC_PAGE_CACHE_SECONDS = 600;

export function hasPrivateSession(request: Request) {
  return request.headers.has("authorization")
    || /(?:^|;\s*)chile3x_(?:user|admin)_session=/.test(request.headers.get("cookie") ?? "");
}

/** Only full anonymous documents are shareable. Router payloads depend on
 * navigation headers, not just their URL, and must not overwrite HTML entries. */
export function publicCacheKey(request: Request, deploymentVersion = CACHE_VERSION, availableCitySlugs?: ReadonlySet<string>, homeLayout = "classic", visualTheme = "classic"): Request | null {
  if (request.method !== "GET" || hasPrivateSession(request)) return null;
  const url = new URL(request.url);
  // City preferences are public, finite variants, not account data. Isolate
  // each supported city's anonymous HTML instead of disabling the cache for
  // everyone who used the city selector. Unknown/duplicate values fail closed.
  const cityCookies = [...(request.headers.get("cookie") ?? "").matchAll(/(?:^|;\s*)chile3x_preferred_city_v2=([^;]*)/g)];
  if (cityCookies.length) {
    if (cityCookies.length !== 1 || !availableCitySlugs?.has(cityCookies[0][1])) return null;
    url.searchParams.set("__chile3x_city", cityCookies[0][1]);
  } else {
    // User-supplied query parameters must not select another city's cache.
    url.searchParams.delete("__chile3x_city");
  }
  if (url.pathname.endsWith(".rsc") || request.headers.has("rsc")
    || request.headers.get("accept")?.includes("text/x-component")) return null;
  for (const name of request.headers.keys()) {
    if (name.startsWith("next-") || name.startsWith("x-vinext-")) return null;
  }
  const path = url.pathname;
  // Only the server-selected template can choose a cache entry. A rollback
  // must never wait for the inactive template's ten-minute entry to expire.
  url.searchParams.delete("__chile3x_home");
  if (path === "/") url.searchParams.set("__chile3x_home", readHomeLayout(homeLayout));
  url.searchParams.set("__chile3x_theme", readVisualTheme(visualTheme));
  // Legal publication must be visible on the next request, including anonymously.
  if(path==='/terminos'||path==='/privacidad')return null;
  // Individual listings must reflect pauses, removals and owner restrictions immediately.
  if (path.startsWith("/perfil/")) return null;
  // Directory entry requests generate a new random order. Caching their HTML
  // would give everyone the same seed for ten minutes, including on reload.
  // Other public pages retain their existing anonymous cache policy.
  if (path === "/escorts" || path.startsWith("/escorts/") || path === "/agencias" || path === "/arriendos") return null;
  const allowed = ["/", "/escorts", "/agencias", "/arriendos", "/quienes-somos", "/noticias", "/faq", "/contacto", "/terminos", "/privacidad", "/reglas-de-publicacion"].includes(path)
    || path.startsWith("/escorts/") || path.startsWith("/noticias/");
  if (!allowed) return null;
  // Never reuse entries created before authenticated home caching was removed.
  url.searchParams.set("__chile3x_cache", deploymentVersion || CACHE_VERSION);
  return new Request(url.toString(), { method: "GET" });
}

export function isCacheableDocument(response: Response) {
  return response.status === 200
    && /^text\/html\b/i.test(response.headers.get("content-type") ?? "")
    && !response.headers.has("set-cookie")
    && response.headers.get("vary")?.trim() !== "*";
}

export function preventPrivateCaching(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "private, no-store, max-age=0");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
