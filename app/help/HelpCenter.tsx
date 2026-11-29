"use client";

import { ActionButton } from "@/app/ActionButton";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "@/app/NavigationLink";
import { helpAnswer, helpTopicLink, HELP_QUERY_LIMIT, searchHelpTopics, sensitiveHelpQuery } from "@/lib/help-search";
import { HELP_BETA_NOTICE, type HelpAudience, type HelpProfile, type HelpTopic } from "@/lib/help-types";
import type { PublicWhatsappContact } from "@/lib/portal-whatsapp";
import "./help-center.css";

type Turn = { id: number; question: string; answer: ReturnType<typeof helpAnswer>; feedback?: "yes" | "no" };
type HelpShortcut = { href: string; label: string };
type Props = {
  audience: HelpAudience;
  topics: HelpTopic[];
  contacts: PublicWhatsappContact[];
  profiles?: HelpProfile[];
  shortcuts?: HelpShortcut[];
};

const NO_PROFILES: HelpProfile[] = [];
const GUIDE_BATCH = 12;

function GuideContent({ topic, profile }: { topic: HelpTopic; profile?: HelpProfile }) {
  return <>
    <h3>{topic.title}</h3>
    <p>{topic.summary}</p>
    <ol>{topic.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
    <Link className="button button-outline help-action-link" href={helpTopicLink(topic, profile)}>{topic.link.label} <span aria-hidden="true">→</span></Link>
    {profile && topic.audience === "account" && topic.link.target && <p className="help-source">Este enlace abre el anuncio «{profile.name}».</p>}
  </>;
}

export function HelpCenter({ audience, topics, contacts, profiles = NO_PROFILES, shortcuts = [] }: Props) {
  const [mode, setMode] = useState<"chat" | "guides">("chat");
  const [question, setQuestion] = useState("");
  const [guideQuery, setGuideQuery] = useState("");
  const [category, setCategory] = useState("");
  const [guideLimit, setGuideLimit] = useState(GUIDE_BATCH);
  const [selectedGuide, setSelectedGuide] = useState<HelpTopic>();
  const [profileId, setProfileId] = useState(() => profiles.length === 1 ? profiles[0].id : "");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [warning, setWarning] = useState("");
  const counter = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const guideHeading = useRef<HTMLHeadingElement>(null);
  const guideCard = useRef<HTMLElement>(null);
  const guideOpener = useRef<HTMLButtonElement>(null);
  const guideGrid = useRef<HTMLDivElement>(null);
  const firstNewGuide = useRef<number | undefined>(undefined);
  const browsing = mode === "guides";
  const lastTurnId = turns.at(-1)?.id;
  const query = browsing ? guideQuery : question;
  const selectedProfile = profiles.find(profile => profile.id === profileId);
  const categories = [...new Set(topics.map(topic => topic.category))];
  const visibleTopics = browsing && category ? topics.filter(topic => topic.category === category) : topics;
  const hasQuery = Boolean(query.trim());
  const hasSafeQuery = hasQuery && !sensitiveHelpQuery(query);
  const results = hasSafeQuery
    ? searchHelpTopics(visibleTopics, query, browsing ? 20 : 4).map(result => result.topic)
    : browsing && !hasQuery ? visibleTopics : [];
  const examples = audience === "account"
    ? ["¿Cómo cambio una foto?", "No puedo subir un video", "¿Dónde veo mis comentarios?"]
    : ["¿Cómo edito un anuncio?", "¿Cómo apruebo todas las fotos?", "¿Cómo publico una historia?"];

  useEffect(() => {
    const container = log.current;
    const last = container?.querySelector<HTMLElement>(".help-chat-turn:last-child");
    if (!container || !last) return;
    container.scrollTop += last.getBoundingClientRect().top - container.getBoundingClientRect().top;
    last.querySelector<HTMLElement>(".help-answer")?.focus({ preventScroll: true });
    container.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [lastTurnId]);

  useEffect(() => {
    if (!browsing || !selectedGuide) return;
    guideCard.current?.focus({ preventScroll: true });
    guideCard.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [browsing, selectedGuide]);

  useEffect(() => {
    if (firstNewGuide.current === undefined) return;
    guideGrid.current?.querySelectorAll("button")[firstNewGuide.current]?.focus();
    firstNewGuide.current = undefined;
  }, [guideLimit]);

  function ask(value: string, topic?: HelpTopic) {
    const text = value.trim().slice(0, HELP_QUERY_LIMIT);
    if (!text) return;
    if (!topic && sensitiveHelpQuery(text)) {
      setWarning("Reformula la pregunta sin correos, teléfonos, claves ni códigos.");
      return;
    }
    const answer = topic ? { kind: "answer" as const, topics: [topic] } : helpAnswer(topics, text);
    const turn = { id: ++counter.current, question: text, answer };
    input.current?.blur();
    setTurns(current => [...current, turn].slice(-8));
    setQuestion("");
    setWarning("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!browsing) {
      ask(question);
      return;
    }
    if (!hasSafeQuery) {
      if (hasQuery) setWarning("Reformula la búsqueda sin correos, teléfonos, claves ni códigos.");
      return;
    }
    input.current?.blur();
    guideHeading.current?.focus();
  }

  function feedback(id: number, value: "yes" | "no") {
    setTurns(current => current.map(turn => turn.id === id ? { ...turn, feedback: value } : turn));
  }

  function selectMode(nextMode: typeof mode) {
    setMode(nextMode);
    setWarning("");
  }

  const supportLinks = <div className="help-support-links">
    {contacts.map(contact => <a key={contact.id} href={contact.href} target="_blank" rel="noopener noreferrer">WhatsApp · {contact.label}</a>)}
    <Link href="/contacto">Otros canales de contacto</Link>
  </div>;

  return <section className="help-center" aria-label="Johnny Sins, centro de ayuda beta">
    <header className="help-header">
      <span className="help-avatar">
        {/* Licensed local portrait with credits below. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/help/johnny-sins.jpg" width="342" height="459" alt="" />
      </span>
      <div><p>BOT DE AYUDA DE CHILE3X <span className="help-beta">BETA</span></p><h2>Johnny Sins</h2><span>Pregunta por una tarea o abre una guía de tu panel.</span></div>
    </header>
    <div className="help-toolbar">
      <nav aria-label="Modo del centro de ayuda">
        <ActionButton className="button button-outline" type="button" aria-pressed={!browsing} onClick={() => selectMode("chat")}>Preguntar</ActionButton>
        <ActionButton className="button button-outline" type="button" aria-pressed={browsing} onClick={() => selectMode("guides")}>Explorar guías</ActionButton>
      </nav>
      {!browsing && turns.length > 0 && <ActionButton className="button button-outline help-reset" type="button" onClick={() => {
        setTurns([]); setQuestion(""); setWarning(""); input.current?.focus({ preventScroll: true });
      }}>Nueva conversación</ActionButton>}
    </div>
    <form className="help-search-form" onSubmit={submit} role="search">
      <label htmlFor="help-question">{browsing ? "Buscar en las guías" : "Pregunta o busca una tarea"}</label>
      <div>
        <input id="help-question" type="search" ref={input} value={query} onChange={event => {
          if (browsing) {
            setGuideQuery(event.target.value);
            setGuideLimit(GUIDE_BATCH);
            setSelectedGuide(undefined);
          } else setQuestion(event.target.value);
          setWarning("");
        }} maxLength={HELP_QUERY_LIMIT} autoComplete="off" placeholder={browsing ? "Ej. Cambiar una foto" : "Ej. ¿Cómo cambio una foto?"} aria-describedby="help-query-privacy" />
        <ActionButton className="button button-primary" type="submit" disabled={!hasQuery}>{browsing ? "Buscar" : "Preguntar"}</ActionButton>
      </div>
      <small id="help-query-privacy">La consulta se procesa en este navegador. Evita escribir datos personales, claves o códigos.</small>
    </form>
    {warning && <p className="help-input-warning" role="alert">{warning}</p>}
    {!browsing && !turns.length && !question.trim() && <div className="help-examples" aria-label="Preguntas de ejemplo">
      {examples.map(example => <ActionButton className="button button-outline" type="button" key={example} onClick={() => ask(example)}>{example}</ActionButton>)}
    </div>}
    {profiles.length > 0 && <label className="help-profile-selector">Anuncio para los enlaces de las guías
      <select value={profileId} onChange={event => setProfileId(event.target.value)}>
        <option value="">Mis anuncios (elegir después)</option>
        {profiles.map(profile => <option value={profile.id} key={profile.id}>{profile.name}</option>)}
      </select>
    </label>}
    {!browsing && hasSafeQuery && results.length > 0 && <section className="help-chat-matches" aria-label="Guías relacionadas">
      <h3>Guías relacionadas</h3>
      <div className="help-choices">{results.map(topic => <ActionButton className="button button-outline" type="button" key={topic.id} onClick={() => ask(topic.title, topic)}>{topic.title}</ActionButton>)}</div>
    </section>}
    {!browsing && turns.length > 0 && <div className="help-chat-log" ref={log} role="log" aria-label="Conversación de ayuda" aria-live="polite" aria-relevant="additions">
      {turns.map(turn => <div className="help-chat-turn" key={turn.id}>
        <div className="help-question"><span>Tú</span><p>{turn.question}</p></div>
        <article className="help-answer" tabIndex={-1}>
          <strong>Johnny Sins · Bot de ayuda beta</strong>
          {turn.answer.kind === "answer" ? turn.answer.topics.map(topic => <GuideContent key={topic.id} topic={topic} profile={selectedProfile} />) : turn.answer.kind === "choices" ? <>
            <h3>Encontré varias posibilidades</h3><p>Elige la guía que se parezca a tu caso.</p>
            <div className="help-choices">{turn.answer.topics.map(topic => <ActionButton className="button button-outline" type="button" key={topic.id} onClick={() => ask(topic.title, topic)}>{topic.title}</ActionButton>)}</div>
          </> : <>
            <h3>No encontré una guía para esa pregunta</h3><p>Prueba con una tarea concreta, como «cambiar una foto», o explora las categorías.</p>
            <ActionButton className="button button-outline" type="button" onClick={() => selectMode("guides")}>Explorar guías</ActionButton>
          </>}
          {turn.answer.kind === "answer" && <div className="help-feedback">
            <span>¿Te sirvió?</span>
            <ActionButton className="button button-outline" type="button" aria-pressed={turn.feedback === "yes"} onClick={() => feedback(turn.id, "yes")}>Sí</ActionButton>
            <ActionButton className="button button-outline" type="button" aria-pressed={turn.feedback === "no"} onClick={() => feedback(turn.id, "no")}>Necesito ayuda</ActionButton>
          </div>}
          {turn.feedback === "yes" && <p className="help-feedback-note" role="status">Gracias. Tu valoración queda en esta visita.</p>}
          {turn.feedback === "no" && <div className="help-feedback-note"><p role="status">Puedes explicar tu caso al equipo. La conversación permanece en tu navegador.</p>{supportLinks}</div>}
        </article>
      </div>)}
    </div>}
    {browsing && <section className="help-guide-results" aria-labelledby="help-guide-heading">
      <div className="help-guide-filter">
        <h3 id="help-guide-heading" tabIndex={-1} ref={guideHeading}>Guías disponibles</h3>
        <label>Categoría <select value={category} onChange={event => {
          setCategory(event.target.value); setGuideLimit(GUIDE_BATCH); setSelectedGuide(undefined);
        }}>
          <option value="">Todas</option>
          {categories.map(item => <option key={item}>{item}</option>)}
        </select></label>
      </div>
      <p className="help-guide-count" role="status">{results.length === 1 ? "1 guía" : `${results.length} guías`}</p>
      {selectedGuide && <article className="help-answer help-selected-guide" ref={guideCard} tabIndex={-1}>
        <GuideContent topic={selectedGuide} profile={selectedProfile} />
        <ActionButton className="button button-outline help-guide-close" type="button" onClick={() => {
          setSelectedGuide(undefined);
          guideOpener.current?.focus();
        }}>Cerrar guía</ActionButton>
      </article>}
      {results.length ? <>
        <div className="help-guide-grid" ref={guideGrid}>{results.slice(0, guideLimit).map(topic => <ActionButton className="button button-outline" type="button" key={topic.id} aria-label={`Abrir guía: ${topic.title}`} aria-expanded={selectedGuide?.id === topic.id} onClick={event => {
          guideOpener.current = event.currentTarget;
          setSelectedGuide(topic);
        }}>
          <small>{topic.category}</small><strong>{topic.title}</strong><span>{topic.summary}</span>
        </ActionButton>)}</div>
        {results.length > guideLimit && <ActionButton className="button button-outline help-more-guides" type="button" onClick={() => {
          firstNewGuide.current = guideLimit;
          setGuideLimit(limit => limit + GUIDE_BATCH);
        }}>Mostrar más guías</ActionButton>}
      </> : <p>{hasQuery && !hasSafeQuery ? "Busca sin datos personales." : "Prueba otra palabra o categoría."}</p>}
    </section>}
    {shortcuts.length > 0 && <nav className="help-shortcuts" aria-label="Atajos del panel">
      <h3>Atajos del panel</h3>
      <div>{shortcuts.map(shortcut => <Link className="button button-outline" href={shortcut.href} key={shortcut.href}>{shortcut.label}</Link>)}</div>
    </nav>}
    <aside className="help-human-support" aria-label="Soporte humano">
      <h3>Contactar al equipo</h3>
      <p>{HELP_BETA_NOTICE}</p>
      {supportLinks}
    </aside>
    <footer className="help-footer">
      <span>La ayuda usa guías revisadas, no es IA generativa y solo orienta.</span>
      <details><summary>Créditos de imagen</summary><span>Foto de Johnny Sins · <a href="https://commons.wikimedia.org/wiki/File:Guy,_Ava_Lauren_at_XRCO_Awards_2007_1_(cropped).jpg" target="_blank" rel="noopener noreferrer">Luke Ford, recorte de Wikimedia Commons</a> · <a href="https://creativecommons.org/licenses/by-sa/2.5/" target="_blank" rel="noopener noreferrer">CC BY-SA 2.5</a>.</span></details>
    </footer>
  </section>;
}
