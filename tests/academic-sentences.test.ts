import { expect, it } from "vitest";
import { academicSentences } from "../src/shared/academic-sentences";
import type { ContentKind, PageData } from "../src/shared/types";
function page(text: string, kind: ContentKind = "paragraph"): PageData {
  return {page:1,text,layoutVersion:1,sentences:[{id:"block",documentId:"paper",paragraphId:"paragraph",kind,confidence:"high",originalText:text,regions:[]}]};
}
it("streams individual sentences while preserving their shared paragraph and stable IDs", () => {
  const result=academicSentences(page("The model sees three people. It then agrees with the user. This is sycophancy."));
  expect(result.sentences.map(s=>s.originalText)).toEqual(["The model sees three people.","It then agrees with the user.","This is sycophancy."]);
  expect(result.sentences.map(s=>s.id)).toEqual(["block","block:sentence:1","block:sentence:2"]);
  expect(new Set(result.sentences.map(s=>s.paragraphId)).size).toBe(1);
  expect(academicSentences(result)).toBe(result);
});
it("keeps abbreviations, decimals, code and math together without stripping superscripts", () => {
  const result=academicSentences(page("See Fig. 1 and Eq. 2 for $x^{2}+1.2 > 0$. Accuracy is 94.6%. The area is 3 m² and x²; use `f(x. y)` unchanged."));
  expect(result.sentences.map(s=>s.originalText)).toEqual(["See Fig. 1 and Eq. 2 for $x^{2}+1.2 > 0$.","Accuracy is 94.6%.","The area is 3 m² and x²; use `f(x. y)` unchanged."]);
});
it("removes footnote callouts but preserves section numbers and footnote content", () => {
  const result=academicSentences(page("We request the incorrect answer². Results follow.¹\n¹ Our code will be released."));
  expect(result.text).not.toMatch(/[¹²]/);
  expect(result.text).toContain("Our code will be released.");
  expect(academicSentences(page("2.1 Data Processing","heading")).sentences[0].originalText).toBe("2.1 Data Processing");
  expect(academicSentences(page("Shuo Li*, Tao Ji†\nlab@example.org")).text).toBe("Shuo Li, Tao Ji lab@example.org");
});
it("keeps dialogue, tables, equations and uncertain original regions as whole blocks", () => {
  for(const kind of ["dialogue","table","equation","caption"] as const) {
    const original=page("First. Second.",kind);
    expect(academicSentences(original).sentences).toEqual(original.sentences);
  }
  const uncertain=page("First. Second."); uncertain.sentences[0].confidence="uncertain";
  expect(academicSentences(uncertain).sentences).toEqual(uncertain.sentences);
});
