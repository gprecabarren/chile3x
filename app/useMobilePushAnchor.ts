"use client";

import { useEffect } from "react";

export function useMobilePushAnchor() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const anchor = url.hash.slice(1);
    if (url.searchParams.get("desde_aviso") !== "1" || !/^[a-z0-9][a-z0-9_-]{0,159}$/i.test(anchor)) return;
    // The browser can attempt the fragment before the panel finishes rendering.
    let frame = 0;
    const showTarget = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (location.href !== url.href) return;
        document.getElementById(anchor)?.scrollIntoView({ block: "start", behavior: "instant" });
      });
    };
    showTarget();
    if (document.readyState !== "complete") window.addEventListener("load", showTarget, { once: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("load", showTarget);
    };
  }, []);
}
