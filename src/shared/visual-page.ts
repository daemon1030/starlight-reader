import type { PageData, VisualResult } from "./types";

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
