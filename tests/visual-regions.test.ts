import { expect, it } from "vitest";
import { detectVisualRegions, graphicalBounds, insideRegion } from "../src/renderer/src/visualRegions";
import type { TextFragment } from "../src/renderer/src/parse";
import { bodyPage, mergeVisualResult, isExcludedVisualContent, needsVisualTranslation } from "../src/shared/visual-page";
import type { PageData, VisualResult } from "../src/shared/types";

const text=(str:string,x:number,y:number,width=60):TextFragment=>({str,width,height:10,transform:[10,0,0,10,x,y]});
it("hides cached figure and table labels while keeping surrounding captions",()=>{
  const page:PageData={page:1,text:"",sentences:[],visualRegions:[{id:"fig",kind:"figure",box:[.1,.1,.8,.5],text:"Axis"},{id:"tab",kind:"table",box:[.1,.7,.8,.9],text:"Model"}]};
  const sentence={id:"label",documentId:"p",paragraphId:"a",originalText:"Axis",regions:[]};
  expect(isExcludedVisualContent(page,{...sentence,visualRegionId:"fig"})).toBe(true);
  expect(isExcludedVisualContent(page,{...sentence,sourceBox:[.2,.2,.4,.3]})).toBe(true);
  expect(isExcludedVisualContent(page,{...sentence,kind:"caption",sourceBox:[.1,.55,.8,.6]})).toBe(false);
  expect(isExcludedVisualContent(page,{...sentence,visualRegionId:"tab"})).toBe(true);
  expect(page.visualRegions!.filter(needsVisualTranslation).map(r=>r.id)).toEqual([]);
});
it("isolates aligned numeric tables while leaving surrounding prose and captions in the body",()=>{
  const body=text("The method improves accuracy.",60,740,230);
  const caption=text("Table 1. Evaluation results.",60,680,220);
  const cells=[text("Model",60,650),text("Score",200,650,40),text("Baseline",60,630),text("0.8",200,630,20),text("Proposed",60,610),text("0.9",200,610,20)];
  const regions=detectVisualRegions([body,caption,...cells],612,792,[]);
  expect(regions).toHaveLength(1);expect(regions[0].kind).toBe("table");
  expect(cells.every(item=>insideRegion(item,regions[0].box,612,792))).toBe(true);
  expect(insideRegion(body,regions[0].box,612,792)).toBe(false);
  expect(insideRegion(caption,regions[0].box,612,792)).toBe(false);
});
it("does not mistake two prose columns or a page background for a table or figure",()=>{
  const items=Array.from({length:8},(_,i)=>[text(`Left column sentence ${i}.`,50,700-i*14,220),text(`Right column sentence ${i}.`,320,700-i*14,220)]).flat();
  expect(detectVisualRegions(items,612,792,[[0,0,612,792]])).toEqual([]);
});
it("recognizes a one-row table with aligned named headers",()=>{
  expect(detectVisualRegions([text("Model",60,650),text("Score",200,650,40),text("Baseline",60,630),text("0.8",200,630,20)],612,792,[])).toHaveLength(1);
});
it("keeps prose with inline math in the body and detects a separate display equation",()=>{
  const prose=text("The value x=1 is fixed.",60,350,180), formula=text("x + y = 1",60,300,100);
  const regions=detectVisualRegions([prose,formula],612,792,[]);
  expect(regions).toHaveLength(1);
  expect(regions[0].kind).toBe("equation");
  expect(insideRegion(prose,regions[0].box,612,792)).toBe(false);
  expect(insideRegion(formula,regions[0].box,612,792)).toBe(true);
});
it("detects embedded graphics and reserves full-page OCR for image-only scans",()=>{
  const items=[text("A body sentence that can be translated now.",50,740,260)];
  const image=detectVisualRegions(items,612,792,[[320,400,500,550]]);
  expect(image).toHaveLength(1);expect(image[0].kind).toBe("figure");
  expect(image[0].box[2]-image[0].box[0]).toBeLessThan(.4);
  expect(detectVisualRegions([],612,792,[[0,0,612,792]])[0]).toMatchObject({kind:"scan",box:[0,0,1,1]});
});
it("tracks saved transforms and repeated images when locating graphic bounds",()=>{
  const ops={save:1,restore:2,transform:3,paintImageXObject:4,paintImageXObjectRepeat:5};
  expect(graphicalBounds({fnArray:[1,3,4,2,5],argsArray:[[],[100,0,0,50,20,30],[],[],["img",10,20,[200,300,220,300]]]},ops)).toEqual([[20,30,120,80],[200,300,210,320],[220,300,230,320]]);
});
it("merges each completed region without changing body sentence IDs or body cache input",()=>{
  const body={id:"body",documentId:"p",paragraphId:"a",originalText:"Body.",regions:[]};
  const placeholder={...body,id:"table",visualRegionId:"v",originalText:"Raw table"};
  const page:PageData={page:1,text:"Body.",visualVersion:1,sentences:[body,placeholder]};
  const result:VisualResult={regionId:"v",sentences:[{...placeholder,id:"table-result",originalText:"| Data |"}],translations:[{id:"table-result",text:"| 자료 |"}]};
  const merged=mergeVisualResult(page,result);
  expect(merged.sentences.map(s=>s.id)).toEqual(["body","table-result"]);
  expect(bodyPage(page).sentences).toEqual(bodyPage(merged).sentences);
  expect(merged.completedVisualRegions).toEqual(["v"]);
  expect(merged.text).toContain("| Data |");
  expect(mergeVisualResult(merged,result).sentences).toHaveLength(2);
});

it("detects text-only figure labels near a caption without swallowing the second column",()=>{
  const labels=[text("100",65,700,15),text("Accuracy",125,690,40),text("75",65,680,11),text("50",65,660,11),text("Epoch",135,645,25),text("0",85,630,5),text("20",160,630,10)];
  const prose=[text("The experimental setup is described in this section.",305,700,215),text("Training accuracy increased steadily over time.",305,680,215),text("The results are discussed in the next section.",60,580,220)];
  const caption=text("Figure 1: Accuracy across training epochs.",60,610,220);
  const regions=detectVisualRegions([...labels,...prose,caption],595,842,[]);
  expect(labels.every(item=>regions.some(r=>insideRegion(item,r.box,595,842)))).toBe(true);
  expect([...prose,caption].every(item=>!regions.some(r=>insideRegion(item,r.box,595,842)))).toBe(true);
});
