import { defaultTreeAdapter as tree, parseFragment, serialize, type DefaultTreeAdapterMap } from "parse5";

type ParentNode = DefaultTreeAdapterMap["parentNode"];
type Element = DefaultTreeAdapterMap["element"];

const htmlNamespace = "http://www.w3.org/1999/xhtml";
const maxSubmissionLength = 100_000;
// A normalized article can grow when entities and allowed attributes are serialized.
const maxStoredLength = 800_000;
const maxNesting = 100;
const allowedTags = new Set([
  "a", "b", "blockquote", "br", "em", "figcaption", "figure", "h2", "h3", "hr",
  "i", "img", "li", "ol", "p", "span", "strong", "u", "ul",
]);
const discardSubtree = new Set([
  "embed", "iframe", "noembed", "noframes", "noscript", "object", "plaintext",
  "script", "style", "template", "textarea", "title", "xmp",
]);

function safeNewsUrl(value: string | undefined, image: boolean) {
  const trimmed = value?.trim();
  if (!trimmed) return null;

  try {
    const mediaPath = "/noticias/media/";
    if (trimmed.startsWith(mediaPath)) {
      const origin = "https://chile3x.invalid";
      const url = new URL(trimmed, origin);
      return url.origin === origin && url.pathname.startsWith(mediaPath) ? trimmed : null;
    }
    const url = new URL(trimmed);
    if (/^https:\/\//i.test(trimmed) && url.protocol === "https:" && url.hostname) return trimmed;
    return !image && (url.protocol === "mailto:" || url.protocol === "tel:") ? trimmed : null;
  } catch {
    return null;
  }
}

function safeAttributes(element: Element) {
  if (element.tagName === "a") {
    const href = safeNewsUrl(element.attrs.find(attribute => attribute.name === "href")?.value, false);
    return href ? [{ name: "href", value: href }, { name: "rel", value: "noreferrer" }] : null;
  }
  if (element.tagName === "img") {
    const src = safeNewsUrl(element.attrs.find(attribute => attribute.name === "src")?.value, true);
    if (!src) return null;
    const alt = element.attrs.find(attribute => attribute.name === "alt")?.value;
    return [
      { name: "src", value: src },
      ...(alt === undefined ? [] : [{ name: "alt", value: alt.slice(0, 160) }]),
      { name: "loading", value: "lazy" },
    ];
  }
  return [];
}

function copyNewsContent(input: ParentNode, output: ParentNode, text: string[], depth: number) {
  if (depth >= maxNesting) return;
  for (const child of input.childNodes) {
    if (tree.isTextNode(child)) {
      tree.insertText(output, child.value);
      text.push(child.value);
      continue;
    }
    if (!tree.isElementNode(child) || child.namespaceURI !== htmlNamespace || discardSubtree.has(child.tagName)) continue;

    const attributes = allowedTags.has(child.tagName) ? safeAttributes(child) : null;
    let target = output;
    if (attributes) {
      const element = tree.createElement(child.tagName, child.namespaceURI, attributes);
      tree.appendChild(output, element);
      target = element;
    }
    copyNewsContent(child, target, text, depth + 1);
  }
}

export function prepareNewsContent(html: string) {
  // Rebuild the allowlisted tree so removing a node cannot create new markup.
  const fragment = tree.createDocumentFragment();
  const text: string[] = [];
  copyNewsContent(parseFragment(html.slice(0, maxStoredLength)), fragment, text, 0);
  return { html: serialize(fragment), text: text.join(" ").replace(/\s+/g, " ").trim() };
}

export function prepareNewsSubmission(html: string) {
  return prepareNewsContent(html.slice(0, maxSubmissionLength));
}
