import { MOBILE_PUSH_MESSAGES } from "./mobile-push-options";
import { MOBILE_NOTICE_ICON } from "./brand-icon-paths";

export { MOBILE_PUSH_MESSAGES };

export function mobilePushPayload(kind: string, origin: string) {
  const notice = MOBILE_PUSH_MESSAGES[kind];
  return {
    ...notice, kind,
    web_push: 8030,
    notification: {
      title: "Chile3X", body: notice.body, navigate: new URL(notice.url, origin).href,
      icon: new URL(MOBILE_NOTICE_ICON, origin).href, tag: kind,
    },
  };
}

const pushProviders = new Set([
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "notify.windows.com",
  "web.push.apple.com",
]);

export function readMobilePushSubscription(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const values = input as Record<string, unknown>;
  if (typeof values.endpoint !== "string" || values.endpoint.length > 2048
    || !values.keys || typeof values.keys !== "object") return null;
  const keys = values.keys as Record<string, unknown>;
  if (typeof keys.p256dh !== "string" || !/^B[A-Za-z0-9_-]{86}=?$/.test(keys.p256dh)
    || typeof keys.auth !== "string" || !/^[A-Za-z0-9_-]{22}(?:==)?$/.test(keys.auth)) return null;
  let url: URL;
  try { url = new URL(values.endpoint); } catch { return null; }
  const supported = pushProviders.has(url.hostname) || url.hostname.endsWith(".notify.windows.com")
    || url.hostname.endsWith(".push.apple.com");
  if (!supported || url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return null;
  return { endpoint: url.href, publicKey: keys.p256dh.replace(/=$/, ""), authSecret: keys.auth.replace(/==$/, "") };
}
