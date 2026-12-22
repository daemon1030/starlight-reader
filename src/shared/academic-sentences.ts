import type { PageData } from "./types";
import { metadataIds } from "./original-content";

const mathOrCode = /```[\s\S]*?```|`[^`\n]+`|\$\$[\s\S]*?\$\$|\$(?:\\.|[^$\n])+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g;
const abbreviation = /\b(?:Mr|Mrs|Ms|Dr|Prof|Fig|Figs|Eq|Eqs|Sec|Secs|Tab|Tabs|et al|e\.g|i\.e|vs|No|Vol)\.\s*$/i;
function cleanCallouts(text: string) {
  return text.replace(/(?<=[.!?])[¹²³⁴⁵⁶⁷⁸⁹⁰]+/gu, "")
    .replace(/(?<=[\p{L}]{3})[¹²³⁴⁵⁶⁷⁸⁹⁰]+(?=[\s.,;:)])/gu, "")
    .replace(/^[¹²³⁴⁵⁶⁷⁸⁹⁰*†‡˚]+\s+(?=[A-Z])/gm, "");
}
export function academicSentences(page: PageData): PageData {
  const metadata = metadataIds(page);
  if (page.sentences.some(s => metadata.has(s.id) && s.kind !== "metadata")) {
    page = { ...page, sentences: page.sentences.map(s => metadata.has(s.id) ? { ...s, kind: "metadata" } : s) };
  }
  if (!page.layoutVersion || page.sentenceVersion === 1) return page;
  const sentences = page.sentences.flatMap((sentence) => {
    if (!["paragraph", "metadata"].includes(sentence.kind ?? "") || sentence.confidence === "uncertain") return [sentence];
    // Mask formulas/code before cleanup and segmentation: x², decimals and LaTeX remain exact.
    const spans: string[] = [];
    let tag = "SLSPAN";
    while (sentence.originalText.includes(tag)) tag += "X";
    let masked = sentence.originalText.replace(mathOrCode, (value) => {
      spans.push(value); return `${tag}${spans.length - 1}TOKEN`;
    });
    masked = cleanCallouts(masked);
    if (/@/.test(masked)) masked = masked.replace(/(?<=[\p{L}])[\*†‡˚]+(?=[,\s]|$)/gu, "");
    const restore = (text: string) => text.replace(new RegExp(`${tag}(\\d+)TOKEN`, "g"), (_, i) => spans[Number(i)]);
    if (sentence.kind === "metadata") return [{ ...sentence, originalText: restore(masked.trim()) }];
    const parts: string[] = [];
    let pending = "";
    for (const segment of new Intl.Segmenter("en", { granularity: "sentence" }).segment(masked)) {
      pending += segment.segment;
      if (abbreviation.test(pending)) continue;
      parts.push(restore(pending.trim())); pending = "";
    }
    if (pending.trim()) parts.push(restore(pending.trim()));
    return parts.filter(Boolean).map((originalText, i) => ({
      ...sentence, id: i ? `${sentence.id}:sentence:${i}` : sentence.id, originalText,
    }));
  });
  const paragraphs = new Map<string, string[]>();
  for (const s of sentences) if (s.kind !== "figure") {
    const group = paragraphs.get(s.paragraphId) ?? [];
    group.push(s.originalText); paragraphs.set(s.paragraphId, group);
  }
  return { ...page, sentences, sentenceVersion: 1, text: [...paragraphs.values()].map((p) => p.join(" ")).join("\n\n") };
}
