"use client";

import { useEffect, useRef, useState } from "react";
import { ActionButton } from "@/app/ActionButton";
import "./site-announcement.css";

export function PublicSiteAnnouncement({ message }: { message: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const moving = seconds > 0 && !paused;

  useEffect(() => {
    const container = strip.current;
    const text = measure.current;
    if (!container || !text) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    function update() {
      if (!container || !text) return;
      const { paddingLeft, paddingRight } = getComputedStyle(container);
      const width = container.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
      const textWidth = text.getBoundingClientRect().width;
      setSeconds(!preference.matches && textWidth > width ? Math.max(12, Math.ceil(textWidth / 42)) : 0);
    }
    const observer = new ResizeObserver(update);
    observer.observe(container);
    observer.observe(text);
    preference.addEventListener("change", update);
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", update);
    };
  }, []);

  return <div className="site-announcement" role="region" aria-label="Aviso del sitio" ref={strip}>
    <div className="site-announcement-viewport">
      <span className="site-announcement-measure" aria-hidden="true" ref={measure}>{message}</span>
      <div className={moving ? "site-announcement-track is-moving" : "site-announcement-track"} style={moving ? { animationDuration: `${seconds}s` } : undefined}>
        <span>{message}</span>
        {moving && <span className="site-announcement-copy" aria-hidden="true">{message}</span>}
      </div>
    </div>
    {seconds > 0 && <ActionButton type="button" className="button button-outline site-announcement-motion"
      aria-label={moving ? "Pausar el movimiento del aviso" : "Reanudar el movimiento del aviso"}
      onClick={() => setPaused(value => !value)}>
      <span className={moving ? "site-announcement-pause" : "site-announcement-play"} aria-hidden="true" />
    </ActionButton>}
  </div>;
}
