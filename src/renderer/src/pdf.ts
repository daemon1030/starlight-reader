import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type {
  PDFDocumentProxy,
  PDFPageProxy,
  TextItem,
} from "pdfjs-dist/types/src/display/api";
import { buildPage } from "./parse";
import { alignSentences } from "./sentenceAlignment";
import type { PageData } from "../../shared/types";
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export { pdfjs };
export type { PDFDocumentProxy, PDFPageProxy };
const alignmentJobs=new WeakMap<PDFDocumentProxy,WeakMap<PageData,Promise<PageData>>>();
export function alignPage(doc:PDFDocumentProxy,data:PageData):Promise<PageData> {
  if(!data.layoutVersion || data.alignmentVersion===1) return Promise.resolve(data);
  let jobs=alignmentJobs.get(doc);
  if(!jobs) {jobs=new WeakMap();alignmentJobs.set(doc,jobs);}
  let job=jobs.get(data);
  if(!job) {
    job=doc.getPage(data.page).then(p=>p.getTextContent()).then(content=>alignSentences(data,content.items.filter((item):item is TextItem=>"str" in item)));
    jobs.set(data,job);
  }
  return job;
}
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
export async function renderPageImage(doc: PDFDocumentProxy, number: number) {
  const page = await doc.getPage(number);
  const original = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(2.6, 1700 / original.width) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    await page.render({ canvas, viewport }).promise;
    return {
      pageImage: canvas.toDataURL("image/jpeg", 0.94),
      pageSize: [page.view[2] - page.view[0], page.view[3] - page.view[1]] as [number, number],
    };
  } finally { canvas.width = 0; canvas.height = 0; }
}
