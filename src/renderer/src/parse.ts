import type { Box, PageData, Sentence } from "../../shared/types";
export interface TextFragment {
  str: string;
  transform: number[];
  width: number;
  height: number;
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
function joinLines(items: TextFragment[]): Line[] {
  const lines: Line[] = [];
  for (const item of items) {
    if (!item.str.trim()) continue;
    const x = item.transform[4],
      y = item.transform[5],
      height = Math.max(item.height, Math.abs(item.transform[3]), 1);
    const fragment = {
      text: item.str,
      box: [x, y - height * 0.2, x + item.width, y + height * 0.85] as Box,
    };
    let line = lines.find(
      (l) =>
        Math.abs(l.y - y) < Math.max(2, Math.min(l.height, height) * 0.22) &&
        x <= l.right + height * 0.9 &&
        x + item.width >= l.x - height * 0.9,
    );
    if (!line) {
      line = { fragments: [], y, x, right: x + item.width, height };
      lines.push(line);
    }
    line.fragments.push(fragment);
    line.x = Math.min(line.x, x);
    line.right = Math.max(line.right, x + item.width);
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
): PageData {
  const lines = readingOrder(joinLines(items), width),
    spans: Span[] = [],
    paragraphStarts = [0];
  let text = "",
    previous: Line | undefined;
  for (const line of lines) {
    if (previous) {
      const columnChange = line.y > previous.y + previous.height;
      const paragraph =
        !columnChange &&
        (previous.y - line.y > previous.height * 1.8 ||
          line.height > previous.height * 1.2 ||
          previous.height > line.height * 1.2 ||
          line.x > previous.x + line.height * 1.4);
      if (text.endsWith("-") && !paragraph) {
        text = text.slice(0, -1);
        const span = spans.at(-1);
        if (span) span.end = Math.min(span.end, text.length);
      } else if (paragraph) {
        text += "\n\n";
        paragraphStarts.push(text.length);
      } else if (!/\s$/.test(text)) text += " ";
    }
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
      regions: [{ page, boxes }],
    });
  }
  for (const segment of segmenter.segment(text)) {
    if (pending) pending.text += segment.segment;
    else pending = { start: segment.index, text: segment.segment };
    if (abbreviation.test(pending.text)) continue;
    add(pending.start, pending.text);
    pending = undefined;
  }
  if (pending) add(pending.start, pending.text);
  return { page, text, sentences };
}
