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
  "/admin/agencias",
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
  return target.origin === self.location.origin && noticeDestinations.has(target.pathname) ? target : null;
}

// Existing installations can adopt the additional destinations without closing every tab.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));

self.addEventListener("push", event => {
  let notice;
  try { notice = event.data?.json(); } catch { return; }
  if (typeof notice?.body !== "string" || !noticeTarget(notice.url)) return;
  event.waitUntil(self.registration.showNotification("Chile3X", {
    body: notice.body,
    icon: "/chile3x-icon-black-192-20261127.png",
    tag: notice.kind,
    data: { url: notice.url },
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
