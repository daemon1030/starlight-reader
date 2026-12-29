import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type {
  PDFDocumentProxy,
  PDFPageProxy,
  TextItem,
  StructTreeNode,
} from "pdfjs-dist/types/src/display/api";
import { buildPage, translationItems, type TextFragment } from "./parse";
import { withoutIconCatalogs } from "./iconCatalog";
import { alignSentences } from "./sentenceAlignment";
import type { PageData, Sentence, VisualRegion, VisualInput } from "../../shared/types";
import { abortable } from "../../shared/abortable";
import { detectVisualRegions, graphicalBounds, insideRegion } from "./visualRegions";
import { needsVisualTranslation } from "../../shared/visual-page";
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
  const [content, tree] = await Promise.all([
    page.getTextContent({ includeMarkedContent: true }),
    page.getStructTree().catch(() => null),
  ]);
  const excludedIds = new Set<string>();
  function visit(node: StructTreeNode, excluded = false) {
    const insideVisual = node.role === "Caption" ? false : excluded ||
      /^(?:Figure|Table|TR|TH|TD|THead|TBody|TFoot)$/.test(node.role);
    for (const child of node.children) {
      if ("role" in child) visit(child, insideVisual);
      else if (insideVisual && child.type === "content") excludedIds.add(child.id);
    }
  }
  if (tree) visit(tree);
  const stack: boolean[] = [];
  const fragments: TextFragment[] = [];
  for (const item of content.items) {
    if ("str" in item) {
      if (!stack.some(Boolean)) fragments.push(item);
    } else if (item.type === "endMarkedContent") stack.pop();
    else stack.push(excludedIds.has(item.id));
  }
  const width = page.view[2]-page.view[0], height = page.view[3]-page.view[1];
  const items = translationItems(withoutIconCatalogs(fragments),width,height);
  const operators = await page.getOperatorList();
  const visualRegions = detectVisualRegions(items, width, height, graphicalBounds(operators, pdfjs.OPS), page.view);
  const visibleItems = items.filter(item => !visualRegions.some(region =>
    !needsVisualTranslation(region) && insideRegion(item,region.box,width,height,page.view)));
  const fullText = buildPage(id,number,visibleItems,width,height).text;
  const body = buildPage(
    id,
    number,
    visibleItems.filter(item => !visualRegions.some(region=>insideRegion(item,region.box,width,height,page.view))),
    width, height,
  );
  const sentences = [...body.sentences];
  for (const region of visualRegions.filter(needsVisualTranslation)) {
    const [left,top,right,bottom]=region.box;
    const placeholder: Sentence = {
      id:`${id}:${number}:${region.id}`, documentId:id, paragraphId:`${number}:${region.id}`,
      originalText:region.text || (region.kind==="equation"?"[Equation]":"[Original region]"),
      kind:region.kind==="scan"?"figure":region.kind, confidence:"uncertain", visualRegionId:region.id,
      sourceBox:region.box,
      regions:[{page:number,boxes:[[page.view[0]+left*width,page.view[1]+(1-bottom)*height,page.view[0]+right*width,page.view[1]+(1-top)*height]]}],
    };
    const sameColumn = (s: Sentence) => {
      const box=s.regions[0]?.boxes[0];
      return box && (right-left>.6 || Math.abs(((box[0]+box[2])/2-page.view[0])/width-(left+right)/2)<.3);
    };
    let index=sentences.findIndex(s=>sameColumn(s) && 1-((s.regions[0]?.boxes[0]?.[3]??0)-page.view[1])/height>top);
    if(index<0) { const last=sentences.findLastIndex(sameColumn); index=last<0?sentences.length:last+1; }
    sentences.splice(index,0,placeholder);
  }
  return { ...body, text:fullText, sentences, visualVersion:1, visualRegions, sourceSize:[width,height] as [number,number], sourceOrigin:[page.view[0],page.view[1]] as [number,number] };
}
export async function renderPageImage(doc: PDFDocumentProxy, number: number, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(30_000);
  const renderSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let renderTask: ReturnType<PDFPageProxy["render"]> | undefined;
  const cancel = () => renderTask?.cancel();
  renderSignal.addEventListener("abort", cancel, { once: true });
  try {
    return await abortable(renderSignal, async () => {
      const page = await doc.getPage(number);
      renderSignal.throwIfAborted();
      const original = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2.6, 1700 / original.width) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        renderTask = page.render({ canvas, viewport });
        await renderTask.promise;
        renderSignal.throwIfAborted();
        return {
          pageImage: canvas.toDataURL("image/jpeg", 0.94),
          pageSize: [page.view[2] - page.view[0], page.view[3] - page.view[1]] as [number, number],
        };
      } finally { canvas.width = 0; canvas.height = 0; }
    });
  } catch (error) {
    if (timeout.aborted && !signal?.aborted) throw new Error("페이지 이미지 준비가 30초 안에 완료되지 않았습니다. 다시 시도하세요.");
    throw error;
  } finally {
    renderSignal.removeEventListener("abort", cancel);
  }
}

export async function renderVisualInput(doc: PDFDocumentProxy, number: number, region: VisualRegion, signal: AbortSignal): Promise<VisualInput> {
  const deadline=AbortSignal.any([signal,AbortSignal.timeout(30_000)]);
  let task: ReturnType<PDFPageProxy["render"]> | undefined;
  const cancel=()=>task?.cancel();
  deadline.addEventListener("abort",cancel,{once:true});
  try {
    return await abortable(deadline,async()=>{
      const page=await doc.getPage(number);
      deadline.throwIfAborted();
      const w=page.view[2]-page.view[0], h=page.view[3]-page.view[1];
      const [left,top,right,bottom]=region.box;
      const scale=Math.min(3,1400/Math.max((right-left)*w,(bottom-top)*h));
      const viewport=page.getViewport({scale,rotation:0});
      const rect=[...viewport.convertToViewportPoint(page.view[0]+left*w,page.view[1]+(1-bottom)*h),...viewport.convertToViewportPoint(page.view[0]+right*w,page.view[1]+(1-top)*h)];
      const x=Math.min(rect[0],rect[2]), y=Math.min(rect[1],rect[3]);
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.ceil(Math.abs(rect[2]-rect[0])));
      canvas.height=Math.max(1,Math.ceil(Math.abs(rect[3]-rect[1])));
      try {
        task=page.render({canvas,viewport,transform:[1,0,0,1,-x,-y]});
        await task.promise;
        deadline.throwIfAborted();
        return {region,image:canvas.toDataURL("image/jpeg",.92)};
      } finally { canvas.width=0; canvas.height=0; }
    });
  } finally { deadline.removeEventListener("abort",cancel); }
}
