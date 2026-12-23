import { afterEach, expect, it, vi } from "vitest";
import type { PDFDocumentProxy } from "../src/renderer/src/pdf";
vi.mock("pdfjs-dist", () => ({ GlobalWorkerOptions: {} }));
import { renderPageImage, renderVisualInput } from "../src/renderer/src/pdf";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("bounds a stalled PDF page load and does not start rendering after timeout", async () => {
  const deadline = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
  let resolvePage!: (page: unknown) => void;
  const getPage = vi.fn(() => new Promise(resolve => { resolvePage = resolve; }));
  const createElement = vi.fn();
  vi.stubGlobal("document", { createElement });
  const pending = renderPageImage({ getPage } as unknown as PDFDocumentProxy, 1);
  const failed = expect(pending).rejects.toThrow("30초");
  await vi.waitFor(() => expect(getPage).toHaveBeenCalled());
  deadline.abort(new DOMException("Timed out", "TimeoutError"));
  await failed;
  resolvePage({});
  await Promise.resolve();
  expect(createElement).not.toHaveBeenCalled();
});

it("cancels PDF rendering and frees its canvas when translation is stopped", async () => {
  const controller = new AbortController();
  let rejectRender!: (error: Error) => void;
  const cancel = vi.fn(() => rejectRender(new Error("Rendering cancelled")));
  const render = vi.fn(() => ({ promise: new Promise((_resolve, reject) => { rejectRender = reject; }), cancel }));
  const canvas = { width: 0, height: 0 };
  vi.stubGlobal("document", { createElement: () => canvas });
  const doc = { getPage: async () => ({ getViewport: () => ({ width: 600, height: 800 }), render }) };
  const pending = renderPageImage(doc as unknown as PDFDocumentProxy, 1, controller.signal);
  const failed = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await vi.waitFor(() => expect(render).toHaveBeenCalled());
  controller.abort();
  await failed;
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(canvas).toEqual({ width: 0, height: 0 });
});

it("renders only the requested crop, including a nonzero PDF page origin", async () => {
  const canvas={width:0,height:0,toDataURL:vi.fn(()=>{
    expect([canvas.width,canvas.height]).toEqual([900,720]);
    return "data:image/jpeg;base64,AA==";
  })};
  vi.stubGlobal("document",{createElement:()=>canvas});
  const render=vi.fn((_options:unknown)=>({promise:Promise.resolve(),cancel:vi.fn()}));
  const doc={getPage:async()=>({view:[100,200,700,1000],getViewport:({scale,rotation}:{scale:number;rotation:number})=>{
    expect(rotation).toBe(0);
    return {convertToViewportPoint:(x:number,y:number)=>[(x-100)*scale,(1000-y)*scale]};
  },render})};
  const region={id:"table",kind:"table" as const,box:[.2,.3,.7,.6] as [number,number,number,number],text:"table"};
  const result=await renderVisualInput(doc as unknown as PDFDocumentProxy,1,region,new AbortController().signal);
  expect(result.region).toBe(region);
  expect(render.mock.calls[0][0]).toMatchObject({transform:[1,0,0,1,-360,-720]});
  expect([canvas.width,canvas.height]).toEqual([0,0]);
});
