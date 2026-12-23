import { beforeEach, afterEach, expect, it, vi } from "vitest";
import type { VisualRequest } from "../src/shared/types";
import { defaultSettings, PAGE_EXTRACTION_VERSION } from "../src/shared/types";
vi.mock("../src/main/auth",()=>({apiKey:()=>"test",oauthToken:async()=>"test"}));
vi.mock("../src/main/database",()=>({getPaper:vi.fn(),loadPages:vi.fn(()=>[]),loadTranslation:vi.fn(),loadAppliedTranslation:vi.fn(),saveAppliedTranslation:vi.fn(),saveTranslation:vi.fn(),loadTranslationGuide:vi.fn(),saveTranslationGuide:vi.fn(),loadPageLayout:vi.fn(),savePageLayout:vi.fn(),loadVisualResult:vi.fn(),saveVisualResult:vi.fn()}));
import { translate, translateVisuals, cancel, cachedTranslations } from "../src/main/providers";
import { loadPages,loadAppliedTranslation,loadVisualResult,saveVisualResult,saveTranslation,saveTranslationGuide,savePageLayout } from "../src/main/database";
import { mergeVisualResult } from "../src/shared/visual-page";

const region={id:"table",kind:"table" as const,box:[.2,.3,.7,.6] as [number,number,number,number],text:"Model Score Baseline 1"};
const req:VisualRequest={requestId:"parallel",paper:{id:"p",title:"Paper",path:"",folder:"",pages:1,lastPage:1,updatedAt:0,saved:true},
  page:{page:1,text:"Ordinary body.",extractionVersion:PAGE_EXTRACTION_VERSION,visualVersion:1,sourceSize:[600,800],visualRegions:[region],sentences:[
    {id:"body",documentId:"p",paragraphId:"body",originalText:"Ordinary body.",kind:"paragraph",regions:[]},
    {id:"table-placeholder",documentId:"p",paragraphId:"table",originalText:region.text,kind:"table",confidence:"uncertain",visualRegionId:"table",regions:[]},
  ]},settings:{...defaultSettings,provider:"openai",model:"test"},previous:"",next:"",abstract:"Context",visuals:[{region,image:"data:image/png;base64,AA=="}]};
const response=(value:unknown)=>new Response(`data: ${JSON.stringify({type:"response.output_text.delta",delta:JSON.stringify(value)})}\n\ndata: {"type":"response.completed"}\n\n`);
beforeEach(()=>vi.mocked(loadPages).mockReturnValue([]));
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});

it("streams and saves body text while visual analysis is still blocked, without a glossary request",async()=>{
  let finish!:()=>void;
  const fetch=vi.fn(async (_url:unknown,init?:RequestInit)=>{
    const request=JSON.parse(String(init?.body));
    if(request.instructions.startsWith("Read the VISIBLE")) return new Promise<Response>(resolve=>{finish=()=>resolve(response({blocks:[{kind:"table",text:"| Model | Score |\n| --- | --- |\n| Baseline | 1 |",confidence:"high",box:{left:.1,top:.2,right:.9,bottom:.8}}]}));});
    const input=JSON.parse(request.input[0].content);
    return response({translations:input.sentences.map((s:{id:string;text:string})=>({id:s.id,text:s.text.replace("Ordinary body.","즉시 본문 번역").replace("Model","모델").replace("Score","점수")}))});
  });
  vi.stubGlobal("fetch",fetch);
  let visualFinished=false;
  const visual=translateVisuals(req).then(value=>{visualFinished=true;return value;});
  const sentence=vi.fn();
  expect(await translate(req,sentence)).toEqual([{id:"body",text:"즉시 본문 번역"}]);
  expect(sentence).toHaveBeenCalledWith({id:"body",text:"즉시 본문 번역"});
  expect(visualFinished).toBe(false);
  expect(saveTranslation).toHaveBeenCalledTimes(1);
  expect(saveTranslationGuide).not.toHaveBeenCalled();
  const bodyRequest=fetch.mock.calls.map(c=>JSON.parse(String(c[1]?.body))).find(r=>!r.instructions.startsWith("Read the VISIBLE"));
  expect(typeof bodyRequest.input[0].content).toBe("string");
  expect(JSON.parse(bodyRequest.input[0].content).sentences).toHaveLength(1);
  finish();
  const {results,warnings}=await visual;
  expect(warnings).toEqual([]);expect(results).toHaveLength(1);
  expect(results[0].translations.map(t=>t.text)).toEqual(["모델","점수","Baseline"]);
  expect(results[0].sentences.every(s=>!s.sourceImage)).toBe(true);
  expect(results[0].sentences[0].sourceBox?.[0]).toBeCloseTo(.25);
  expect(results[0].sentences[0].sourceBox?.[3]).toBeCloseTo(.54);
  expect(saveVisualResult).toHaveBeenCalledTimes(1);
  expect(savePageLayout).not.toHaveBeenCalled();
});

