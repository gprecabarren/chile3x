const platformLabels = {
  ios: "iPhone y iPad",
  android: "Android",
  windows: "Windows",
  macos: "macOS",
  chromeos: "ChromeOS",
  linux: "Linux",
  other: "",
} as const;

const browserLabels = {
  chrome: "Chrome",
  edge: "Microsoft Edge",
  safari: "Safari",
  firefox: "Firefox",
  samsung: "Samsung Internet",
  opera: "Opera",
  other: "Navegador web",
} as const;

export type NotificationPlatform = keyof typeof platformLabels;
export type NotificationBrowser = keyof typeof browserLabels;

type BrowserInfo = { userAgent: string; platform?: string; maxTouchPoints?: number };

export function notificationPlatform({ userAgent, platform, maxTouchPoints = 0 }: BrowserInfo): NotificationPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)) return "ios";
  if (/Windows Phone/i.test(userAgent)) return "other";
  if (/Android/i.test(userAgent)) return "android";
  if (/Windows NT/i.test(userAgent) || /^Win/i.test(platform ?? "")) return "windows";
  if (/CrOS/i.test(userAgent)) return "chromeos";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return "macos";
  if (/Linux/i.test(userAgent)) return "linux";
  return "other";
}

function notificationBrowser(userAgent: string): NotificationBrowser {
  if (/(Edg|EdgA|EdgiOS|Edge)\//i.test(userAgent)) return "edge";
  if (/(OPR|Opera|OPiOS)\//i.test(userAgent)) return "opera";
  if (/SamsungBrowser\//i.test(userAgent)) return "samsung";
  if (/(Firefox|FxiOS)\//i.test(userAgent)) return "firefox";
  if (/(Chrome|CriOS|Chromium)\//i.test(userAgent)) return "chrome";
  if (/Version\/[\d.]+.*Safari\//i.test(userAgent)) return "safari";
  return "other";
}

export function describeNotificationDevice(info: BrowserInfo) {
  const platform = notificationPlatform(info);
  const browser = notificationBrowser(info.userAgent);
  return { platform, browser, platformLabel: platformLabels[platform], browserLabel: browserLabels[browser] };
}

export type NotificationDevice = ReturnType<typeof describeNotificationDevice> & { installed: boolean };
