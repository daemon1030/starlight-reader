import {expect,it} from "vitest";
import {alignSentences} from "../src/renderer/src/sentenceAlignment";
import type {PageData} from "../src/shared/types";
const item=(str:string,x=10,y=80)=>({str,width:str.length*5,height:10,transform:[10,0,0,10,x,y]});
function page(texts:string[]):PageData {
 return {page:1,layoutVersion:1,text:texts.join(" "),sentences:texts.map((originalText,i)=>({id:`s${i}`,documentId:"paper",paragraphId:"p",kind:"paragraph",originalText,regions:[{page:1,boxes:[[10,65,400,95]]}]}))};
}
it("maps two sentences in the same paragraph to separate character ranges",()=>{
 const result=alignSentences(page(["First sentence.","Second sentence."]),[item("First sentence. Second sentence.")]);
 expect(result.sentences.map(s=>s.alignment)).toEqual(["exact","exact"]);
 const [a,b]=result.sentences.map(s=>s.regions[0].boxes[0]);
 expect(a[2]).toBeLessThan(b[0]);
 expect(result.sentences.map(s=>s.id)).toEqual(["s0","s1"]);
 expect(alignSentences(result,[])).toBe(result);
});
it("maps repeated sentences to successive occurrences",()=>{
 const result=alignSentences(page(["Same sentence.","Same sentence."]),[item("Same sentence. Same sentence.")]);
 expect(result.sentences[0].regions[0].boxes[0][0]).toBeLessThan(result.sentences[1].regions[0].boxes[0][0]);
});
it("matches ligatures and words hyphenated over lines",()=>{
 const result=alignSentences(page(["The fine-tuning results are significant."]),[item("The ﬁne-tun-",10,82),item("ing results are significant.",10,70)]);
 expect(result.sentences[0].alignment).toBe("exact");
 expect(result.sentences[0].regions[0].boxes).toHaveLength(2);
});
it("uses prose anchors around inline math without taking the entire paragraph",()=>{
 const result=alignSentences(page(["We compute $\\Theta^2$ for scoring.","Another sentence follows."]),[item("We compute Θ² for scoring. Another sentence follows.")]);
 expect(result.sentences.map(s=>s.alignment)).toEqual(["anchors","exact"]);
 expect(result.sentences[0].regions[0].boxes[0][2]).toBeLessThan(result.sentences[1].regions[0].boxes[0][0]);
});
it("does not invent sentence coordinates when the source text cannot be found",()=>{
 const result=alignSentences(page(["Unknown source sentence."]),[item("Unrelated words.")]);
 expect(result.sentences[0].alignment).toBe("unavailable");
 expect(result.sentences[0].regions).toEqual([]);
});
