import type { PageData, Sentence, VisualRegion, VisualResult } from "./types";

export const needsVisualTranslation = (region: VisualRegion) =>
  region.kind === "equation" || region.kind === "scan";

/** Exclude figure/table content, including text from older OCR caches. */
export function isExcludedVisualContent(page: PageData, sentence: Sentence): boolean {
  if (sentence.kind === "figure" || sentence.kind === "table") return true;
  if (sentence.visualRegionId) return page.visualRegions?.some(r=>r.id===sentence.visualRegionId && !needsVisualTranslation(r)) ?? false;
  if (!sentence.sourceBox) return false;
  const box=sentence.sourceBox, x=(box[0]+box[2])/2, y=(box[1]+box[3])/2;
  const hidden=page.visualRegions?.filter(r=>!needsVisualTranslation(r)).map(r=>r.box) ?? [];
  return hidden.some(b=>x>=b[0] && x<=b[2] && y>=b[1] && y<=b[3]);
}

export function bodyPage(page: PageData): PageData {
  const sentences = page.sentences.filter(s =>
    (!page.visualVersion || !s.visualRegionId) && !isExcludedVisualContent(page, s));
  if (sentences.length === page.sentences.length) return page;
  return { ...page, sentences, text: sentences.map(s => s.originalText).join("\n") };
}
export function mergeVisualResult(page: PageData, result: VisualResult): PageData {
  const region = page.visualRegions?.find(r => r.id === result.regionId);
  if (region && !needsVisualTranslation(region)) return page;
  const first = page.sentences.findIndex(s => s.visualRegionId === result.regionId);
  if (first < 0) return page;
  const sentences = page.sentences.filter(s => s.visualRegionId !== result.regionId);
  sentences.splice(first, 0, ...result.sentences);
  return { ...page, sentences, text:sentences.filter(s=>!isExcludedVisualContent(page,s)).map(s=>s.originalText).join("\n"), completedVisualRegions: [...new Set([...(page.completedVisualRegions ?? []), result.regionId])] };
}
