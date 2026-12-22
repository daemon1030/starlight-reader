import type { PageData, Sentence } from "./types";

export function metadataIds(page: PageData): Set<string> {
  if (page.page !== 1) return new Set();
  const abstract = page.sentences.findIndex(s => s.kind === "heading" && /^(?:abstract|초록|1\s+introduction)$/i.test(s.originalText.trim()));
  if (abstract < 1) return new Set();
  const front = page.sentences.slice(0, abstract);
  if (!front.some(s => /@|\b(?:university|institute|department|laboratory|lab|school)\b/i.test(s.originalText))) return new Set();
  return new Set(front.filter(s => s.kind === "paragraph" || s.kind === "metadata").map(s => s.id));
}

export function originalContent(sentence: Sentence, page?: PageData) {
  return ["reference", "equation", "code", "figure", "metadata"].includes(sentence.kind ?? "") ||
    sentence.confidence === "uncertain" || Boolean(page && metadataIds(page).has(sentence.id)) ||
    /^(?:https?:\/\/\S+|[^\s@]+@[^\s@]+|\{Response\.{3}\}|(?:[\w.-]+:\s*)?[+−-]?\d[\d.,%+−\-\s]*)$/i.test(sentence.originalText.trim());
}
