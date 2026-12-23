import { test, expect, _electron as electron } from "@playwright/test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

function fixturePdf(scan=false) {
  const content=scan?"q 612 0 0 792 0 0 cm /Im0 Do Q":
    "BT /F1 12 Tf 60 740 Td (The proposed method improves accuracy.) Tj ET " +
    "BT /F1 10 Tf 60 650 Td (Model) Tj 140 0 Td (Score) Tj ET " +
    "BT /F1 10 Tf 60 630 Td (Baseline) Tj 140 0 Td (0.8) Tj ET " +
    "BT /F1 10 Tf 60 610 Td (Proposed) Tj 140 0 Td (0.9) Tj ET " +
    "q 120 0 0 70 340 520 cm /Im0 Do Q " +
    "BT /F1 12 Tf 60 400 Td (Results remain consistent across experiments.) Tj ET";
  const objects=["<< /Type /Catalog /Pages 2 0 R >>",scan?"<< /Type /Pages /Kids [3 0 R] /Count 1 >>":"<< /Type /Pages /Kids [3 0 R 7 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> /XObject << /Im0 6 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",`<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length 7 >>\nstream\nFF0000>\nendstream"];
  if(!scan) objects.push(objects[2]);
  let pdf="%PDF-1.4\n";const offsets=[0];
  objects.forEach((object,index)=>{offsets.push(pdf.length);pdf+=`${index+1} 0 obj\n${object}\nendobj\n`;});
  const xref=pdf.length;
  return pdf+`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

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
            {kind:text.includes("Baseline")?"table":"caption",text:text.includes("Baseline")?"| Model | Score |\n| --- | --- |\n| Baseline | 0.8 |\n| Proposed | 0.9 |":"Accuracy label",confidence:"high",box:{left:.02,top:.02,right:.98,bottom:.98}},
          ]}))));
        }
        const input=JSON.parse(req.input[0].content);
        state.calls!.push({visual:false,text:JSON.stringify(input)});
        return stream({translations:input.sentences.map((s:{id:string;text:string})=>({id:s.id,text:s.text.replace("The proposed method improves accuracy.","본문을 먼저 번역했습니다.").replace("Results remain consistent across experiments.","실험 결과도 바로 표시합니다.").replace("Model","모델").replace("Score","점수").replace("Accuracy label","정확도 라벨")}))});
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
      await expect(pane.getByRole("status")).toContainText(/본문 \d+\.\d초 완료/);
      await expect(pane.locator(".academic-original img")).toHaveCount(2);
      const calls=await application.evaluate(()=>(globalThis as typeof globalThis & {calls:Array<{visual:boolean;text:string}>}).calls);
      expect(calls[0].visual).toBe(false);
      expect(calls.filter(c=>c.visual).every(c=>!c.text.includes("proposed method"))).toBe(true);
      expect((await screen.evaluate(id=>window.folio.cachedTranslations(id,{provider:"openai",model:"test",autoTranslate:false,sync:true,mode:"smart",theme:"light",glossary:""}),paper.id))[1]).toEqual(expect.arrayContaining([expect.objectContaining({text:"본문을 먼저 번역했습니다."})]));
      await screen.screenshot({path:"test-results/body-before-visuals.png"});
      // Hold visual responses so the page total must exceed the completed body time.
      await screen.waitForTimeout(1100);
    }
    await application.evaluate(()=>(globalThis as typeof globalThis & {finishRegions:Array<()=>void>}).finishRegions.forEach(finish=>finish()));
    if(!scan) {
      await expect.poll(()=>application.evaluate(()=>(globalThis as typeof globalThis & {finishRegions:Array<()=>void>}).finishRegions.length)).toBe(4);
      await application.evaluate(()=>(globalThis as typeof globalThis & {finishRegions:Array<()=>void>}).finishRegions.forEach(finish=>finish()));
    }
    await expect(pane.getByRole("status")).toHaveCount(0);
    await expect(pane).toContainText("정확도 라벨");
    if(!scan) await expect(pane.locator("table th")).toHaveText(["모델","점수"]);
    if(!scan) await expect(pane.locator(".academic-original img")).toHaveCount(1);
    const completed=(await screen.evaluate(id=>window.folio.loadPages(id),paper.id))[0];
    expect(completed.completedVisualRegions).toHaveLength(scan?1:2);
    const timing=completed.translationTiming!;
    expect(timing.status).toBe("completed");
    await expect(pane.getByLabel("1페이지 처리 시간")).toContainText("총");
    if(!scan) {
      expect(timing.totalMs).toBeGreaterThan(1000);
      expect(timing.bodyMs).toBeGreaterThan(0);
      expect(timing.bodyMs).toBeLessThan(timing.totalMs);
      expect(timing.bodyCached).toBe(false);
    } else expect(timing.bodyMs).toBeUndefined();
    const before=await application.evaluate(()=>(globalThis as typeof globalThis & {calls:unknown[]}).calls.length);
    await screen.reload();
    await expect(pane).toContainText("정확도 라벨");
    await expect(pane.getByLabel("1페이지 처리 시간")).toContainText("전체 완료");
    expect((await screen.evaluate(id=>window.folio.loadPages(id),paper.id))[0].translationTiming).toEqual(timing);
    await screen.evaluate(async ({id,timing})=>window.folio.savePageTiming(id,1,{...timing,startedAt:timing.startedAt-1,totalMs:1,bodyMs:undefined}),{id:paper.id,timing});
    expect((await screen.evaluate(id=>window.folio.loadPages(id),paper.id))[0].translationTiming).toEqual(timing);
    await expect(screen.evaluate(async ({id,timing})=>window.folio.savePageTiming(id,1,{...timing,totalMs:NaN}),{id:paper.id,timing})).rejects.toThrow("시간 정보");
    expect(await application.evaluate(()=>(globalThis as typeof globalThis & {calls:unknown[]}).calls.length)).toBe(before);
    if(!scan) {
      await application.evaluate(()=>(globalThis as typeof globalThis & {visualFailure:boolean}).visualFailure=true);
      await pane.getByRole("button",{name:"다시 번역",exact:true}).click();
      await expect(pane.getByRole("alert")).toContainText("visual unavailable");
      await expect(pane).toContainText("본문을 먼저 번역했습니다.");
      await expect(pane.locator("table th")).toHaveText(["모델","점수"]);
      await expect(pane.getByLabel("1페이지 처리 시간")).toContainText("일부 처리 실패");
    }
  } finally {await application.close();}
});
