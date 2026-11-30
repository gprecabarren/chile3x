import assert from "node:assert/strict";
import test from "node:test";
import { describeNotificationDevice, notificationPlatform } from "../lib/notification-device.ts";

test("recognizes the installed Apple mobile environment even when it omits Safari or uses a desktop iPad user agent", () => {
  assert.equal(notificationPlatform({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0) Mobile/15E148" }), "ios");
  const iPad = {
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/26.0 Safari/605.1.15",
    platform: "MacIntel",
    maxTouchPoints: 5,
  };
  assert.equal(describeNotificationDevice(iPad).platform, "ios");
  assert.equal(describeNotificationDevice(iPad).browser, "safari");
  assert.equal(notificationPlatform({ ...iPad, maxTouchPoints: 0 }), "macos");
});

test("distinguishes Windows desktop from Android, Windows Phone and ChromeOS", () => {
  assert.equal(notificationPlatform({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }), "windows");
  assert.equal(notificationPlatform({ userAgent: "Mozilla/5.0 (Windows Phone 10.0; Android 6.0.1)" }), "other");
  assert.equal(notificationPlatform({ userAgent: "Mozilla/5.0 (Linux; Android 16)" }), "android");
  assert.equal(notificationPlatform({ userAgent: "Mozilla/5.0 (X11; CrOS x86_64)" }), "chromeos");
  assert.equal(notificationPlatform({ userAgent: "" }), "other");
});

test("uses the actual browser brand before shared Chrome or Safari engine markers", () => {
  const detect = userAgent => describeNotificationDevice({ userAgent }).browser;
  assert.equal(detect("Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0"), "edge");
  assert.equal(detect("Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0"), "edge");
  assert.equal(detect("CriOS/143.1 Mobile/15E148 Safari/604.1"), "chrome");
  assert.equal(detect("FxiOS/140.1 Mobile/15E148 Safari/604.1"), "firefox");
  assert.equal(detect("Chrome/143.0.0.0 Mobile Safari/537.36 SamsungBrowser/29.0"), "samsung");
  assert.equal(detect("Chrome/143.0.0.0 Safari/537.36 OPR/124.0.0.0"), "opera");
  assert.equal(detect("Mobile/15E148"), "other");
});
