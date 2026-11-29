export const SITE_ANNOUNCEMENT_LIMIT = 280;
export const DEFAULT_SITE_ANNOUNCEMENT = "La recepción de nuevos anuncios está en pausa mientras preparamos los procesos legales para inaugurar Chile3X.";
export const SITE_ANNOUNCEMENT_SPEED_LABELS = { slow: "Lenta", normal: "Normal", fast: "Rápida" } as const;
export type SiteAnnouncementSpeed = keyof typeof SITE_ANNOUNCEMENT_SPEED_LABELS;
export const DEFAULT_SITE_ANNOUNCEMENT_SPEED: SiteAnnouncementSpeed = "normal";

function isSiteAnnouncementSpeed(value: unknown): value is SiteAnnouncementSpeed {
  return typeof value === "string" && Object.hasOwn(SITE_ANNOUNCEMENT_SPEED_LABELS, value);
}

export function readSiteAnnouncementSpeed(value: unknown): SiteAnnouncementSpeed {
  return isSiteAnnouncementSpeed(value) ? value : DEFAULT_SITE_ANNOUNCEMENT_SPEED;
}

export function readSiteAnnouncement(form: FormData) {
  const visibility = form.getAll("site_announcement_enabled");
  const messages = form.getAll("site_announcement_message");
  const speeds = form.getAll("site_announcement_speed");
  const [enabled] = visibility;
  const [message] = messages;
  const [speed] = speeds;
  if (visibility.length !== 1 || messages.length !== 1 || (enabled !== "enabled" && enabled !== "disabled")
    || typeof message !== "string" || message.length > SITE_ANNOUNCEMENT_LIMIT) return null;
  if (speeds.length > 1 || (speeds.length === 1 && !isSiteAnnouncementSpeed(speed))) return null;

  const text = message.trim().replace(/\s+/gu, " ");
  if (enabled === "enabled" && !text) return null;
  return { enabled, text, ...(isSiteAnnouncementSpeed(speed) ? { speed } : {}) };
}
