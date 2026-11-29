"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ActionButton } from "@/app/ActionButton";
import type { SiteAnnouncementSpeed } from "@/lib/site-announcement";
import "./site-announcement.css";

export function PublicSiteAnnouncement({ message, speed }: { message: string; speed: SiteAnnouncementSpeed }) {
  const content = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const [textWidth, setTextWidth] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const canExpand = textWidth > 0;
  const moving = canExpand && !expanded;

  useEffect(() => {
    const container = content.current;
    const text = measure.current;
    if (!container || !text) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      const width = container.getBoundingClientRect().width;
      const textWidth = text.getBoundingClientRect().width;
      setTextWidth(!preference.matches && textWidth > width + 0.5 ? textWidth : 0);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    observer.observe(text);
    preference.addEventListener("change", update);
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", update);
    };
  }, []);

  const track = <span className={moving ? "site-announcement-track is-moving" : "site-announcement-track"}
    aria-hidden={canExpand || undefined} style={moving ? { "--site-announcement-text-width": textWidth } as CSSProperties : undefined}>
    <span>{message}</span>
    {moving && <span className="site-announcement-copy" aria-hidden="true">{message}</span>}
  </span>;

  return <div className="site-announcement" role="region" aria-label="Aviso del sitio" data-speed={speed}
    style={{ "--site-announcement-speed": speed } as CSSProperties} ref={content}>
    <span className="site-announcement-measure-frame" aria-hidden="true">
      <span className="site-announcement-measure" ref={measure}>{message}</span>
    </span>
    {canExpand
      ? <ActionButton type="button" className="button site-announcement-viewport" aria-expanded={expanded}
        aria-label={message} title={expanded ? "Volver a desplazar el aviso" : "Ver aviso completo"}
        onClick={() => setExpanded(value => !value)}>{track}</ActionButton>
      : <span className="site-announcement-viewport">{track}</span>}
  </div>;
}
