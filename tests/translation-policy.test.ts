import { describe, expect, it } from "vitest";
import type { PageData, Sentence, TranslationGuide } from "../src/shared/types";
import { glossaryRules, keepOriginal, prepareSentence } from "../src/main/translation-policy";
import { normalizeMathMarkdown, validMathMarkdown } from "../src/shared/math-markdown";
const sentence = (id: string, originalText: string, kind: Sentence["kind"] = "paragraph"): Sentence => ({
  id, documentId: "paper", paragraphId: id, originalText, kind, regions: [],
});
const page = (number: number, sentences: Sentence[]): PageData => ({ page: number, sentences, text: sentences.map(s=>s.originalText).join(" ") });
const guide: TranslationGuide = { summary: "VLM의 아첨", preserve: ["LLaVA-1.5", "MM-SY", "DPO"], terms: [
  { source: "sycophancy", korean: "아첨 성향", mode: "bilingual" },
  { source: "DPO", korean: "직접 선호도 최적화", mode: "bilingual" },
] };

describe("academic mixed translation policy", () => {
  it("defines terms bilingually at their first occurrence and keeps names exact", () => {
    const p = page(1, [sentence("first", "DPO reduces sycophancy in LLaVA-1.5 by 5% on MM-SY.")]);
    const prepared = prepareSentence(p.sentences[0], p, [p], guide, "");
    expect(prepared.protected.map(p=>p.rendered)).toContain("직접 선호도 최적화(DPO)");
    expect(prepared.protected.map(p=>p.rendered)).toContain("아첨 성향(sycophancy)");
    expect(prepared.protected.map(p=>p.rendered)).toEqual(expect.arrayContaining(["LLaVA-1.5", "MM-SY", "5%"]));
    expect(prepared.decode(prepared.text)).toContain("직접 선호도 최적화(DPO)");
  });
  it("uses the same terminology across pages and keeps an introduced acronym in English", () => {
    const first = page(1, [sentence("first", "DPO reduces sycophancy.")]);
    const next = page(2, [sentence("next", "DPO and sycophancy are evaluated on LLaVA-1.5.")]);
    const prepared = prepareSentence(next.sentences[0], next, [first, next], guide, "");
    expect(prepared.protected.map(p=>p.rendered)).toEqual(expect.arrayContaining(["DPO", "아첨 성향", "LLaVA-1.5"]));
    expect(prepared.protected.map(p=>p.rendered)).not.toContain("아첨 성향(sycophancy)");
  });
  it("gives explicit user terminology priority over the generated dictionary", () => {
    const p = page(1, [sentence("first", "sycophancy occurs.")]);
    const prepared = prepareSentence(p.sentences[0], p, [p], guide, "sycophancy = 동조 편향");
    expect(prepared.protected[0].rendered).toBe("동조 편향");
    expect(glossaryRules(guide, "DPO → DPO").find(r=>r.source==='DPO')?.mode).toBe("preserve");
  });
  it("protects math, URLs, code, signed numbers and units and rejects altered tokens", () => {
    const p = page(1, [sentence("p", "Use $P(y_1)>P(y_0)$ and `x=2` at https://example.org/2023.paper with -7.8%, 1,000 and 540 billion.")]);
    const prepared = prepareSentence(p.sentences[0], p, [p], guide, "");
    expect(prepared.decode(prepared.text)).toBe(p.sentences[0].originalText);
    expect(prepared.protected.map(p=>p.source)).toEqual(expect.arrayContaining(["$P(y_1)>P(y_0)$", "`x=2`", "https://example.org/2023.paper", "-7.8%", "1,000", "540 billion"]));
    expect(prepared.decode(prepared.text.replace(prepared.protected[0].token, "invented"))).toBeNull();
    expect(prepared.decode(prepared.text + prepared.protected[0].token)).toBeNull();
    expect(prepared.decode(prepared.text + "⟦SL999⟧")).toBeNull();
  });
  it("does not move model names or numbers to different table cells", () => {
    const p = page(1, [sentence("table", "| Model | Score |\n| --- | --- |\n| LLaVA-1.5 | 94.6 |", "table")]);
    const prepared = prepareSentence(p.sentences[0], p, [p], guide, "");
    expect(prepared.decode(prepared.text.replace("Model", "모델").replace("Score", "점수"))).toContain("94.6");
    const [name, score] = prepared.protected.map(p=>p.token);
    expect(prepared.decode(prepared.text.replace(name, "TEMP").replace(score, name).replace("TEMP", score))).toBeNull();
    expect(prepared.decode(prepared.text + "\n| extra | cell |")).toBeNull();
  });
  it("preserves equations, code, bibliography and uncertain regions without paraphrasing", () => {
    for (const kind of ["equation", "reference", "code", "figure"] as const) expect(keepOriginal(sentence(kind, "source", kind))).toBe(true);
    expect(keepOriginal({ ...sentence("uncertain", "source"), confidence: "uncertain" })).toBe(true);
    expect(keepOriginal(sentence("dialogue", "Round1: Question", "dialogue"))).toBe(false);
  });
  it("handles a literal token-like string in the source without confusing preservation tokens", () => {
    const p = page(1, [sentence("token", "Literal ⟦SL0⟧ has value 7.")]);
    const prepared = prepareSentence(p.sentences[0], p, [p], guide, "");
    expect(prepared.protected[0].token).toContain("SLX");
    expect(prepared.decode(prepared.text)).toBe(p.sentences[0].originalText);
  });
  it("validates complex LaTeX and rejects unsafe or malformed mathematical markup", () => {
    expect(validMathMarkdown("$$\\mathcal{L}_{\\mathrm{syc}}^{(\\mathrm{sft})}=-\\log P_{\\Theta}(y_{true}\\mid C_{syc})\\tag{2}$$", true)).toBe(true);
    expect(validMathMarkdown("$$\\frac{x}{$$", true)).toBe(false);
    expect(validMathMarkdown("psf tq", true)).toBe(false);
    expect(validMathMarkdown("$$\\unknownCommand{x}$$", true)).toBe(false);
    expect(validMathMarkdown("$$i\\in\\text{[image icon]}$$", true)).toBe(false);
  });
  it("normalizes numbered display math without changing inline math or literal code", () => {
    const tex="\\hat{y}_{syc}=\\arg\\max_y P_{\\Theta}(y\\mid C) \\tag{1}";
    expect(normalizeMathMarkdown(`$$${tex}$$`)).toBe(`\n\n$$\n${tex}\n$$\n\n`);
    expect(normalizeMathMarkdown("Keep $x^2$ and `$$code$$` exact.")).toBe("Keep $x^2$ and `$$code$$` exact.");
    expect(validMathMarkdown(`\\[${tex}\\]`,true)).toBe(true);
  });
});
