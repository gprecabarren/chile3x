const noticeDestinations = new Set([
  "/",
  "/directorio",
  "/mi-cuenta",
  "/mi-cuenta/mensajes",
  "/mi-cuenta/comentarios",
  "/mi-cuenta/contenido",
  "/mi-cuenta/reportes",
  "/mi-cuenta/datos-personales",
  "/mi-cuenta/pruebas",
  "/mi-cuenta/avisos-moviles",
  "/mi-cuenta/avisos-moviles/abrir",
  "/admin/actividad",
  "/admin/avisos-moviles",
  "/admin/avisos-moviles/abrir",
  "/admin/cuentas",
  "/admin/agencias",
  "/admin/anuncios-publicaciones",
  "/admin/anuncios-publicaciones/papelera",
  "/admin/medios",
  "/admin/muestras/fichas-formulario",
  "/admin/resenas",
  "/admin/reportes",
  "/admin/testing",
  "/admin/telegram",
  "/foro/notificaciones",
  "/foro/moderacion",
]);

function noticeTarget(path) {
  if (typeof path !== "string" || !path) return null;
  let target;
  try { target = new URL(path, self.location.origin); } catch { return null; }
  const listingEditor = /^\/(?:mi-cuenta|admin\/anuncios-publicaciones)\/[a-z0-9][a-z0-9_-]{0,119}\/editar$/i;
  const account = /^\/admin\/cuentas\/[a-z0-9][a-z0-9_-]{0,119}$/i;
  const publicListing = /^\/perfil\/@?[a-z0-9][a-z0-9_-]{0,119}$/i;
  return target.origin === self.location.origin && !target.username && !target.password
    && (noticeDestinations.has(target.pathname) || listingEditor.test(target.pathname)
      || account.test(target.pathname) || publicListing.test(target.pathname)) ? target : null;
}

// Existing installations can adopt the additional destinations without closing every tab.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(clients.claim()));

self.addEventListener("push", event => {
  let notice;
  try { notice = event.data?.json(); } catch { return; }
  if (typeof notice?.body !== "string") return;
  const target = noticeTarget(notice.destination) ?? noticeTarget(notice.notification?.navigate) ?? noticeTarget(notice.url);
  if (!target) return;
  event.waitUntil(self.registration.showNotification("Chile3X", {
    body: notice.body,
    icon: "/chile3x-icon-black-192-20261127.png",
    tag: notice.tag ?? notice.kind,
    navigate: target.href,
    data: { url: target.pathname + target.search + target.hash },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = noticeTarget(event.notification.navigate) ?? noticeTarget(event.notification.data?.url);
  if (!target) return;
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const exact = windows.find(client => client.url === target.href);
    if (exact && await exact.focus().catch(() => null)) return;
    const area = target.pathname.startsWith("/admin/") || target.pathname.startsWith("/foro/") ? /^\/(admin|foro)(\/|$)/ : /^\/mi-cuenta(\/|$)/;
    const panel = windows.find(client => {
      const url = new URL(client.url);
      return url.origin === target.origin && (area.test(url.pathname) || (client.focused && url.pathname === "/"));
    });
    if (typeof panel?.navigate === "function") {
      const navigated = await panel.navigate(target.href).catch(() => null);
      if (navigated) {
        await navigated.focus().catch(() => null);
        return;
      }
    }
    const opened = await clients.openWindow(target.href);
    // Some installed browsers reuse a window at the manifest's start URL.
    if (typeof opened?.navigate === "function" && opened.url === `${target.origin}/` && target.pathname !== "/") {
      const navigated = await opened.navigate(target.href).catch(() => null);
      await navigated?.focus().catch(() => null);
    }
  })());
});