it("skips figure OCR and ignores cached figure labels without making an AI request",async()=>{
  const fetch=vi.fn(async()=>response({no_text:true,blocks:[]}));
  vi.stubGlobal("fetch",fetch);
  const graphic={...req.visuals[0].region,kind:"figure" as const,text:"Training label 0.8 0.9 100%"};
  vi.mocked(loadVisualResult).mockReturnValue({regionId:graphic.id,sentences:[{...req.page.sentences[0],visualRegionId:graphic.id}],translations:[{id:"body",text:"기존 그림 라벨"}]});
  const result=await translateVisuals({...req,page:{...req.page,visualRegions:[graphic]},visuals:[{region:graphic,image:req.visuals[0].image}]});
  expect(result.warnings).toEqual([]);
  expect(result.results).toEqual([{regionId:graphic.id,sentences:[],translations:[]}]);
  expect(fetch).not.toHaveBeenCalled();
  expect(loadVisualResult).not.toHaveBeenCalled();
});

it("transcribes standalone equations as validated LaTeX without a translation request",async()=>{
  const equation={...region,kind:"equation" as const,text:"x_1 / y^2 = 1"};
  const fetch=vi.fn(async(_url:unknown,_init?:RequestInit)=>response({no_text:false,blocks:[{kind:"equation",text:"$$\\frac{x_1}{y^2}=1$$",confidence:"high",box:{left:.1,top:.1,right:.9,bottom:.9}}]}));
  vi.stubGlobal("fetch",fetch);
  const result=await translateVisuals({...req,page:{...req.page,visualRegions:[equation]},visuals:[{region:equation,image:req.visuals[0].image}]});
  expect(result.warnings).toEqual([]);
  expect(result.results[0].sentences[0].kind).toBe("equation");
  expect(result.results[0].translations[0].text).toBe("$$\\frac{x_1}{y^2}=1$$");
  expect(result.results[0].sentences[0].sourceImage).toBe(req.visuals[0].image);
  expect(result.results[0].sentences[0].imageBox).toEqual([0,0,1,1]);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)).instructions).toContain("transcribe the original equation into valid LaTeX");
});

it("keeps completed body translations when a visual request fails",async()=>{
  vi.stubGlobal("fetch",vi.fn(async (_url:unknown,init?:RequestInit)=>{
    const request=JSON.parse(String(init?.body));
    if(request.instructions.startsWith("Read the VISIBLE")) return new Response('{"error":{"message":"visual unavailable"}}',{status:503});
    return response({translations:[{id:"s0",text:"본문 번역 성공"}]});
  }));
  const [body,visual]=await Promise.all([translate(req),translateVisuals(req)]);
  expect(body[0].text).toBe("본문 번역 성공");
  expect(visual.warnings).toEqual(["visual unavailable"]);
  expect(saveVisualResult).not.toHaveBeenCalled();
  expect(saveTranslation).toHaveBeenCalledTimes(1);
});
it("retains the original equation crop when OCR cannot produce valid LaTeX",async()=>{
  const equation={...region,kind:"equation" as const,text:"x + y = 1"};
  const fetch=vi.fn(async()=>response({no_text:true,blocks:[]}));
  vi.stubGlobal("fetch",fetch);
  const result=await translateVisuals({...req,page:{...req.page,visualRegions:[equation]},visuals:[{region:equation,image:req.visuals[0].image}]});
  expect(result.warnings).toEqual([]);
  expect(result.results[0].sentences).toHaveLength(1);
  expect(result.results[0].sentences[0]).toMatchObject({kind:"equation",confidence:"uncertain",sourceImage:req.visuals[0].image,originalText:"x + y = 1"});
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("cancels outstanding region requests even after the body request has finished",async()=>{
  const fetch=vi.fn((_url:unknown,init?:RequestInit)=>new Promise<Response>((_resolve,reject)=>init?.signal?.addEventListener("abort",()=>reject(init.signal!.reason),{once:true})));
  vi.stubGlobal("fetch",fetch);
  const pending=translateVisuals(req);
  await vi.waitFor(()=>expect(fetch).toHaveBeenCalled());
  cancel(req.requestId);
  await expect(pending).resolves.toEqual({results:[],warnings:[]});
  expect(saveVisualResult).not.toHaveBeenCalled();
});

it("reuses visual caches and keeps the body cache key stable after merging regions",async()=>{
  const result={regionId:region.id,sentences:[{...req.page.sentences[1],id:"table-done"}],translations:[{id:"table-done",text:"표 번역"}]};
  vi.mocked(loadVisualResult).mockReturnValue(result);
  const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
  expect((await translateVisuals(req)).results).toEqual([result]);
  expect(fetch).not.toHaveBeenCalled();
  vi.mocked(loadAppliedTranslation).mockReturnValue([{id:"body",text:"본문"}]);
  vi.mocked(loadPages).mockReturnValue([req.page]);
  expect(cachedTranslations("p",req.settings)[1]).toHaveLength(2);
  const key=vi.mocked(loadAppliedTranslation).mock.calls.at(-1)![0];
  vi.mocked(loadPages).mockReturnValue([mergeVisualResult(req.page,result)]);
  cachedTranslations("p",req.settings);
  expect(vi.mocked(loadAppliedTranslation).mock.calls.at(-1)![0]).toBe(key);
});
it("keeps completed legacy layout translations after the raw extraction version changes",()=>{
  vi.mocked(loadPages).mockReturnValue([{...req.page,extractionVersion:PAGE_EXTRACTION_VERSION-1,layoutVersion:1,visualRegions:[]}]);
  vi.mocked(loadAppliedTranslation).mockReturnValue([{id:"body",text:"저장된 본문"}]);
  expect(cachedTranslations("p",req.settings)[1]).toEqual([{id:"body",text:"저장된 본문"}]);
});
