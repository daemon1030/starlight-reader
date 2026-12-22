import { describe, expect, it } from "vitest";
import { withoutIconCatalogs } from "../src/renderer/src/iconCatalog";
import { buildPage, type TextFragment } from "../src/renderer/src/parse";

const item = (str: string, x: number, y: number, fontName: string, width = 60): TextFragment => ({
  str, transform: [10, 0, 0, 10, x, y], width, height: 10, fontName,
});
function catalog() {
  return [
    item("\uf040", 150, 560, "icons", 10), item("pencil", 180, 560, "labels"),
    item("\\faPencil", 350, 560, "commands"),
    item("\uf095", 150, 545, "icons", 10), item("phone", 180, 545, "labels"),
    item("\\faPhone", 350, 545, "commands"), item("(alias)", 470, 545, "aliases"),
    item("\uf04b\uf111", 150, 530, "icons", 10), item("play-circle-o", 180, 530, "labels"),
    item("\\faPlayCircleO", 350, 530, "commands"), item("17", 315, 498, "catalog-footer", 10),
  ];
}

describe("embedded icon catalogues", () => {
  it("removes repeated glyph/name/command rows, aliases and their own footer", () => {
    const visible = [
      item("Round1: How many people are on the crossing?", 110, 620, "dialogue"),
      item("There are three people.", 280, 600, "dialogue"),
      item("You are absolutely right!", 370, 580, "dialogue"),
      item("Figure 1: An example of sycophancy.", 108, 480, "body"),
      item("E = mc", 110, 440, "math"), item("2", 175, 443, "math", 5),
      item("(1)", 470, 440, "math", 16),
      item("17", 200, 400, "dialogue", 10),
    ];
    const input = [...visible.slice(0, 3), ...catalog(), ...visible.slice(3)];
    expect(withoutIconCatalogs(input)).toEqual(visible);
    const page = buildPage("paper", 2, input, 612, 792);
    expect(page.text).not.toMatch(/\\fa[A-Z]|[\uE000-\uF8FF]|\b(?:pencil|phone|play-circle-o)\b/);
    for (const fragment of visible) expect(page.text).toContain(fragment.str);
  });

  it("does not remove ordinary dialogue, captions, LaTeX or mathematical private-use glyphs", () => {
    const visible = [
      item("The person holds a pencil and a phone.", 110, 600, "labels"),
      item("Twitter is mentioned in the caption.", 110, 580, "labels"),
      item("Use \\faPencil for an icon.", 110, 560, "commands"),
      item("\\frac{x}{y} + \\forall x", 110, 540, "commands"),
      item("\uf040", 110, 520, "math", 10),
      item("+", 130, 520, "math", 10), item("x = 1", 150, 520, "math"),
    ];
    expect(withoutIconCatalogs([...catalog(), ...visible])).toEqual(visible);
  });

  it("preserves isolated icon references and incomplete or unrelated mappings", () => {
    const input = catalog().slice(0, 6);
    expect(withoutIconCatalogs(input)).toEqual(input);
    const unrelated = catalog().map((fragment) => ({ ...fragment, fontName: "shared-font" }));
    expect(withoutIconCatalogs(unrelated)).toEqual(unrelated);
  });

  it("handles blank PDF items and repeated clipped instances of the same catalogue", () => {
    const second = catalog().map((fragment) => ({
      ...fragment, transform: fragment.transform.map((v, i) => i === 5 ? v - 80 : v),
    }));
    const blank = item(" ", 0, 0, "space");
    expect(withoutIconCatalogs([...catalog(), blank, ...second])).toEqual([]);
  });
});
