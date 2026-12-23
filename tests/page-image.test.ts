import { afterEach, expect, it, vi } from "vitest";
import type { PDFDocumentProxy } from "../src/renderer/src/pdf";
vi.mock("pdfjs-dist", () => ({ GlobalWorkerOptions: {} }));
import { renderPageImage } from "../src/renderer/src/pdf";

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
