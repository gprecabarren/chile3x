import Image from "next/image";
import { MOBILE_NOTICE_ICON } from "@/lib/brand-icon-paths";
import type { NotificationBrowser, NotificationPlatform } from "@/lib/notification-device";

type IconName = NotificationBrowser | NotificationPlatform | "app";

export function NotificationPlatformIcon({ name }: { name: IconName }) {
  if (name === "app") {
    return <Image className="notification-platform-icon notification-app-icon" src={MOBILE_NOTICE_ICON} alt="" width={24} height={24} unoptimized />;
  }

  const icon = {
    chrome: <>
      <circle cx="12" cy="12" r="11" fill="#34a853" />
      <path d="M2.5 6.5A11 11 0 0 1 21.5 6.5H12a5.5 5.5 0 0 0-4.76 8.25z" fill="#ea4335" />
      <path d="M21.5 6.5A11 11 0 0 1 12 23l4.76-8.25A5.5 5.5 0 0 0 12 6.5z" fill="#fbbc05" />
      <circle cx="12" cy="12" r="5.4" fill="#fff" /><circle cx="12" cy="12" r="4.5" fill="#4285f4" />
    </>,
    safari: <>
      <circle cx="12" cy="12" r="11" fill="#237ed7" />
      <circle cx="12" cy="12" r="9" fill="none" stroke="#d7f0ff" strokeWidth=".8" strokeDasharray=".5 1.85" />
      <path d="m17.6 6.4-3.9 7.3-3.4-3.4z" fill="#ff5966" />
      <path d="m6.4 17.6 3.9-7.3 3.4 3.4z" fill="#fff" />
    </>,
    edge: <>
      <path d="M21 16.5c-1.4 1.1-3.7 1.8-5.5 1.8-3.7 0-7-2.1-7-5.2-1.8 1.1-2.5 3.7-1.3 6.1 1.2 2.6 3.8 3.9 7 3.5 3.3-.5 5.8-2.7 6.8-6.2Z" fill="#087bd6" />
      <path d="M2 14c0 4.9 4.3 9.2 10.5 8.9-3.1-1-5.5-3.3-5.5-6.3 0-3.8 2.9-6.3 6.4-6.3l.6-4.4C8.1 4.8 2 8.5 2 14Z" fill="#0955b5" />
      <path d="M1.1 13.8A11.1 11.1 0 0 1 12.1 1c6.5 0 10.8 4.6 10.8 9.8 0 2.1-1.6 3.4-3.6 3.4H14c1.7-1.5 2-3.4.6-4.8C11.7 6.6 4.3 7.1 1.1 13.8Z" fill="#2ac5a5" />
    </>,
    firefox: <>
      <circle cx="12.3" cy="12.7" r="9.8" fill="#633ad7" />
      <path d="M5.6 7.4c.8-3.3 4.5-5.6 7.7-5.6-1 1.4-.9 2.8-.3 4.2 4-1.4 8.3 2.3 8.3 6.4-.6-1.5-2-2.6-3.4-2.7.9 1.8.6 3.7-.7 5 .5-1.6.1-3.4-1.4-4.4-1.2-.7-2.7-.7-3.8 0 1 .1 1.5.6 1.8 1.3-.9 1.3-2.5 1.6-3.9 1.1-.3 2.5 1.8 4.5 4.4 4.5 3.6 0 6-2.3 7.4-5.3.1 5.5-4.2 10.6-10.2 10.6-6 0-10.7-4.4-10.7-10.3 0-2.7 1.1-5.1 2.8-6.6.2.8.9 1.5 2 1.8Z" fill="#ff7c29" />
    </>,
    android: <>
      <path d="m6.8 8-2-3m12.4 3 2-3" fill="none" stroke="#70dfab" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M1 18.5a11 11 0 0 1 22 0v1H1z" fill="#70dfab" />
      <circle cx="7.5" cy="14.5" r="1" fill="#142635" /><circle cx="16.5" cy="14.5" r="1" fill="#142635" />
    </>,
    windows: <path fill="#56baff" d="M2 2h9v9H2zm11 0h9v9h-9zM2 13h9v9H2zm11 0h9v9h-9z" />,
    ios: <path fill="currentColor" d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.79 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.53 4.09ZM12.03 7.25C11.88 5.02 13.69 3.18 15.77 3c.29 2.58-2.34 4.5-3.74 4.25Z" />,
    opera: <ellipse cx="12" cy="12" rx="8" ry="9.6" fill="none" stroke="#ff506b" strokeWidth="4" />,
    samsung: <>
      <circle cx="12" cy="12" r="8" fill="#805aeb" />
      <ellipse cx="12" cy="12" rx="11" ry="4.4" fill="none" stroke="#dbcaff" strokeWidth="1.6" transform="rotate(-30 12 12)" />
    </>,
  };
  const globe = <path d="M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c-4.3 4.8-4.3 15.2 0 20 4.3-4.8 4.3-15.2 0-20Z" fill="none" stroke="currentColor" strokeWidth="1.5" />;
  const computer = <path d="M3 4h18v13H3zM8 21h8m-4-4v4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />;
  const artwork = name === "macos" ? icon.ios : name === "chromeos" || name === "linux" ? computer : name === "other" ? globe : icon[name];

  return <svg className="notification-platform-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="24" height="24">
    {artwork}
  </svg>;
}
