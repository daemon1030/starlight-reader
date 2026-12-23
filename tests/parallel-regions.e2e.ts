import { test, expect, _electron as electron } from "@playwright/test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

function fixturePdf(scan=false,pageCount=2,math=false) {
  const content=scan?"q 612 0 0 792 0 0 cm /Im0 Do Q":
    "BT /F1 12 Tf 60 740 Td (The proposed method improves accuracy.) Tj ET " +
    "BT /F1 10 Tf 60 650 Td (Model) Tj 140 0 Td (Score) Tj ET " +
    "BT /F1 10 Tf 60 630 Td (Baseline) Tj 140 0 Td (0.8) Tj ET " +
    "BT /F1 10 Tf 60 610 Td (Proposed) Tj 140 0 Td (0.9) Tj ET " +
    "q 120 0 0 70 340 520 cm /Im0 Do Q " +
    "BT /F1 10 Tf 350 550 Td (Training label) Tj ET " +
    "BT /F1 10 Tf 340 495 Td (Figure 1. Overall results.) Tj ET " +
    "BT /F1 12 Tf 60 400 Td (Results remain consistent across experiments.) Tj ET" +
    (math?" BT /F1 12 Tf 60 350 Td (The value x=1 is fixed.) Tj ET BT /F1 12 Tf 60 300 Td (x + y = 1) Tj ET":"");
  const kids=Array.from({length:scan?1:pageCount},(_,i)=>`${i===0?3:6+i} 0 R`).join(" ");
  const objects=["<< /Type /Catalog /Pages 2 0 R >>",`<< /Type /Pages /Kids [${kids}] /Count ${scan?1:pageCount} >>`,
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> /XObject << /Im0 6 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",`<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length 7 >>\nstream\nFF0000>\nendstream"];
  if(!scan) for(let i=1;i<pageCount;i++) objects.push(objects[2]);
  let pdf="%PDF-1.4\n";const offsets=[0];
  objects.forEach((object,index)=>{offsets.push(pdf.length);pdf+=`${index+1} 0 obj\n${object}\nendobj\n`;});
  const xref=pdf.length;
  return pdf+`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

test("shows original standalone equations with LaTeX copy and keeps inline math formatted",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"starlight-math-"));
  const file=join(dir,"math.pdf");await writeFile(file,fixturePdf(false,1,true));
  const application=await electron.launch({args:["."],env:{...process.env,FOLIO_TEST_DATA:dir}});
  try {
    const screen=await application.firstWindow();
    await expect(screen.getByRole("button",{name:"PDF 열기",exact:true}).last()).toBeVisible();
    await application.evaluate(()=>{
      const stream=(value:unknown)=>new Response(`data: ${JSON.stringify({type:"response.output_text.delta",delta:JSON.stringify(value)})}\n\ndata: {"type":"response.completed"}\n\n`);
      globalThis.fetch=(async(_url:unknown,init?:RequestInit)=>{
        const request=JSON.parse(String(init?.body));
        if(String(request.instructions).startsWith("Read the VISIBLE")) {
          if(request.instructions.includes("equation crop")) return stream({no_text:false,blocks:[{kind:"equation",text:"$$\\frac{x_1}{y^2}=1$$",confidence:"high",box:{left:.05,top:.05,right:.95,bottom:.95}}]});
          return stream({no_text:true,blocks:[]});
        }
        const input=JSON.parse(request.input[0].content);
        return stream({translations:input.sentences.map((s:{id:string;text:string})=>({id:s.id,text:s.text.replace(/The value x=(.+?) is fixed\./,"값 $x=$1$은 고정됩니다.")}))});
      }) as typeof fetch;
    });
    const paper=await screen.evaluate(async file=>{
      await window.folio.saveApiKey("sk-test-only");
      const settings=await window.folio.getSettings();
      await window.folio.saveSettings({...settings,provider:"openai",model:"test",autoTranslate:false});
      return (await window.folio.importPaths([file]))[0];
    },file);
    await screen.reload();
    await expect.poll(async()=> (await screen.evaluate(id=>window.folio.loadPages(id),paper.id)).length).toBe(1);
    const pane=screen.locator('.translated-paper[data-page="1"]');
    await screen.locator('.reader-page-card[data-page="1"] .translation-action-rail').getByRole("button",{name:"페이지 번역",exact:true}).click();
    await expect(pane.getByRole("img",{name:"원본 수식",exact:true})).toHaveCount(1);
    await expect(pane.locator(".academic-equation .katex-display")).toHaveCount(0);
    const copy=pane.getByRole("button",{name:"수식 LaTeX 복사",exact:true});
    await expect(copy).toBeEnabled();
    await screen.evaluate(()=>Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async(text:string)=>{(window as typeof window & {copiedEquation?:string}).copiedEquation=text;}}}));
    await copy.click();
    await expect(copy).toContainText("복사됨");
    expect(await screen.evaluate(()=>(window as typeof window & {copiedEquation?:string}).copiedEquation)).toBe("$$\\frac{x_1}{y^2}=1$$");
    await expect(pane.locator(".academic-paragraph .katex")).toHaveCount(1);
    await expect(pane).not.toContainText("Training label");
    await expect(pane.locator(".katex-error")).toHaveCount(0);
    await screen.reload();
    await expect(pane.getByRole("img",{name:"원본 수식",exact:true})).toHaveCount(1);
    await expect(pane.getByRole("button",{name:"수식 LaTeX 복사",exact:true})).toBeEnabled();
    await expect(pane.locator(".academic-paragraph .katex")).toHaveCount(1);
  } finally { await application.close(); }
});

for (const concurrency of [3,10]) test(`translates ${concurrency} pages concurrently and starts a queued page before an earlier page finishes`,async()=>{
  const pageCount=concurrency+2;
  const dir=await mkdtemp(join(tmpdir(),"starlight-pages-"));
  const file=join(dir,"pages.pdf");await writeFile(file,fixturePdf(false,pageCount));
  const application=await electron.launch({args:["."],env:{...process.env,FOLIO_TEST_DATA:dir}});
  try {
    const screen=await application.firstWindow();
    await expect(screen.getByRole("button",{name:"PDF 열기",exact:true}).last()).toBeVisible();
    await application.evaluate(()=>{
      const state=globalThis as typeof globalThis & { bodies:Array<()=>void> };
      state.bodies=[];
      const stream=(value:unknown)=>new Response(`data: ${JSON.stringify({type:"response.output_text.delta",delta:JSON.stringify(value)})}\n\ndata: {"type":"response.completed"}\n\n`);
      globalThis.fetch=(async(_url:unknown,init?:RequestInit)=>{
        const request=JSON.parse(String(init?.body));
        if(String(request.instructions).startsWith("Read the VISIBLE")) return stream({no_text:true,blocks:[]});
        const input=JSON.parse(request.input[0].content);
        return new Promise<Response>(resolve=>state.bodies.push(()=>resolve(stream({translations:input.sentences.map((s:{id:string;text:string})=>({id:s.id,text:"병렬로 번역한 본문입니다. "+(s.text.match(/⟦SL\d+⟧/g)??[]).join(" ")}))}))));
      }) as typeof fetch;
    });
    const paper=await screen.evaluate(async file=>{
      await window.folio.saveApiKey("sk-test-only");
      const settings=await window.folio.getSettings();
      await window.folio.saveSettings({...settings,provider:"openai",model:"test",autoTranslate:false,translationConcurrency:3});
      return (await window.folio.importPaths([file]))[0];
    },file);
    await screen.reload();
    await expect.poll(async()=> (await screen.evaluate(id=>window.folio.loadPages(id),paper.id)).length).toBe(pageCount);
    await screen.getByRole("button",{name:"환경 설정",exact:true}).click();
    const input=screen.getByRole("spinbutton",{name:"동시 번역 페이지 수",exact:true});
    await input.fill(String(concurrency));
    await input.press("Enter");
    await expect.poll(()=>screen.evaluate(async()=>(await window.folio.getSettings()).translationConcurrency)).toBe(concurrency);
    await screen.getByRole("button",{name:"닫기",exact:true}).click();
    await screen.reload();
    await expect(screen.locator('.reader-page-card[data-page="1"]')).toBeVisible();
    await screen.locator('.reader-page-card[data-page="1"] .translation-action-rail').getByRole("button",{name:"모든 페이지 시작",exact:true}).click();
    const count=()=>application.evaluate(()=>(globalThis as typeof globalThis & {bodies:Array<()=>void>}).bodies.length);
    // No body response has completed: all configured requests must already be running.
    await expect.poll(count).toBe(concurrency);
    await application.evaluate(()=>(globalThis as typeof globalThis & {bodies:Array<()=>void>}).bodies[1]());
    await expect(screen.locator('.translated-paper[data-page="2"]')).toContainText("병렬로 번역한 본문입니다.");
    await expect(screen.locator('.translated-paper[data-page="1"]')).not.toContainText("병렬로 번역한 본문입니다.");
    await expect.poll(count).toBe(concurrency+1);
    await application.evaluate((_,index)=>(globalThis as typeof globalThis & {bodies:Array<()=>void>}).bodies[index](),concurrency);
    await expect.poll(count).toBe(pageCount);
    await application.evaluate(()=>(globalThis as typeof globalThis & {bodies:Array<()=>void>}).bodies.forEach(finish=>finish()));
    for(let page=1;page<=pageCount;page++) {
      const pane=screen.locator(`.translated-paper[data-page="${page}"]`);
      await expect(pane).toContainText("병렬로 번역한 본문입니다.");
      await expect(pane.getByRole("status")).toHaveCount(0);
    }
  } finally { await application.close(); }
});

for(const scan of [false,true]) test(scan?"OCRs an image-only scan while preserving the normal text fast path":"shows body translation while table and image requests are pending, then restores each cache",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"starlight-regions-"));
  const file=join(dir,"regions.pdf");await writeFile(file,fixturePdf(scan));
  const application=await electron.launch({args:["."],env:{...process.env,FOLIO_TEST_DATA:dir}});
  try {
    const screen=await application.firstWindow();
    await expect(screen.getByRole("button",{name:"PDF 열기",exact:true}).last()).toBeVisible();
    await application.evaluate(()=>{
      type TestState=typeof globalThis & { finishRegions?:Array<()=>void>; visualFailure?:boolean; calls?:Array<{visual:boolean;text:string}> };
      const state=globalThis as TestState;
      state.finishRegions=[];state.calls=[];
      const stream=(value:unknown)=>new Response(`data: ${JSON.stringify({type:"response.output_text.delta",delta:JSON.stringify(value)})}\n\ndata: {"type":"response.completed"}\n\n`);
      globalThis.fetch=(async (_url:unknown,init?:RequestInit)=>{
        const req=JSON.parse(String(init?.body));
        if(String(req.instructions).startsWith("Read the VISIBLE")) {
          const text=JSON.parse(req.input[0].content[0].text).noisyText;
          state.calls!.push({visual:true,text});
          if(state.visualFailure) return new Response('{"error":{"message":"visual unavailable"}}',{status:503});
          return new Promise<Response>(resolve=>state.finishRegions!.push(()=>resolve(stream({blocks:[
            {kind:text.includes("Baseline")?"table":"caption",text:text.includes("Baseline")?"| Model | Score |\n| --- | --- |\n| Baseline | 0.8 |\n| Proposed | 0.9 |":"Figure 1. Overall results.",confidence:"high",box:{left:.02,top:.02,right:.98,bottom:.98}},
          ]}))));
        }
        const input=JSON.parse(req.input[0].content);
        state.calls!.push({visual:false,text:JSON.stringify(input)});
        return stream({translations:input.sentences.map((s:{id:string;text:string})=>({id:s.id,text:s.text.replace("The proposed method improves accuracy.","본문을 먼저 번역했습니다.").replace("Results remain consistent across experiments.","실험 결과도 바로 표시합니다.").replace("Model","모델").replace("Score","점수").replace(/Figure (.+?)\./,"그림 $1.").replace("Overall results.","전체 결과입니다.")}))});
      }) as typeof fetch;
    });
    const paper=await screen.evaluate(async file=>{
      await window.folio.saveApiKey("sk-test-only");
      const settings=await window.folio.getSettings();
      await window.folio.saveSettings({...settings,provider:"openai",model:"test",autoTranslate:false,translationConcurrency:1});
      return (await window.folio.importPaths([file]))[0];
    },file);
    await screen.reload();
    await expect.poll(async()=> (await screen.evaluate(id=>window.folio.loadPages(id),paper.id)).length).toBe(scan?1:2);
    const page=(await screen.evaluate(id=>window.folio.loadPages(id),paper.id))[0];
    expect(page.visualRegions?.map(r=>r.kind)).toEqual(scan?["scan"]:["table","figure"]);
    const pane=screen.locator('.translated-paper[data-page="1"]');
    await screen.locator('.reader-page-card[data-page="1"] .translation-action-rail').getByRole("button",{name:scan?"페이지 번역":"모든 페이지 시작",exact:true}).click();
    await expect.poll(()=>application.evaluate(()=>(globalThis as typeof globalThis & {finishRegions:Array<()=>void>}).finishRegions.length)).toBe(scan?1:2);
    if(!scan) {
      await expect(pane).toContainText("본문을 먼저 번역했습니다.");
      await expect(pane).toContainText("실험 결과도 바로 표시합니다.");
      await expect(screen.locator('.translated-paper[data-page="2"]')).toContainText("본문을 먼저 번역했습니다.");
      await expect(pane.getByRole("status")).toContainText("표·이미지");
      await expect(pane.locator("img")).toHaveCount(0);
      const calls=await application.evaluate(()=>(globalThis as typeof globalThis & {calls:Array<{visual:boolean;text:string}>}).calls);
      expect(calls[0].visual).toBe(false);
      expect(calls.filter(c=>c.visual).every(c=>!c.text.includes("Training label"))).toBe(true);
      expect(calls.filter(c=>!c.visual).every(c=>!JSON.stringify(JSON.parse(c.text).sentences).includes("Training label"))).toBe(true);
      expect((await screen.evaluate(id=>window.folio.cachedTranslations(id,{provider:"openai",model:"test",autoTranslate:false,sync:true,mode:"smart",theme:"light",glossary:""}),paper.id))[1]).toEqual(expect.arrayContaining([expect.objectContaining({text:"본문을 먼저 번역했습니다."})]));
      await screen.screenshot({path:"test-results/body-before-visuals.png"});
    }
    await application.evaluate(()=>(globalThis as typeof globalThis & {finishRegions:Array<()=>void>}).finishRegions.forEach(finish=>finish()));
    if(!scan) {
      await expect.poll(()=>application.evaluate(()=>(globalThis as typeof globalThis & {finishRegions:Array<()=>void>}).finishRegions.length)).toBe(2);
      await application.evaluate(()=>(globalThis as typeof globalThis & {finishRegions:Array<()=>void>}).finishRegions.forEach(finish=>finish()));
    }
    await expect(pane.getByRole("status")).toHaveCount(0);
    await expect(pane).toContainText("그림 1. 전체 결과입니다.");
    await expect(pane).not.toContainText("Training label");
    if(!scan) { await expect(pane).toContainText("모델"); await expect(pane).toContainText("점수"); await expect(pane).not.toContainText("0.8"); await expect(pane).not.toContainText("0.9"); }
    await expect(pane.locator("img")).toHaveCount(0);
    await expect(pane.locator("table")).toHaveCount(0);
    const completed=(await screen.evaluate(id=>window.folio.loadPages(id),paper.id))[0];
    expect(completed.completedVisualRegions).toHaveLength(1);
    const before=await application.evaluate(()=>(globalThis as typeof globalThis & {calls:unknown[]}).calls.length);
    await screen.reload();
    await expect(pane).toContainText("그림 1. 전체 결과입니다.");
    expect(await application.evaluate(()=>(globalThis as typeof globalThis & {calls:unknown[]}).calls.length)).toBe(before);
    if(!scan) {
      await application.evaluate(()=>(globalThis as typeof globalThis & {visualFailure:boolean}).visualFailure=true);
      await pane.getByRole("button",{name:"다시 번역",exact:true}).click();
      await expect(pane.getByRole("alert")).toContainText("visual unavailable");
      await expect(pane).toContainText("본문을 먼저 번역했습니다.");
      await expect(pane).toContainText("점수");
      await expect(pane.locator("img")).toHaveCount(0);
    }
  } finally {await application.close();}
});
