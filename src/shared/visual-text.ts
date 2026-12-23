import type { Sentence } from "./types";
import { validMathMarkdown } from "./math-markdown";

export function hasLanguageText(text: string): boolean {
  const value=text.trim().replace(/\*|`/g,"");
  if (!value || /^(?:https?:\/\/\S+|[\w.+-]+@[\w.-]+)$/i.test(value)) return false;
  if (/^\[(?:figure|table|image|original region)\]$/i.test(value)) return false;
  if (/^(?:[+−-]?[\d.,eE±×/()%°\s-]+)?\s*(?:m\/s(?:\^?2)?|km\/h|kg\/m(?:\^?3)?|mol\/l|mb\/s|flops|gflops|tflops|ms|s|sec|mm|cm|km|kg|mg|hz|khz|mhz|ghz|db|mb|gb|kb|fps|px|nm|µm|μm|mol|[cfk]°?)$/i.test(value)) return false;
  if (/^(?:GPT|LLaVA|BLIP|CLIP|MM-SY|SFT|DPO|PPO|VLMs?|LLMs?)[\w.-]*$/i.test(value)) return false;
  const language=value.replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g,"")
    .replace(/\\[a-zA-Z]+(?:\{[^}]*\})?/g,"");
  return (language.match(/\p{L}/gu)?.length??0)>=2;
}
export function tableCells(text: string): string[] {
  return text.split(/\r?\n/).filter(line=>/^\s*\|/.test(line)).flatMap(line=>
    line.trim().replace(/^\|/,"").replace(/\|$/,"").split(/(?<!\\)\|/).map(cell=>cell.trim()),
  );
}
export function tableTextPairs(source: string, translated: string): Array<{source:string;text:string}> {
  const before=tableCells(source), after=tableCells(translated);
  const seen=new Set<string>();
  return before.flatMap((cell,index)=>{
    const key=cell.toLowerCase();
    if(!hasLanguageText(cell)||seen.has(key)) return [];
    seen.add(key);
    const text=after[index]??cell;
    return hasLanguageText(text)?[{source:cell,text}]:[];
  });
}
/** Keep only language that needs interpretation; never turn figure data into a numeric list. */
export function visualTextSentences(sentences: Sentence[]): Sentence[] {
  const seen=new Set<string>();
  return sentences.flatMap(sentence=>{
    if(["figure","metadata","reference","code"].includes(sentence.kind??"")||sentence.confidence==="uncertain") return [];
    if(sentence.kind==="equation") {
      if(!validMathMarkdown(sentence.originalText,true)) return [];
      const {sourceImage,imageBox,imageSize,...plain}=sentence;
      return [plain];
    }
    const parts=sentence.kind==="table"?tableCells(sentence.originalText):[sentence.originalText];
    return parts.flatMap((text,index)=>{
      const key=text.trim().toLowerCase();
      if(!hasLanguageText(text)||seen.has(key)) return [];
      seen.add(key);
      const {sourceImage,imageBox,imageSize,...plain}=sentence;
      return [{...plain,id:`${sentence.id}:text:${index}`,kind:sentence.kind==="table"?"caption" as const:sentence.kind,originalText:text.trim()}];
    });
  });
}
