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
  "/admin/actividad",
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
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  const target = new URL(path, self.location.origin);
  const listingEditor = /^\/(?:mi-cuenta|admin\/anuncios-publicaciones)\/[a-z0-9][a-z0-9_-]{0,119}\/editar$/i;
  const account = /^\/admin\/cuentas\/[a-z0-9][a-z0-9_-]{0,119}$/i;
  const publicListing = /^\/perfil\/@?[a-z0-9][a-z0-9_-]{0,119}$/i;
  return target.origin === self.location.origin
    && (noticeDestinations.has(target.pathname) || listingEditor.test(target.pathname)
      || account.test(target.pathname) || publicListing.test(target.pathname)) ? target : null;
}

// Existing installations can adopt the additional destinations without closing every tab.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));

self.addEventListener("push", event => {
  let notice;
  try { notice = event.data?.json(); } catch { return; }
  if (typeof notice?.body !== "string") return;
  const target = noticeTarget(notice.destination) ?? noticeTarget(notice.url);
  if (!target) return;
  event.waitUntil(self.registration.showNotification("Chile3X", {
    body: notice.body,
    icon: "/chile3x-icon-black-192-20261127.png",
    tag: notice.tag ?? notice.kind,
    data: { url: target.pathname + target.search + target.hash },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = noticeTarget(event.notification.data?.url);
  if (!target) return;
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find(client => client.url === target.href);
    if (existing) await existing.focus();
    else await clients.openWindow(target.href);
  })());
});
