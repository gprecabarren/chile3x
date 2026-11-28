export const SITE_ANNOUNCEMENT_LIMIT = 280;
export const DEFAULT_SITE_ANNOUNCEMENT = "La recepción de nuevos anuncios está en pausa mientras preparamos los procesos legales para inaugurar Chile3X.";

export function readSiteAnnouncement(form: FormData) {
  const visibility = form.getAll("site_announcement_enabled");
  const messages = form.getAll("site_announcement_message");
  const [enabled] = visibility;
  const [message] = messages;
  if (visibility.length !== 1 || messages.length !== 1 || (enabled !== "enabled" && enabled !== "disabled")
    || typeof message !== "string" || message.length > SITE_ANNOUNCEMENT_LIMIT) return null;

  const text = message.trim().replace(/\s+/gu, " ");
  if (enabled === "enabled" && !text) return null;
  return { enabled, text };
}
