import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type {
  PDFDocumentProxy,
  PDFPageProxy,
  TextItem,
} from "pdfjs-dist/types/src/display/api";
import { buildPage } from "./parse";
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export { pdfjs };
export type { PDFDocumentProxy, PDFPageProxy };
export async function openPdf(bytes: Uint8Array) {
  return pdfjs.getDocument({ data: bytes, enableXfa: false }).promise;
}
export async function extractPage(
  doc: PDFDocumentProxy,
  id: string,
  number: number,
) {
  const page = await doc.getPage(number);
  const content = await page.getTextContent();
  return buildPage(
    id,
    number,
    content.items.filter((item): item is TextItem => "str" in item),
    page.view[2] - page.view[0],
    page.view[3] - page.view[1],
  );
}
