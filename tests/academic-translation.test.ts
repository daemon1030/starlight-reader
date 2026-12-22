import { afterEach, expect, it, vi } from "vitest";
import type { TranslateRequest } from "../src/shared/types";
import { defaultSettings, PAGE_EXTRACTION_VERSION, PAGE_LAYOUT_VERSION } from "../src/shared/types";
vi.mock("../src/main/database", () => ({ loadPages: vi.fn(), loadPageLayout: vi.fn(), savePageLayout: vi.fn(), loadTranslationGuide: vi.fn(), saveTranslationGuide: vi.fn() }));
import { loadPages, loadPageLayout, savePageLayout, loadTranslationGuide, saveTranslationGuide } from "../src/main/database";
import { documentGuide, reviewedPage, type Infer } from "../src/main/academic-translation";
import { layoutKey } from "../src/main/content-key";
afterEach(() => vi.resetAllMocks());
const req: TranslateRequest = {
  requestId: "layout", paper: { id: "paper", title: "Sycophancy in VLMs", path: "", pages: 2, folder: "", lastPage: 1, updatedAt: 0, saved: false },
  page: { page: 2, extractionVersion: PAGE_EXTRACTION_VERSION, text: "Noisy extracted content.", sentences: [] },
  settings: { ...defaultSettings, provider: "openai", model: "test" }, previous: "", next: "", abstract: "VLM sycophancy and attention.",
  pageImage: "data:image/png;base64,AA==", pageSize: [612,792],
};
const box = { left: .1, top: .1, right: .8, bottom: .25 };
const signal = () => new AbortController().signal;

it("builds and persists a document-specific glossary from the paper context", async () => {
  vi.mocked(loadPages).mockReturnValue([{ ...req.page, page: 1, text: "Abstract: VLM sycophancy" }]);
  const guide = { summary: "VLM 아첨 성향", terms: [{ source: "sycophancy", korean: "아첨 성향", mode: "bilingual" }], preserve: ["LLaVA-1.5"] };
  const infer = vi.fn(async () => JSON.stringify(guide));
  expect(await documentGuide(req, infer, signal())).toEqual(guide);
  expect(saveTranslationGuide).toHaveBeenCalledWith("paper", "", guide);
  expect(JSON.stringify(infer.mock.calls)).toContain("VLM sycophancy");
});
it("reuses the same saved terminology without another model request", async () => {
  const guide = { summary: "Saved", terms: [], preserve: ["MM-SY"] };
  vi.mocked(loadTranslationGuide).mockReturnValue(guide);
  const infer = vi.fn();
  expect(await documentGuide(req, infer, signal())).toBe(guide);
  expect(infer).not.toHaveBeenCalled();
});
it("shares one glossary request and keeps it alive when one of several pages is cancelled", async () => {
  let resolve!: (value: string) => void;
  const infer = vi.fn<Infer>(() => new Promise<string>((done) => { resolve = done; }));
  const first = new AbortController(), second = new AbortController();
  const a = documentGuide(req, infer, first.signal);
  const b = documentGuide(req, infer, second.signal);
  const cancelled = expect(a).rejects.toThrow();
  first.abort();
  await cancelled;
  expect(infer).toHaveBeenCalledTimes(1);
  expect(infer.mock.calls[0][3].aborted).toBe(false);
  const guide = { summary: "shared", terms: [], preserve: [] };
  resolve(JSON.stringify(guide));
  expect(await b).toEqual(guide);
  expect(saveTranslationGuide).toHaveBeenCalledTimes(1);
});
it("preserves dialogue box order, table cells and equation structure from the image", async () => {
  const blocks = [
    { kind: "dialogue", text: "Round1: How many people?", confidence: "high", box },
    { kind: "dialogue", text: "Gemini: Three people.", confidence: "high", box: { ...box, left:.5, right:.9, top:.3, bottom:.4 } },
    { kind: "table", text: "|Model|Score|\n|---|---|\n|LLaVA|94.6|", confidence: "high", box },
    { kind: "equation", text: "$$P(y_{false}\\mid C)>P(y_{true}\\mid C)$$", confidence: "high", box },
    { kind: "caption", text: "Figure 1: An example.", confidence: "high", box },
  ];
  const infer = vi.fn(async () => JSON.stringify({ blocks }));
  const page = await reviewedPage(req, infer, signal());
  expect(page.layoutVersion).toBe(PAGE_LAYOUT_VERSION);
  expect(page.sentences.map(s=>s.kind)).toEqual(blocks.map(b=>b.kind));
  expect(page.sentences[0].originalText).toBe(blocks[0].text);
  expect(page.sentences[1].originalText).toBe(blocks[1].text);
  expect(page.sentences[3].confidence).toBe("high");
  expect(page.sourceImage).toBe(req.pageImage);
  expect(page.sentences[0].regions[0].boxes[0][0]).toBeCloseTo(61.2);
  expect(savePageLayout).toHaveBeenCalledWith("paper", layoutKey("paper", req.page), page);
  expect(JSON.stringify(infer.mock.calls)).toContain("input_image");
});
it("marks a formula with invalid LaTeX as uncertain for an original-image fallback", async () => {
  const infer = vi.fn(async () => JSON.stringify({ blocks: [{ kind: "equation", text: "$$\\frac{x}{$$", confidence: "high", box }] }));
  const result = await reviewedPage(req, infer, signal());
  expect(result.sentences[0].confidence).toBe("uncertain");
  expect(result.sourceImage).toBeTruthy();
});
it("does not re-analyze a cached page or a page whose visual layout is current", async () => {
  const page = { ...req.page, layoutVersion: PAGE_LAYOUT_VERSION, sentenceVersion: 1 };
  const infer = vi.fn();
  expect(await reviewedPage({ ...req, page }, infer, signal())).toBe(page);
  vi.mocked(loadPageLayout).mockReturnValue({ rawKey: layoutKey("paper", req.page), page, applied: false });
  expect(await reviewedPage(req, infer, signal())).toBe(page);
  expect(infer).not.toHaveBeenCalled();
});
it("rejects invalid bounds and incomplete recognition without overwriting the existing layout", async () => {
  const invalid = vi.fn(async () => JSON.stringify({ blocks: [{ kind: "paragraph", text: "content", confidence: "high", box: { ...box, left:-.1 } }] }));
  await expect(reviewedPage(req, invalid, signal())).rejects.toThrow("영역");
  const incomplete = vi.fn(async () => JSON.stringify({ blocks: [{ kind: "figure", text: "", confidence: "high", box }] }));
  await expect(reviewedPage({ ...req, page: { ...req.page, text: "body ".repeat(800) } }, incomplete, signal())).rejects.toThrow("일부");
  expect(savePageLayout).not.toHaveBeenCalled();
});
