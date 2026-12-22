import type { TextFragment } from "./parse";

interface CatalogRow {
  start: number;
  command: number;
  name: string;
}
const iconGlyph = /^[\uE000-\uF8FF?+]{1,4}$/u;
const privateGlyph = /[\uE000-\uF8FF]/u;
const alias = /^\(alias?\)?$/i;

// Clipped icon PDFs can expose their entire reference sheet to getTextContent.
// Require repeated three-column mappings, not a blacklist of ordinary words,
// private-use characters, or backslash commands (which may be mathematics).
export function withoutIconCatalogs(items: TextFragment[]): TextFragment[] {
  const text = items.filter((item) => item.str.trim());
  const groups = new Map<string, CatalogRow[]>();
  for (let i = 2; i < text.length; i++) {
    const command = text[i], name = text[i - 1], glyph = text[i - 2];
    const match = /^\\fa([A-Z][A-Za-z0-9]*)$/.exec(command.str.trim());
    if (!match || !iconGlyph.test(glyph.str.trim())) continue;
    if (name.str.trim().replace(/-/g, "").toLowerCase() !== match[1].toLowerCase()) continue;
    const fonts = [glyph.fontName, name.fontName, command.fontName];
    if (fonts.some((font) => !font) || new Set(fonts).size !== 3) continue;
    const size = Math.max(command.height, 1);
    if (Math.abs(glyph.transform[5] - command.transform[5]) > size * 0.25 ||
        Math.abs(name.transform[5] - command.transform[5]) > size * 0.25 ||
        Math.abs(glyph.height - command.height) > size * 0.1 ||
        Math.abs(name.height - command.height) > size * 0.1) continue;
    if (glyph.transform[4] >= name.transform[4] || name.transform[4] >= command.transform[4]) continue;
    const key = fonts.join(":");
    const rows = groups.get(key) ?? [];
    rows.push({ start: i - 2, command: i, name: match[1] });
    groups.set(key, rows);
  }
  const excluded = new Set<number>();
  for (const rows of groups.values()) {
    if (new Set(rows.map((row) => row.name)).size < 3 ||
        !rows.some((row) => privateGlyph.test(text[row.start].str))) continue;
    for (const row of rows) {
      for (let i = row.start; i <= row.command; i++) excluded.add(i);
      const command = text[row.command], size = Math.max(command.height, 1);
      let next = row.command + 1;
      if (text[next] && alias.test(text[next].str.trim()) &&
          Math.abs(text[next].transform[5] - command.transform[5]) < size * 0.3) {
        excluded.add(next++);
      }
      const footer = text[next];
      if (!footer || !/^\d{1,3}$/.test(footer.str.trim())) continue;
      const down = command.transform[5] - footer.transform[5];
      const left = command.transform[4] - footer.transform[4];
      // Reference-sheet footers immediately follow the final catalogue row,
      // in a separate font, about three line heights below and to its left.
      if (footer.fontName && footer.fontName !== command.fontName &&
          footer.fontName !== text[row.start].fontName &&
          footer.fontName !== text[row.start + 1].fontName &&
          Math.abs(footer.height - command.height) < size * 0.1 &&
          down > size * 2 && down < size * 4 && left > size * 2 && left < size * 5) {
        excluded.add(next);
      }
    }
  }
  return text.filter((_, i) => !excluded.has(i));
}
