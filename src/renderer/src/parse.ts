import type { Box, PageData, Sentence } from "../../shared/types";
import { PAGE_EXTRACTION_VERSION } from "../../shared/types";
import { withoutIconCatalogs } from "./iconCatalog";
export interface TextFragment {
  str: string;
  transform: number[];
  width: number;
  height: number;
  fontName?: string;
}
interface Fragment {
  text: string;
  box: Box;
}
interface Line {
  fragments: Fragment[];
  y: number;
  x: number;
  right: number;
  height: number;
}
interface Span {
  start: number;
  end: number;
  fragment: Fragment;
}
const abbreviation =
  /\b(?:et al|Fig|Figs|Eq|Eqs|Dr|Mr|Mrs|vs|e\.g|i\.e|Ref|Sec|No)\.\s*$/i;
const mathOperators = /[=+×÷∑∏∫∂√≠≤≥≈∈∞^_]/;
function fontHeight(item: TextFragment) {
  return Math.max(item.height, Math.hypot(item.transform[2], item.transform[3]), 1);
}
function prose(text: string) {
  return !mathOperators.test(text) && (text.match(/\p{L}{2,}/gu)?.length ?? 0) >= 2;
}
export function translationItems(items: TextFragment[], width: number, height?: number) {
  const visible = items.filter((item) => {
    if (!item.str.trim()) return false;
    const [a, b, , , x] = item.transform;
    const margin = Math.min(54, width * 0.09);
    const side = x < margin || x > width - margin;
    // Vertical marginal labels (e.g. arXiv stamps), not vertical table content.
    return !(side && Math.abs(b) > Math.abs(a) * 2);
  });
  return visible.filter((item) => {
    const value = item.str.trim();
    const size = fontHeight(item),
      x = item.transform[4],
      y = item.transform[5];
    if (
      height && /^(?:[-–—]\s*)?(?:\d{1,4}|[ivxlcdm]+)(?:\s*[-–—])?$/i.test(value) &&
      (y < Math.min(44, height * 0.055) || y > height - Math.min(36, height * 0.045))
    ) {
      const onLine = visible.some((other) =>
        other !== item && Math.abs(other.transform[5] - y) < Math.min(size, fontHeight(other)) * 0.35,
      );
      if (!onLine) return false;
    }
    if (!/^(?:[˚*∗†‡§¶:]+|\d{1,3})$/.test(value)) return true;
    // Only remove small, raised marks next to prose. Keep equation exponents,
    // operators, inline numbers and full-size section numbers.
    const footnote = visible.some((host) => {
      if (host === item || !prose(host.str)) return false;
      const hostSize = fontHeight(host), rise = y - host.transform[5];
      if (size > hostSize * 0.8 || rise < hostSize * 0.2 || rise > hostSize * 0.8) return false;
      const after = x - (host.transform[4] + host.width);
      const before = host.transform[4] - (x + item.width);
      if (after >= -hostSize * 0.2 && after <= hostSize * 0.8) {
        if (/(?:^|\s)\p{L}\s*$/u.test(host.str)) return false;
        if (!/^\d+$/.test(value)) return true;
        return /[.!?;:]\s*$/.test(host.str) ||
          Boolean(height && y > height * 0.65 && /^(?:\s*[,;]?\s*\p{Lu}\p{L}*\s+)+\p{Lu}\p{L}*\s*$/u.test(host.str));
      }
      return before >= -hostSize * 0.2 && before <= hostSize * 0.8;
    });
    return !footnote;
  });
}
function joinLines(items: TextFragment[]): Line[] {
  const lines: Line[] = [];
  for (const item of items) {
    if (!item.str.trim()) continue;
    const x = item.transform[4],
      y = item.transform[5],
      height = fontHeight(item);
    const fragment = {
      text: item.str,
      box: [x, y - height * 0.2, x + item.width, y + height * 0.85] as Box,
    };
    let line = lines.find(
      (l) =>
        Math.abs(l.y - y) < Math.max(2, Math.min(l.height, height) * 0.22) &&
        x <= l.right + height * (
          /^\d+(?:\.\d+)*\.?$/.test(l.fragments.map((f) => f.text).join("")) ? 2 : 0.9
        ) &&
        x + item.width >= l.x - height * 0.9,
    );
    if (!line) {
      line = { fragments: [], y, x, right: x + item.width, height };
      lines.push(line);
    }
    line.fragments.push(fragment);
    line.x = Math.min(line.x, x);
    line.right = Math.max(line.right, x + item.width);
    line.height = Math.max(line.height, height);
  }
  return lines.sort((a, b) => b.y - a.y || a.x - b.x);
}
function readingOrder(lines: Line[], width: number): Line[] {
  const middle = width / 2;
  const left = lines.filter((l) => l.right <= middle + 2),
    right = lines.filter((l) => l.x >= middle - 2);
  if (left.length < 5 || right.length < 5) return lines;
  const sorted: Line[] = [];
  let section: Line[] = [];
  function flush() {
    sorted.push(
      ...section.filter((l) => l.x < middle - 2),
      ...section.filter((l) => l.x >= middle - 2),
    );
    section = [];
  }
  for (const line of lines) {
    if (line.x < middle - 2 && line.right > middle + 2) {
      flush();
      sorted.push(line);
    } else section.push(line);
  }
  flush();
  return sorted;
}
export function buildPage(
  documentId: string,
  page: number,
  items: TextFragment[],
  width: number,
  height?: number,
): PageData {
  const filtered = translationItems(withoutIconCatalogs(items), width, height);
  const sizes = filtered
    .filter((item) => item.str.trim().length >= 5)
    .map(fontHeight)
    .sort((a, b) => a - b);
  const bodySize = sizes[Math.floor(sizes.length / 4)] ?? 10;
  const lines = readingOrder(joinLines(filtered), width),
    spans: Span[] = [],
    paragraphStarts = [0];
  const titleLine = (line: Line) =>
    page === 1 && Boolean(height && line.y > height * 0.72) &&
    line.height >= bodySize * 1.3 && prose(line.fragments.map((f) => f.text).join(" "));
  const titleStarts = new Set<number>();
  let text = "",
    previous: Line | undefined;
  for (const line of lines) {
    if (previous) {
      const columnChange = line.y > previous.y + previous.height;
      const titleContinuation =
        titleLine(previous) && titleLine(line) && !columnChange &&
        previous.y - line.y <= Math.max(previous.height, line.height) * 1.8;
      const paragraph = !titleContinuation && !columnChange &&
        (titleLine(previous) !== titleLine(line) ||
          previous.y - line.y > previous.height * 1.8 ||
          line.height > previous.height * 1.2 ||
          previous.height > line.height * 1.2 ||
          line.x > previous.x + line.height * 1.4);
      if (
        /\p{L}{2,}[-\u00ad]$/u.test(text) && !paragraph && !columnChange &&
        /^\p{L}/u.test(line.fragments[0]?.text ?? "") &&
        !mathOperators.test(previous.fragments.map((f) => f.text).join(""))
      ) {
        text = text.slice(0, -1);
        const span = spans.at(-1);
        if (span) span.end = Math.min(span.end, text.length);
      } else if (paragraph) {
        text += "\n\n";
        paragraphStarts.push(text.length);
      } else if (!/\s$/.test(text)) text += " ";
    }
    if (titleLine(line)) titleStarts.add(paragraphStarts.at(-1)!);
    let prevFragment: Fragment | undefined;
    for (const fragment of line.fragments.sort((a, b) => a.box[0] - b.box[0])) {
      const gap = prevFragment ? fragment.box[0] - prevFragment.box[2] : 0;
      if (prevFragment && !/\s$/.test(text) && gap > line.height * 0.15)
        text += " ";
      const start = text.length;
      text += fragment.text;
      spans.push({ start, end: text.length, fragment });
      prevFragment = fragment;
    }
    previous = line;
  }
  const sentences: Sentence[] = [];
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  let pending: { start: number; text: string } | undefined;
  function add(start: number, raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const from = start + raw.search(/\S/),
      to = start + raw.trimEnd().length;
    const boxes = spans
      .filter((s) => s.end > from && s.start < to)
      .map((s) => {
        const [x, y, x2, y2] = s.fragment.box;
        const length = Math.max(1, s.fragment.text.length);
        const left = Math.max(0, from - s.start) / length,
          right = Math.min(length, to - s.start) / length;
        return [x + (x2 - x) * left, y, x + (x2 - x) * right, y2] as Box;
      });
    if (!boxes.length) return;
    const paragraph = paragraphStarts.findLastIndex((p) => p <= start);
    sentences.push({
      id: `${documentId}:${page}:${sentences.length}`,
      documentId,
      paragraphId: `${page}:${paragraph}`,
      originalText: trimmed,
      kind: titleStarts.has(paragraphStarts[paragraph]) ? "heading" : "paragraph",
      regions: [{ page, boxes }],
    });
  }
  for (let i = 0; i < paragraphStarts.length; i++) {
    const start = paragraphStarts[i], end = paragraphStarts[i + 1] ?? text.length;
    const paragraph = text.slice(start, end);
    if (titleStarts.has(start)) {
      add(start, paragraph);
      continue;
    }
    for (const segment of segmenter.segment(paragraph)) {
      if (pending) pending.text += segment.segment;
      else pending = { start: start + segment.index, text: segment.segment };
      if (abbreviation.test(pending.text)) continue;
      add(pending.start, pending.text);
      pending = undefined;
    }
    if (pending) add(pending.start, pending.text);
    pending = undefined;
  }
  return { page, text, sentences, extractionVersion: PAGE_EXTRACTION_VERSION };
}
