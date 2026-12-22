import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { Box, PageData, Note, Sentence } from "../../shared/types";
import { pdfjs, type PDFDocumentProxy } from "./pdf";
import { visiblePage } from "./readerScroll";
import type { PageViewport } from "pdfjs-dist/types/src/display/page_viewport";
interface PageProps {
  doc: PDFDocumentProxy;
  page: number;
  width: number;
  height: number;
  data?: PageData;
  hover: string;
  notes: Note[];
  areaMode: boolean;
  onHover(id: string): void;
  onSelect(text: string, sentence: Sentence | undefined, page: number): void;
  onImage(image: string, page: number): void;
  onError(text: string): void;
}
function PdfPage({
  doc,
  page,
  width,
  height,
  data,
  hover,
  notes,
  areaMode,
  onHover,
  onSelect,
  onImage,
  onError,
}: PageProps) {
  const canvas = useRef<HTMLCanvasElement>(null),
    layer = useRef<HTMLDivElement>(null),
    container = useRef<HTMLDivElement>(null),
    viewportRef = useRef<PageViewport | null>(null);
  const [drag, setDrag] = useState<{
    x: number;
    y: number;
    endX: number;
    endY: number;
  } | null>(null);
  const dragRef = useRef<typeof drag>(null);
  const [viewport, setViewport] = useState<PageViewport | null>(null);
  const size = { width, height };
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
          scale: width / original.width,
        });
        viewportRef.current = view;
        setViewport(view);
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
  }, [doc, page, width]);
  function rect(box: Box) {
    const v = viewport;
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
        onImage(crop.toDataURL("image/png"), page);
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
        onImage(crop.toDataURL("image/png"), page);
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
        page,
      );
    else if (sentence) {
      onHover(sentence.id);
      onSelect(sentence.originalText, sentence, page);
    }
  }
  const highlights =
    data?.sentences.filter(
      (s) => s.id === hover || notes.some((n) => n.sentenceId === s.id),
    ) || [];
  return (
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
                data-sentence-id={s.id}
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
  );
}

interface ViewProps extends Omit<
  PageProps,
  "page" | "width" | "height" | "data"
