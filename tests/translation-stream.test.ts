import { describe, expect, it } from "vitest";
import { translationStream } from "../src/main/translation-stream";
import type { Translation } from "../src/shared/types";

describe("sentence streaming", () => {
  it("emits complete sentences before the page response finishes", () => {
    const received: Translation[] = [];
    const push = translationStream((sentence) => received.push(sentence));
    push('{"translations":[{"id":"one","text":"첫 문장"},');
    expect(received).toEqual([{ id: "one", text: "첫 문장" }]);
    push('{"id":"two","text":"두 번째');
    expect(received).toHaveLength(1);
    push(' 문장"}]}');
    expect(received[1]).toEqual({ id: "two", text: "두 번째 문장" });
  });

  it("handles every chunk boundary, escaped quotes, braces and Unicode escapes", () => {
    const sentences = [
      { id: "one", text: '인용: "결과"와 수식 {x} \\ [y].' },
      { id: "two", text: "다음 문장\n줄바꿈" },
    ];
    const json = JSON.stringify({ translations: sentences }).replace("다음", "\\uB2E4\\uC74C");
    for (let split = 0; split <= json.length; split++) {
      const received: Translation[] = [];
      const push = translationStream((sentence) => received.push(sentence));
      push(json.slice(0, split));
      push(json.slice(split));
      expect(received).toEqual(sentences);
    }
    const received: Translation[] = [];
    const push = translationStream((sentence) => received.push(sentence));
    for (const char of json) push(char);
    expect(received).toEqual(sentences);
  });

  it("ignores malformed items and unfinished strings", () => {
    const received: Translation[] = [];
    const push = translationStream((sentence) => received.push(sentence));
    push('```json\n{"translations":[{"id":2,"text":"invalid"},{"id":"blank","text":" "},{"id":"ok","text":"정상"},{"id":"unfinished","text":"미완성');
    expect(received).toEqual([{ id: "ok", text: "정상" }]);
  });
});
