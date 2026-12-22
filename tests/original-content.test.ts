import {expect,it} from "vitest";
import {academicSentences} from "../src/shared/academic-sentences";
import {metadataIds,originalContent} from "../src/shared/original-content";
import type {PageData,Sentence} from "../src/shared/types";
const sentence=(id:string,text:string,kind:Sentence["kind"]="paragraph"):Sentence=>({id,documentId:"paper",paragraphId:id,originalText:text,kind,regions:[]});
it("preserves authors and affiliations while retaining translation of the title and explanation",()=>{
 const sentences=[sentence("title","A Study of Models","heading"),sentence("authors","Alice Smith, Bob Jones"),sentence("lab","Fudan NLP Lab"),sentence("mail","lab@example.org"),sentence("abstract","Abstract","heading"),sentence("body","The models agree with users.")];
 const page:PageData={page:1,layoutVersion:1,sentenceVersion:1,text:"",sentences};
 expect([...metadataIds(page)]).toEqual(["authors","lab","mail"]);
 expect(originalContent(sentences[1],page)).toBe(true);
 expect(originalContent(sentences[0],page)).toBe(false);
 expect(originalContent(sentences[5],page)).toBe(false);
 expect(academicSentences(page).sentences[1].kind).toBe("metadata");
});
it("keeps standalone identifiers and placeholders without skipping scientific explanation",()=>{
 for(const text of ["https://example.org/code","alice@example.org","{Response...}","Gemini: 3.","94.6%"])
   expect(originalContent(sentence("literal",text))).toBe(true);
 expect(originalContent(sentence("body","Accuracy improves to 94.6%."))).toBe(false);
});
