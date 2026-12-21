import { describe, expect, it } from "vitest";
import { buildPage, type TextFragment } from "../src/renderer/src/parse";
const fragment = (
  str: string,
  x: number,
  y: number,
  width = 180,
  height = 10,
): TextFragment => ({
  str,
  transform: [height, 0, 0, height, x, y],
  width,
  height,
});
describe("PDF reading order", () => {
  it("preserves two columns even when baselines match", () => {
    const items: TextFragment[] = [];
    for (let i = 0; i < 6; i++) {
      items.push(fragment(`Left line ${i}.`, 70, 700 - i * 14, 215));
      items.push(fragment(`Right line ${i}.`, 305, 700 - i * 14, 215));
    }
    const page = buildPage("test", 1, items, 595);
    expect(page.text.indexOf("Left line 5")).toBeLessThan(
      page.text.indexOf("Right line 0"),
    );
  });
  it("does not split figure abbreviations and computes sentence-specific regions", () => {
    const page = buildPage(
      "test",
      1,
      [fragment("See Fig. 1. It works.", 70, 700, 190)],
      595,
    );
    expect(page.sentences.map((s) => s.originalText)).toEqual([
      "See Fig. 1.",
      "It works.",
    ]);
    expect(page.sentences[0].regions[0].boxes[0][2]).toBeLessThan(
      page.sentences[1].regions[0].boxes[0][2],
    );
  });
  it("joins line-break hyphens", () => {
    const page = buildPage(
      "test",
      1,
      [
        fragment("A novel tech-", 70, 710),
        fragment("nique improves results.", 70, 698),
      ],
      595,
    );
    expect(page.text).toContain("technique");
  });
});
