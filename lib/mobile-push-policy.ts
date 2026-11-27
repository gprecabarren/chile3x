import { MOBILE_PUSH_MESSAGES } from "./mobile-push-options";
import { MOBILE_NOTICE_ICON } from "./brand-icon-paths";
import { mobilePushBody, type MobilePushDetail } from "./mobile-push-copy";
import { legacyMobilePushPath, mobilePushOpenPath } from "./mobile-push-destination";

export { MOBILE_PUSH_MESSAGES };

export function mobilePushPayload(kind: string, origin: string, detail?: MobilePushDetail, revision?: string) {
  const body = mobilePushBody(kind, detail);
  const destination = mobilePushOpenPath(kind, detail?.context);
  const url = legacyMobilePushPath(destination);
  const tag = revision && /^[a-f0-9]{32}$/.test(revision) ? revision : kind;
  return {
    body, url, kind, tag, destination,
    web_push: 8030,
    notification: {
      title: "Chile3X", body, navigate: new URL(destination, origin).href,
      icon: new URL(MOBILE_NOTICE_ICON, origin).href, tag, data: { url: destination },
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
