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
  const version=region.kind==="scan"?"scan-original-math-v5":region.kind==="equation"?"equation-original-copy-v4":"visual-text-v2";
  return "visual:" + createHash("sha256").update(JSON.stringify([version,documentId,page,region])).digest("hex");
}
