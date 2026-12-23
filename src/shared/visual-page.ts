import type { PageData, Sentence, VisualRegion, VisualResult } from "./types";

export const needsVisualTranslation = (region: VisualRegion) => region.kind !== "figure";

/** Hide old figure OCR too; captions outside a figure's bounds remain visible. */
export function isFigureContent(page: PageData, sentence: Sentence): boolean {
  if (sentence.visualRegionId) return page.visualRegions?.some(r=>r.id===sentence.visualRegionId && r.kind==="figure") ?? false;
  if (!sentence.sourceBox) return false;
  const box=sentence.sourceBox, x=(box[0]+box[2])/2, y=(box[1]+box[3])/2;
  const figures=page.visualRegions?.filter(r=>r.kind==="figure").map(r=>r.box) ??
    page.sentences.filter(s=>s.kind==="figure" && s.sourceBox).map(s=>s.sourceBox!);
  return figures.some(b=>x>=b[0] && x<=b[2] && y>=b[1] && y<=b[3]);
}

export function bodyPage(page: PageData): PageData {
  return page.visualVersion ? { ...page, sentences: page.sentences.filter(s => !s.visualRegionId) } : page;
}
export function mergeVisualResult(page: PageData, result: VisualResult): PageData {
  const first = page.sentences.findIndex(s => s.visualRegionId === result.regionId);
  if (first < 0) return page;
  const sentences = page.sentences.filter(s => s.visualRegionId !== result.regionId);
  sentences.splice(first, 0, ...result.sentences);
  return { ...page, sentences, text:sentences.filter(s=>s.kind!=="figure").map(s=>s.originalText).join("\n"), completedVisualRegions: [...new Set([...(page.completedVisualRegions ?? []), result.regionId])] };
}
