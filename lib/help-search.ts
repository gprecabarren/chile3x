import type { HelpProfile, HelpSearchResult, HelpTopic } from "./help-types";

export const HELP_QUERY_LIMIT = 500;
const stopWords = new Set("como que cual donde cuando cuanto cuantos puedo puede puedes podrias quiero necesito para por con del de el la las los un una uno unos unas y o es son mi mis me se en al a le lo si hay hacer tengo estar saber saberlo ahora porfavor favor hola todos todas ver veo".split(" "));
const panelFiller = new Set("no esta esto eso debo deberia podria pueda dentro desde hacia ubico encontrar busco llego nada".split(" "));
const synonyms: Record<string, string> = { fotos: "foto", fotografia: "foto", fotografias: "foto", imagen: "foto", imagenes: "foto", videos: "video", editar: "cambiar", modificar: "cambiar", reemplazar: "cambiar", subo: "subir", sube: "subir", subirla: "subir", cargar: "subir", agregar: "subir", contrasena: "clave", password: "clave", comentarios: "comentario", resena: "comentario", resenas: "comentario", historias: "historia", estados: "estado", mensajes: "mensaje", anuncios: "anuncio", perfil: "anuncio", perfiles: "anuncio", aprobacion: "aprobar", aceptar: "aprobar", aceptacion: "aprobar", correo: "email", borrar: "eliminar", quitar: "eliminar", fallo: "error", falla: "error", problema: "error", problemas: "error", whatsapp: "whatsapp" };
const conjugations: Record<string, string> = { cambio: "cambiar", cambia: "cambiar", cambiarla: "cambiar", edito: "cambiar", edita: "cambiar", apruebo: "aprobar", aprueba: "aprobar", acepto: "aprobar", publico: "publicar", publica: "publicar", elimino: "eliminar", elimina: "eliminar", x: "twitter" };

