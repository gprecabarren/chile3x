export const SITE_ANNOUNCEMENT_LIMIT = 280;
export const DEFAULT_SITE_ANNOUNCEMENT = "La recepción de nuevos anuncios está en pausa mientras preparamos los procesos legales para inaugurar Chile3X.";
export const SITE_ANNOUNCEMENT_SPEEDS = ["0.25", "0.5", "1.0", "1.5", "1.72", "2.0", "2.25", "2.5"] as const;
export type SiteAnnouncementSpeed = typeof SITE_ANNOUNCEMENT_SPEEDS[number];
export const DEFAULT_SITE_ANNOUNCEMENT_SPEED: SiteAnnouncementSpeed = "1.0";

function parseSiteAnnouncementSpeed(value: unknown): SiteAnnouncementSpeed | undefined {
  if (value === "slow") return "0.5";
  if (value === "normal") return DEFAULT_SITE_ANNOUNCEMENT_SPEED;
  if (value === "fast") return "1.5";
  return SITE_ANNOUNCEMENT_SPEEDS.find(speed => speed === value);
}

export function readSiteAnnouncementSpeed(value: unknown): SiteAnnouncementSpeed {
  return parseSiteAnnouncementSpeed(value) ?? DEFAULT_SITE_ANNOUNCEMENT_SPEED;
}

export function readSiteAnnouncement(form: FormData) {
  const visibility = form.getAll("site_announcement_enabled");
  const messages = form.getAll("site_announcement_message");
  const speeds = form.getAll("site_announcement_speed");
  const [enabled] = visibility;
  const [message] = messages;
  const speed = parseSiteAnnouncementSpeed(speeds[0]);
  if (visibility.length !== 1 || messages.length !== 1 || (enabled !== "enabled" && enabled !== "disabled")
    || typeof message !== "string" || message.length > SITE_ANNOUNCEMENT_LIMIT) return null;
  if (speeds.length > 1 || (speeds.length === 1 && !speed)) return null;

  const text = message.trim().replace(/\s+/gu, " ");
  if (enabled === "enabled" && !text) return null;
  return { enabled, text, ...(speed ? { speed } : {}) };
}
