import type { Translation } from "../shared/types";

// Read complete sentence objects without waiting for the enclosing JSON to finish.
export function translationStream(onSentence: (sentence: Translation) => void) {
  let buffer = "", cursor = 0, start = -1, depth = 0;
  let inString = false, escaped = false, inArray = false, ended = false;
  return (delta: string) => {
    buffer += delta;
    if (!inArray) {
      const match = /"translations"\s*:\s*\[/.exec(buffer);
      if (!match) return;
      cursor = match.index + match[0].length;
      inArray = true;
    }
    for (; cursor < buffer.length && !ended; cursor++) {
      const char = buffer[cursor];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === "{" ) {
        if (depth++ === 0) start = cursor;
      } else if (char === "}" && depth > 0 && --depth === 0) {
        let value: unknown;
        try {
          value = JSON.parse(buffer.slice(start, cursor + 1));
        } catch {
          continue;
        }
        if (value && typeof value === "object" && "id" in value && "text" in value &&
            typeof value.id === "string" && typeof value.text === "string" && value.text.trim()) {
          onSentence({ id: value.id, text: value.text });
        }
      } else if (char === "]" && depth === 0) ended = true;
    }
  };
}
