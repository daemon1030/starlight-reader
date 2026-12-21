import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { Box, PageData, Note, Sentence } from "../../shared/types";
import { pdfjs, type PDFDocumentProxy } from "./pdf";
import type { PageViewport } from "pdfjs-dist/types/src/display/page_viewport";
interface Props {
  doc: PDFDocumentProxy;
  page: number;
  scale: number;
  data?: PageData;
  hover: string;
  notes: Note[];
  areaMode: boolean;
  onHover(id: string): void;
  onSelect(text: string, sentence?: Sentence): void;
  onImage(image: string): void;
  onError(text: string): void;
  onScroll(): void;
}
export function PdfView({
  doc,
  page,
  scale,
  data,
  hover,
  notes,
  areaMode,
  onHover,
  onSelect,
  onImage,
  onError,
  onScroll,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null),
    layer = useRef<HTMLDivElement>(null),
    container = useRef<HTMLDivElement>(null),
    viewportRef = useRef<PageViewport | null>(null);
  const [size, setSize] = useState({ width: 600, height: 800 }),
    [available, setAvailable] = useState(600),
    [drag, setDrag] = useState<{
      x: number;
      y: number;
      endX: number;
      endY: number;
    } | null>(null);
  const wrapper = useRef<HTMLDivElement>(null),
    dragRef = useRef<typeof drag>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setAvailable(Math.max(260, entry.contentRect.width - 56)),
    );
    if (wrapper.current) observer.observe(wrapper.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let disposed = false;
    let task:
      | ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>
      | undefined;
    let textLayer: InstanceType<typeof pdfjs.TextLayer> | undefined;
    void (async () => {
      try {
        const p = await doc.getPage(page);
        if (disposed || !canvas.current || !layer.current) return;
        const original = p.getViewport({ scale: 1 });
        const view = p.getViewport({
          scale: (available / original.width) * scale,
        });
        viewportRef.current = view;
        setSize({ width: view.width, height: view.height });
        const c = canvas.current;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        c.width = Math.round(view.width * ratio);
        c.height = Math.round(view.height * ratio);
        c.style.width = `${view.width}px`;
        c.style.height = `${view.height}px`;
        task = p.render({
          canvas: c,
          viewport: view,
          transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
        });
        layer.current.replaceChildren();
        layer.current.style.setProperty(
          "--total-scale-factor",
          String(view.scale),
        );
        layer.current.style.setProperty("--scale-factor", String(view.scale));
        textLayer = new pdfjs.TextLayer({
          textContentSource: await p.getTextContent(),
          container: layer.current,
          viewport: view,
        });
        if (disposed) return;
        await Promise.all([task.promise, textLayer.render()]);
      } catch (e) {
        if (!disposed) onError(String(e));
      }
    })();
    return () => {
      disposed = true;
      task?.cancel();
      textLayer?.cancel();
    };
  }, [doc, page, scale, available]);
  function rect(box: Box) {
    const v = viewportRef.current;
    if (!v) return { left: 0, top: 0, width: 0, height: 0 };
    const [a, b] = v.convertToViewportPoint(box[0], box[1]);
    const [c, d] = v.convertToViewportPoint(box[2], box[3]);
    return {
      left: Math.min(a, c),
      top: Math.min(b, d),
      width: Math.abs(c - a),
      height: Math.abs(d - b),
    };
  }
  function local(e: PointerEvent) {
    const r = container.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(size.width, e.clientX - r.left)),
      y: Math.max(0, Math.min(size.height, e.clientY - r.top)),
    };
  }
  function sentenceAt(x: number, y: number) {
    return data?.sentences.find((s) =>
      s.regions.some(
        (region) =>
          region.page === page &&
          region.boxes.some((b) => {
            const r = rect(b);
            return (
              x >= r.left &&
              x <= r.left + r.width &&
              y >= r.top &&
              y <= r.top + r.height
            );
          }),
      ),
    );
  }
  function move(e: PointerEvent) {
    const p = local(e);
    if (dragRef.current) {
      const next = { ...dragRef.current, endX: p.x, endY: p.y };
      dragRef.current = next;
      setDrag(next);
    } else if (!areaMode) onHover(sentenceAt(p.x, p.y)?.id || "");
  }
  function down(e: PointerEvent) {
    if (!areaMode) return;
    e.preventDefault();
    const p = local(e);
    const next = { x: p.x, y: p.y, endX: p.x, endY: p.y };
    dragRef.current = next;
    setDrag(next);
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  async function up(e: PointerEvent) {
    if (dragRef.current) {
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      const c = canvas.current;
      if (!c) return;
      const x = Math.min(d.x, d.endX),
        y = Math.min(d.y, d.endY),
        w = Math.abs(d.endX - d.x),
        h = Math.abs(d.endY - d.y);
      if (w < 8 || h < 8) return;
      const crop = document.createElement("canvas");
      try {
        const pdfPage = await doc.getPage(page);
        const display = viewportRef.current;
        if (!display) return;
        const native = pdfPage.getViewport({
          scale: Math.max(display.scale * 2, 3),
        });
        const factor = native.scale / display.scale;
        const maxDimension = 2200;
        const adjusted = Math.min(factor, maxDimension / Math.max(w, h));
        const viewport = pdfPage.getViewport({
          scale: display.scale * adjusted,
        });
        crop.width = Math.max(1, Math.round(w * adjusted));
        crop.height = Math.max(1, Math.round(h * adjusted));
        await pdfPage.render({
          canvas: crop,
          viewport,
          transform: [1, 0, 0, 1, -x * adjusted, -y * adjusted],
        }).promise;
        onImage(crop.toDataURL("image/png"));
      } catch {
        const factor = c.width / size.width;
        crop.width = Math.round(w * factor);
        crop.height = Math.round(h * factor);
        crop
          .getContext("2d")
          ?.drawImage(
            c,
            x * factor,
            y * factor,
            w * factor,
            h * factor,
            0,
            0,
            crop.width,
            crop.height,
          );
        onImage(crop.toDataURL("image/png"));
      }
      return;
    }
    const selected = window.getSelection()?.toString().trim();
    const p = local(e);
    const sentence = sentenceAt(p.x, p.y);
    if (selected)
      onSelect(
        selected,
        data?.sentences.find((s) => s.originalText.includes(selected)) ||
          sentence,
      );
    else if (sentence) {
      onHover(sentence.id);
      onSelect(sentence.originalText, sentence);
    }
  }
  const highlights =
    data?.sentences.filter(
      (s) => s.id === hover || notes.some((n) => n.sentenceId === s.id),
    ) || [];
  return (
    <div ref={wrapper} className="pdf-scroll" onScroll={onScroll}>
      <div
        className="paper-canvas"
        ref={container}
        style={{
          width: size.width,
          height: size.height,
          cursor: areaMode ? "crosshair" : undefined,
        }}
        onPointerMove={move}
        onPointerLeave={() => onHover("")}
        onPointerDown={down}
        onPointerUp={up}
      >
        <canvas ref={canvas} />
        <div
          ref={layer}
          className="textLayer"
          style={{ pointerEvents: areaMode ? "none" : undefined }}
        />
        {highlights.flatMap((s) =>
          s.regions
            .filter((r) => r.page === page)
            .flatMap((r) =>
              r.boxes.map((b, i) => (
                <div
                  key={`${s.id}-${i}`}
                  className={`pdf-highlight ${s.id === hover ? "active" : ""}`}
                  style={{
                    ...rect(b),
                    background: notes.find((n) => n.sentenceId === s.id)?.color,
                  }}
                />
              )),
            ),
        )}
        {drag && (
          <div
            className="area-selection"
            style={{
              left: Math.min(drag.x, drag.endX),
              top: Math.min(drag.y, drag.endY),
              width: Math.abs(drag.endX - drag.x),
              height: Math.abs(drag.endY - drag.y),
            }}
          />
        )}
      </div>
    </div>
  );
}
