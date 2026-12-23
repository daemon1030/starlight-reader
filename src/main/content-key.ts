import { createHash } from "node:crypto";
import type { PageData, VisualRegion } from "../shared/types";
import { PAGE_LAYOUT_VERSION } from "../shared/types";

export function layoutKey(documentId: string, page: PageData) {
  return createHash("sha256").update(JSON.stringify([
    PAGE_LAYOUT_VERSION, documentId, page.page, page.extractionVersion,
    page.sentences.map((s) => [s.id, s.originalText]),
  ])).digest("hex");
}
export function guideKey(documentId: string, glossary: string) {
  return createHash("sha256").update(JSON.stringify(["academic-guide-v1", documentId, glossary])).digest("hex");
}
export function visualKey(documentId: string, page: number, region: VisualRegion) {
  return "visual:" + createHash("sha256").update(JSON.stringify(["visual-region-v1",documentId,page,region])).digest("hex");
}