> {
  scale: number;
  pages: Record<number, PageData>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll(): void;
  translation?: (page: number) => React.ReactNode;
  originalActions?: (page: number) => React.ReactNode;
  leftPercent: number;
  onResizeStart(event: PointerEvent<HTMLDivElement>): void;
  onResize(event: PointerEvent<HTMLDivElement>): void;
}
function PdfPageSlot({
  scrollRef,
  ...props
}: PageProps & { scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const slot = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        setVisible(entries.some((entry) => entry.isIntersecting));
      },
      { root: scrollRef.current, rootMargin: "850px 0px" },
    );
    if (slot.current) observer.observe(slot.current);
    return () => observer.disconnect();
  }, [scrollRef]);
  return (
    <div
      ref={slot}
      className="pdf-page-slot"
      data-page={props.page}
      style={{ width: props.width, height: props.height }}
      aria-label={`${props.page}페이지`}
    >
      {visible ? (
        <PdfPage {...props} />
      ) : (
        <div className="pdf-page-placeholder" />
      )}
    </div>
  );
}
export function PdfView({
  doc,
  scale,
  pages,
  scrollRef,
  onScroll,
  translation,
  originalActions,
  leftPercent,
  onResizeStart,
  onResize,
  ...props
}: ViewProps) {
  const [available, setAvailable] = useState(600);
  const [ratios, setRatios] = useState<Record<number, number>>({});
  const availableRef = useRef(600);
  const resizeAnchor = useRef<{
    page: number;
    progress: number;
    atBottom: boolean;
  } | null>(null);
  function rememberScrollAnchor(element: HTMLElement) {
    if (element.scrollTop <= 1) {
      resizeAnchor.current = null;
      return;
    }
    const page = visiblePage(element);
    const slot = page
      ? element.querySelector<HTMLElement>(
          `.reader-page-card[data-page="${page}"]`,
        )
      : null;
    if (slot && page) {
      const rect = slot.getBoundingClientRect();
      const line =
        element.getBoundingClientRect().top +
        Math.min(element.clientHeight * 0.25, 160);
      resizeAnchor.current = {
        page,
        progress: (line - rect.top) / Math.max(1, rect.height),
        atBottom:
          element.scrollTop + element.clientHeight >= element.scrollHeight - 2,
      };
    }
  }
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.max(100, entry.contentRect.width);
      if (Math.abs(next - availableRef.current) < 0.5) return;
      rememberScrollAnchor(element);
      availableRef.current = next;
      setAvailable(next);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [scrollRef]);
  useLayoutEffect(() => {
    const anchor = resizeAnchor.current;
    const element = scrollRef.current;
    if (!anchor || !element) return;
    resizeAnchor.current = null;
    if (anchor.atBottom) {
      element.scrollTop = element.scrollHeight - element.clientHeight;
      return;
    }
    const slot = element.querySelector<HTMLElement>(
      `.reader-page-card[data-page="${anchor.page}"]`,
    );
    if (!slot) return;
    const rect = slot.getBoundingClientRect();
    const line =
      element.getBoundingClientRect().top +
      Math.min(element.clientHeight * 0.25, 160);
    element.scrollTop += rect.top + rect.height * anchor.progress - line;
  }, [available, ratios, scrollRef]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (let start = 1; start <= doc.numPages && !cancelled; start += 12) {
        const numbers = Array.from(
          { length: Math.min(12, doc.numPages - start + 1) },
          (_, i) => i + start,
        );
        const measured = await Promise.all(
          numbers.map(async (number) => {
            try {
              const viewport = (await doc.getPage(number)).getViewport({
                scale: 1,
              });
              return [number, viewport.height / viewport.width] as const;
            } catch {
              return [number, 1.414] as const;
            }
          }),
        );
        if (!cancelled) {
          if (scrollRef.current) rememberScrollAnchor(scrollRef.current);
          setRatios((old) => ({ ...old, ...Object.fromEntries(measured) }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc]);
  const dividerWidth = translation ? 6 : 0;
  const baseWidth = Math.max(120, available - dividerWidth);
  const actionGutter = !translation && originalActions ? 84 : 0;
  const originalWidth = Math.max(
    120,
    Math.min(860, baseWidth * 0.68, baseWidth - actionGutter * 2),
  );
  const pdfWidth =
    (translation ? (baseWidth * leftPercent) / 100 : originalWidth) * scale;
  const translationWidth = translation
    ? (baseWidth * (100 - leftPercent)) / 100
    : 0;
  const cardWidth = pdfWidth + translationWidth + dividerWidth;
  return (
    <div ref={scrollRef} className="pdf-scroll" onScroll={onScroll}>
      <div
        className="pdf-page-stack"
        style={{ minWidth: cardWidth + actionGutter * 2 }}
      >
        {Array.from({ length: doc.numPages }, (_, i) => i + 1).map((page) => {
          const height = pdfWidth * (ratios[page] ?? ratios[1] ?? 1.414);
          return (
            <div
              className={`reader-page-card ${translation ? "paired-page" : "original-only"}`}
              key={page}
              data-page={page}
              style={{ width: cardWidth, height }}
            >
              <PdfPageSlot
                doc={doc}
                page={page}
                width={pdfWidth}
                height={height}
                data={pages[page]}
                scrollRef={scrollRef}
                {...props}
              />
              {translation && (
                <>
                  <div
                    className="split-handle page-split-handle"
                    title="패널 크기 조절"
                    onPointerDown={onResizeStart}
                    onPointerMove={onResize}
                  />
                  <div
                    className="page-translation-pane"
                    style={{ width: translationWidth, height }}
                  >
                    <div
                      className="translation-scroll"
                      aria-label={`번역 ${page}페이지`}
                      data-page-number={page}
                    >
                      {translation(page)}
                    </div>
                  </div>
                </>
              )}
              {!translation && originalActions && (
                <div
                  className="translation-action-rail"
                  aria-label={`${page}페이지 번역 작업`}
                >
                  {originalActions(page)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
