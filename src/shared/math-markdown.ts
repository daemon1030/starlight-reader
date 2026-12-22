import katex from "katex";

// remark-math needs display delimiters on their own lines; otherwise \tag is parsed as inline math.
export function normalizeMathMarkdown(text: string) {
  return text.replace(/```[\s\S]*?```|`[^`\n]+`|\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)/g,
    (match, dollars, brackets, inline) => {
      if (match.startsWith("`")) return match;
      if (inline !== undefined) return `$${inline}$`;
      return `\n\n$$\n${(dollars ?? brackets).trim()}\n$$\n\n`;
    });
}

export function validMathMarkdown(text: string, requireMath = false) {
  if (/\[(?:image|text|unknown|unreadable|illegible|missing)(?:\s+(?:icon|symbol|token))?\]/i.test(text)) return false;
  const expressions = [...normalizeMathMarkdown(text).matchAll(/\$\$([\s\S]*?)\$\$|\$([^$\n]+)\$/g)];
  if (requireMath && !expressions.length) return false;
  try {
    for (const expression of expressions) katex.renderToString(expression[1] ?? expression[2], {
      displayMode: expression[1] !== undefined, throwOnError: true,
      trust: false, strict: "error", maxExpand: 500, maxSize: 20,
    });
    return true;
  } catch { return false; }
}