export function normalizeHelpQuery(value: string) {
  return value.slice(0, HELP_QUERY_LIMIT).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function terms(value: string) {
  return [...new Set(normalizeHelpQuery(value).split(" ").filter(term => (term.length > 1 || term === "x") && !stopWords.has(term)).map(term => synonyms[term] ?? conjugations[term] ?? term))];
}

function oneEditApart(first: string, second: string) {
  if (first === second || Math.min(first.length, second.length) < 5 || Math.abs(first.length - second.length) > 1) return false;
  const [shorter, longer] = first.length <= second.length ? [first, second] : [second, first];
  let index = 0;
  while (index < shorter.length && shorter[index] === longer[index]) index++;
  if (shorter.length !== longer.length) return shorter.slice(index) === longer.slice(index + 1);
  return shorter.slice(index + 1) === longer.slice(index + 1)
    || (shorter[index] === longer[index + 1] && shorter[index + 1] === longer[index]
      && shorter.slice(index + 2) === longer.slice(index + 2));
}

function closeTerm(query: string, term: string) {
  return (query.length >= 4 && term.startsWith(query)) || oneEditApart(query, term);
}

export type PanelSearchEntry = {
  href: string;
  label: string;
  keywords?: readonly string[];
};

export function searchPanelSections(entries: readonly PanelSearchEntry[], question: string) {
  if (!question.trim()) return entries;
  const normalized = normalizeHelpQuery(question);
  if (!normalized) return [];
  const query = terms(question).filter(word => !panelFiller.has(word));
  return entries.flatMap(entry => {
    const label = normalizeHelpQuery(entry.label);
    const keywords = (entry.keywords ?? []).map(normalizeHelpQuery);
    if (label === normalized) return [{ entry, rank: 0, score: 0 }];
    if (label.startsWith(normalized)) return [{ entry, rank: 1, score: 0 }];
    if (label.includes(normalized) && normalized.length >= 3) return [{ entry, rank: 2, score: 0 }];
    if (keywords.includes(normalized)) return [{ entry, rank: 3, score: 0 }];
    if (!query.length) return [];

    const labelTerms = terms(entry.label);
    const keywordTerms = terms((entry.keywords ?? []).join(" "));
    const candidate = [...labelTerms, ...keywordTerms];
    let score = 0, matched = 0, direct = 0;
    for (const word of query) {
      if (labelTerms.includes(word)) { score += 5; direct++; }
      else if (keywordTerms.includes(word)) { score += 3; direct++; }
      else if (candidate.some(term => closeTerm(word, term))) score += 1;
      else continue;
      matched++;
    }
    if (direct === query.length) return [{ entry, rank: 4, score }];
    if (matched && (matched === query.length || (direct > 0 && matched >= 2 && matched / query.length >= 0.55))) {
      return [{ entry, rank: 5, score }];
    }
    return [];
  }).sort((first, second) => first.rank - second.rank || second.score - first.score).map(({ entry }) => entry);
}

export function searchHelpTopics(topics: HelpTopic[], question: string, limit = 6): HelpSearchResult[] {
  const query = terms(question);
  if (!query.length) return [];
  const results: HelpSearchResult[] = [];
  for (const topic of topics) {
    const title = terms(topic.title), aliases = terms(topic.aliases.join(" ")), content = terms(`${topic.summary} ${topic.steps.join(" ")}`);
    const matches = query.filter(term => title.includes(term) || aliases.includes(term) || content.includes(term));
    const coverage = matches.length / query.length;
    // Prefer an operational alias, not an incidental word buried in instructions.
    const exact = topic.aliases.some(alias => {
      const phrase = terms(alias);
      const singleKeyword = query.length === 1 && normalizeHelpQuery(alias).split(" ").length === 1;
      return (phrase.length >= 2 || singleKeyword) && phrase.length > 0 && phrase.every(term => query.includes(term));
    });
    const score = (exact ? 45 : 0) + query.reduce((sum, term) => sum + (title.includes(term) ? 10 : aliases.includes(term) ? 7 : content.includes(term) ? 1 : 0), 0) + coverage * 8 - (query.length - matches.length) * 8;
    if ((coverage >= 0.5 || exact) && score >= 9) {
      results.push({ topic, score, coverage, exact });
      continue;
    }
    // Keep spelling suggestions below guides with a direct match.
    const keyTerms = [...title, ...aliases];
    const related = query.filter(term => keyTerms.some(key => closeTerm(term, key)));
    if (related.length && related.length / query.length >= 0.65) {
      results.push({ topic, score: 2 + 6 * related.length / query.length, coverage, exact: false });
    }
  }
  return results.sort((a, b) => b.score - a.score || a.topic.id.localeCompare(b.topic.id)).slice(0, Math.max(1, Math.min(20, limit)));
}

export function helpAnswer(topics: HelpTopic[], question: string) {
  if (/^(hola|buenas|buenos dias|buenas tardes|buenas noches|gracias)$/.test(normalizeHelpQuery(question))) {
    const introduction = topics.find(topic => topic.id === "general-help");
    if (introduction) return { kind: "answer" as const, topics: [introduction] };
  }
  const results = searchHelpTopics(topics, question, 3);
  if (!results.length) return { kind: "fallback" as const, topics: [] as HelpTopic[] };
  const [first, second] = results;
  if (first.score >= 9 && (first.exact || first.coverage >= 0.75) && (!second || first.score >= second.score * 1.2)) return { kind: "answer" as const, topics: [first.topic] };
  return { kind: "choices" as const, topics: results.map(result => result.topic) };
}

export function helpTopicLink(topic: HelpTopic, profile: HelpProfile | undefined) {
  if (!profile || topic.audience !== "account" || !topic.link.target) return topic.link.href;
  const root = `/mi-cuenta/${encodeURIComponent(profile.id)}`;
  const targets = { edit: `${root}/editar`, media: `${root}/editar#fotos-y-videos`, documents: `${root}/editar#documentos-privados`, stories: `${root}/historias`, stats: `${root}/estadisticas`, preview: profile.publicPath };
  return targets[topic.link.target];
}

export function sensitiveHelpQuery(value: string) {
  return /[^\s@]+@[^\s@]+\.[^\s@]+|\b\d{8,}\b|(?:clave|contrasena|contraseña|password)\s*(?:es\s+|[:=]\s*)\S+/i.test(value);
}
