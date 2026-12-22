import { describe, expect, it } from "vitest";
import { buildPage, type TextFragment } from "../src/renderer/src/parse";
import { PAGE_EXTRACTION_VERSION } from "../src/shared/types";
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

  it("omits isolated page numbers at the margins but retains section and equation numbers", () => {
    const page = buildPage("test", 1, [
      fragment("1", 108, 337, 6, 12),
      fragment("INTRODUCTION", 127, 337, 100, 12),
      fragment("The equation is", 108, 300, 90),
      fragment("x = 1 + y", 200, 280, 100),
      fragment("(1)", 475, 280, 18),
      fragment("1", 303, 32, 5),
    ], 612, 792);
    expect(page.text).toContain("1 INTRODUCTION");
    expect(page.text).toContain("x = 1 + y");
    expect(page.text).toContain("(1)");
    expect(page.text.trim().endsWith("(1)")).toBe(true);
    expect(page.sentences.flatMap((s) => s.regions.flatMap((r) => r.boxes))
      .every((box) => box[1] > 40)).toBe(true);
    expect(page.extractionVersion).toBe(PAGE_EXTRACTION_VERSION);
  });

  it("does not delete numeric content in a formula near the bottom margin", () => {
    const page = buildPage("test", 1, [
      fragment("x =", 190, 32, 25), fragment("1", 218, 32, 5),
      fragment("+ y", 230, 32, 30), fragment("(2)", 470, 32, 18),
    ], 612, 792);
    expect(page.text).toContain("x = 1 + y");
    expect(page.text).toContain("(2)");
  });

  it("removes raised author and prose footnote markers, including footnote labels", () => {
    const page = buildPage("test", 1, [
      fragment("Shuo Li", 114, 647, 33.5),
      fragment("˚", 147.5, 651, 4.8, 7),
      fragment(", Tao Ji", 153, 647, 30),
      fragment("1", 183, 651, 3.5, 7),
      fragment("Yuran Wang, Tao Gui", 114, 625, 156),
      fragment(":", 270, 628.6, 3.5, 7),
      fragment("We validate its effectiveness.", 144, 372, 96),
      fragment("1", 240, 375.6, 3.5, 7),
      fragment("˚", 118, 88, 4.8, 6),
      fragment("Equal contributions.", 126, 84, 73, 9),
      fragment("1", 120, 66, 3, 6),
      fragment("Our code will be made available.", 124, 62, 207, 9),
    ], 612, 792);
    expect(page.text).not.toMatch(/[˚:]|\b1\b/);
    expect(page.text).toContain("Shuo Li");
    expect(page.text).toContain("effectiveness.");
    expect(page.text).toContain("Equal contributions.");
    expect(page.text).toContain("Our code will be made available.");
  });

  it("retains mathematical superscripts, multiplication and degree symbols", () => {
    const page = buildPage("test", 1, [
      fragment("E = mc", 100, 500, 40),
      fragment("2", 140, 504, 3.5, 7),
      fragment("x", 100, 470, 5),
      fragment("*", 110, 470, 5),
      fragment("y = 2", 120, 470, 35),
      fragment("sin", 100, 440, 15),
      fragment("30", 120, 440, 10),
      fragment("°", 130, 444, 3.5, 7),
      fragment("The angle is 30", 100, 400, 80),
      fragment("°", 180, 404, 3.5, 7),
      fragment("We use matrix U", 100, 370, 80),
      fragment("†", 180, 374, 3.5, 7),
    ], 612, 792);
    expect(page.text).toContain("2");
    expect(page.text).toContain("*");
    expect(page.text).toContain("°");
    expect(page.text.match(/°/g)).toHaveLength(2);
    expect(page.text).toContain("†");
  });

  it("omits rotated side watermarks without removing vertical table labels", () => {
    const watermark = (str: string, x: number): TextFragment => ({
      str, transform: [0, 20, -20, 0, x, 232], width: 347, height: 20,
    });
    const page = buildPage("test", 1, [
      fragment("Actual scientific content.", 108, 600),
      watermark("arXiv:2410.11302v1 [cs.CV] 15 Oct 2024", 32),
      watermark("PREPRINT", 590),
      { ...watermark("Measured value", 200), width: 60 },
    ], 612, 792);
    expect(page.text).not.toMatch(/arXiv|PREPRINT/);
    expect(page.text).toContain("Actual scientific content.");
    expect(page.text).toContain("Measured value");
  });

  it("joins a small-caps hyphenated title and sends the entire title as one sentence", () => {
    const page = buildPage("test", 1, [
      fragment("H", 108, 698, 12.4, 17.2),
      fragment("AVE THE VISION-LANGUAGE MODELS LOST CONFI", 121, 698, 375, 13.8),
      fragment("-", 497, 698, 5.7, 17.2),
      fragment("DENCE", 108, 678, 49.3, 13.8),
      fragment("? A STUDY OF SYCOPHANCY IN VLMS", 158, 678, 285, 17.2),
      fragment("Shuo Li, Tao Ji", 114, 647, 70),
      fragment("The abstract follows.", 144, 550, 250),
    ], 612, 792);
    expect(page.sentences[0].originalText).toBe("HAVE THE VISION-LANGUAGE MODELS LOST CONFIDENCE? A STUDY OF SYCOPHANCY IN VLMS");
    expect(page.sentences[0].regions[0].boxes.some((box) => box[1] > 690)).toBe(true);
    expect(page.sentences[0].regions[0].boxes.some((box) => box[1] < 678)).toBe(true);
    expect(page.sentences[1].originalText).toBe("Shuo Li, Tao Ji");
  });

  it("keeps subtraction and hyphens across different columns", () => {
    const page = buildPage("test", 1, [
      fragment("x = alpha-", 100, 500), fragment("beta", 100, 488),
      fragment("Other text-", 100, 450), fragment("New paragraph", 160, 420),
    ], 612, 792);
    expect(page.text).toContain("alpha-");
    expect(page.text).toContain("text-");
  });
});
