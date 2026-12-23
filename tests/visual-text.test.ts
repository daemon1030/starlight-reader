import { expect, it } from "vitest";
import { hasLanguageText, tableTextPairs, visualTextSentences } from "../src/shared/visual-text";
import type { Sentence } from "../src/shared/types";
const sentence=(text:string,kind:Sentence["kind"]="caption"):Sentence=>({id:text,documentId:"p",paragraphId:"r",originalText:text,kind,regions:[],confidence:"high",sourceImage:"data:image/png;base64,AA=="});
it("omits tick values, measurements, units and standalone identifiers",()=>{
  for(const text of ["0.95","94.6%","(a)","10 ms","3.5 m/s","1.2 GFLOPs","GPT-4.1","$$x=2$$","---"]) expect(hasLanguageText(text),text).toBe(false);
  for(const text of ["Accuracy","Training steps","Top-5 accuracy","The score is 94.6%."]) expect(hasLanguageText(text),text).toBe(true);
});
it("extracts just table language without copying numeric cells or the table structure",()=>{
  const table="| Model | Score |\n| --- | --- |\n| Baseline | 0.8 |\n| Proposed | 0.9 |";
  const labels=visualTextSentences([sentence(table,"table")]);
  expect(labels.map(s=>s.originalText)).toEqual(["Model","Score","Baseline","Proposed"]);
  expect(labels.every(s=>s.kind==="caption"&&!s.sourceImage)).toBe(true);
  expect(tableTextPairs(table,table.replace("Model","모델").replace("Score","점수")).map(p=>p.text)).toEqual(["모델","점수","Baseline","Proposed"]);
});
it("keeps explanations and labels while removing graphic placeholders and unreadable guesses",()=>{
  const input=[sentence("[Figure]","figure"),sentence("0.95"),sentence("Accuracy"),sentence("Accuracy"),{...sentence("guess"),confidence:"uncertain" as const},sentence("$$x=2$$","equation")];
  const result=visualTextSentences(input);
  expect(result.map(s=>s.originalText)).toEqual(["Accuracy","$$x=2$$"]);
  expect(result[0].sourceImage).toBeUndefined();
});
it("keeps valid equations while rejecting invalid or uncertain math without copying images",()=>{
  const result=visualTextSentences([sentence("$$\\frac{x_1}{y^2}=1$$","equation"),sentence("x_1/y^2=1","equation"),sentence("$$\\frac{x}{$$","equation"),{...sentence("$$x=3$$","equation"),confidence:"uncertain"}]);
  expect(result).toHaveLength(1);
  expect(result[0].originalText).toBe("$$\\frac{x_1}{y^2}=1$$");
  expect(result[0].sourceImage).toBeUndefined();
});
