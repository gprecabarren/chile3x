"use client";

import { useId, useRef, useState } from "react";
import { searchPanelSections, type PanelSearchEntry } from "@/lib/help-search";
import { ActionAnchor, ActionButton } from "./ActionButton";
import { ActionIcon } from "./ActionIcon";
import "./panel-section-search.css";

export type { PanelSearchEntry } from "@/lib/help-search";

export function PanelSectionSearch({ entries }: { entries: readonly PanelSearchEntry[] }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const firstResult = useRef<HTMLAnchorElement>(null);
  const [query, setQuery] = useState("");
  const results = searchPanelSections(entries, query);

  function openSearch() {
    dialog.current?.showModal();
    input.current?.focus();
  }

  function closeSearch() {
    dialog.current?.close();
  }

  return <div className="panel-section-search">
    <ActionButton
      type="button"
      className="button button-outline panel-search-trigger"
      aria-label="Buscar secciones del panel"
      title="Buscar secciones del panel"
      aria-haspopup="dialog"
      aria-controls={id}
      onClick={openSearch}
    >
      <ActionIcon name="search" />
    </ActionButton>
    <dialog
      ref={dialog}
      id={id}
      className="panel-search-dialog"
      aria-labelledby={id + "-title"}
      onClick={event => { if (event.target === event.currentTarget) closeSearch(); }}
      onClose={() => setQuery("")}
      onKeyDown={event => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        closeSearch();
      }}
    >
      <div className="panel-search-content">
        <div className="panel-search-heading">
          <h2 id={id + "-title"}>Buscar en el panel</h2>
          <ActionButton type="button" aria-label="Cerrar búsqueda" className="button button-outline panel-search-close" onClick={closeSearch}>
            <ActionIcon name="close" />
          </ActionButton>
        </div>
        <div role="search" aria-label="Secciones del panel">
          <label className="sr-only" htmlFor={id + "-query"}>Buscar por sección o tarea</label>
          <input
            ref={input}
            id={id + "-query"}
            type="search"
            autoComplete="off"
            maxLength={180}
            placeholder="Ej. Cambiar mi contraseña"
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || !firstResult.current) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                firstResult.current.focus();
              }
              if (event.key === "Enter") {
                event.preventDefault();
                firstResult.current.click();
              }
            }}
          />
        </div>
        {results.length ? <>
          <p className="sr-only" role="status">{results.length === 1 ? "Una sección encontrada" : `${results.length} secciones encontradas`}</p>
          <ul className="panel-search-results" onKeyDown={event => {
            if (event.nativeEvent.isComposing || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
            const links = Array.from(event.currentTarget.querySelectorAll("a"));
            const focused = links.findIndex(link => link === document.activeElement);
            if (focused < 0) return;
            event.preventDefault();
            if (event.key === "ArrowUp") (links[focused - 1] ?? input.current)?.focus();
            else links[focused + 1]?.focus();
          }}>
            {results.map((entry, index) => <li key={entry.href}>
              <ActionAnchor href={entry.href} ref={index === 0 ? firstResult : undefined} onClick={event => {
                if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) closeSearch();
              }}>
                <span>{entry.label}</span><ActionIcon name="next" />
              </ActionAnchor>
            </li>)}
          </ul>
        </> : <p className="panel-search-empty" role="status">No hay secciones que coincidan.</p>}
      </div>
    </dialog>
  </div>;
}
