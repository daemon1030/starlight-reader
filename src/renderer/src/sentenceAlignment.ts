import type { Box, PageData, Sentence } from "../../shared/types";
import { translationItems, type TextFragment } from "./parse";
import { withoutIconCatalogs } from "./iconCatalog";

const canonical = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const math = /```[\s\S]*?```|`[^`\n]+`|\$\$[\s\S]*?\$\$|\$(?:\\.|[^$\n])+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g;
interface Character { text: string; box: Box; line: number }

function characters(items: TextFragment[], bounds: Box): Character[] {
  const lines: { y: number; height: number; items: TextFragment[] }[] = [];
  for (const item of items) {
    const [a,b,,,x,y] = item.transform;
    const h = Math.max(item.height, Math.hypot(item.transform[2],item.transform[3]),1);
    if (Math.abs(b)>Math.abs(a)*2 || y<bounds[1]-h || y>bounds[3]+h || x>bounds[2]+2 || x+item.width<bounds[0]-2) continue;
    let line=lines.find(l=>Math.abs(l.y-y)<Math.max(2,Math.min(h,l.height)*.25));
    if(!line) { line={y,height:h,items:[]}; lines.push(line); }
    line.items.push(item);
  }
  return lines.sort((a,b)=>b.y-a.y).flatMap((line,index)=>line.items.sort((a,b)=>a.transform[4]-b.transform[4]).flatMap(item=>{
    const source=Array.from(item.str), h=Math.max(item.height,Math.hypot(item.transform[2],item.transform[3]),1);
    return source.flatMap((char,i)=>{
      const x=item.transform[4]+item.width*i/source.length, next=item.transform[4]+item.width*(i+1)/source.length, y=item.transform[5];
      if((x+next)/2<bounds[0]-h*.5 || (x+next)/2>bounds[2]+h*.5 || y<bounds[1]-h*.7 || y>bounds[3]+h*.7) return [];
      return Array.from(canonical(char)).map(text=>({text,box:[x,y-h*.2,next,y+h*.85] as Box,line:index}));
    });
  }));
}
function boxes(chars: Character[]): Box[] {
  const result: Box[]=[];
  let previousLine=-1;
  for(const char of chars) {
    const previous=result.at(-1), box=char.box;
    if(previous && previousLine===char.line && box[0]-previous[2] < (box[3]-box[1])*.8) {
      previous[2]=Math.max(previous[2],box[2]); previous[1]=Math.min(previous[1],box[1]); previous[3]=Math.max(previous[3],box[3]);
    } else result.push([...box]);
    previousLine=char.line;
  }
  return result;
}
function locate(text: string, stream: string, cursor: number): {start:number;end:number;alignment:"exact"|"anchors"}|null {
  const query=canonical(text);
  const start=query ? stream.indexOf(query,cursor) : -1;
  if(start>=0) return {start,end:start+query.length,alignment:"exact"};
  const parts=text.split(math).map(canonical).filter(p=>p.length>=8);
  if(!parts.length) return null;
  let position=cursor, first=-1, end=-1;
  for(const part of parts) {
    const found=stream.indexOf(part,position);
    if(found<0) { first=-1;break; }
    if(first<0) first=found;
    end=found+part.length; position=end;
  }
  if(first>=0) return {start:first,end,alignment:"anchors"};
  // PDF extraction can retain superscripts/citation fragments that the visual reading cleaned up.
  // Require ordered anchors spanning both ends, inside this block, rather than a page-wide fuzzy match.
  const prose=canonical(text.replace(math," "));
  if(parts.length>=2) {
    const prefix=parts[0].slice(0,16),suffix=parts.at(-1)!.slice(-16);
    const begin=stream.indexOf(prefix,cursor),finish=begin<0?-1:stream.indexOf(suffix,begin+prefix.length);
    if(finish>=0 && finish+suffix.length-begin<=prose.length*2)
      return {start:begin,end:finish+suffix.length,alignment:"anchors"};
  }
  if(prose.length>=24) {
    for(const size of [24,16,10,8]) {
      if(prose.length<size*2) continue;
      const begin=stream.indexOf(prose.slice(0,size),cursor);
      if(begin<0) continue;
      const finish=stream.indexOf(prose.slice(-size),begin+size);
      const length=finish+size-begin;
      if(finish>=0 && length>=prose.length*.8 && length<=prose.length*1.4)
        return {start:begin,end:finish+size,alignment:"anchors"};
    }
  }
  const chunks=Array.from({length:Math.floor(prose.length/16)},(_,i)=>({text:prose.slice(i*16,(i+1)*16),at:i*16}));
  if(chunks.length<2) return null;
  let search=cursor;
  const matched:{source:number;query:number}[]=[];
  for(const chunk of chunks) {
    const found=stream.indexOf(chunk.text,search);
    if(found<0) continue;
    matched.push({source:found,query:chunk.at});search=found+chunk.text.length;
  }
  const a=matched[0],b=matched.at(-1);
  if(!a||!b||matched.length<Math.ceil(chunks.length*.65)||a.query>16||prose.length-(b.query+16)>24||b.source+16-a.source>prose.length*2) return null;
  return {start:a.source,end:b.source+16,alignment:"anchors"};
}

export function alignSentences(page: PageData, fragments: TextFragment[]): PageData {
  if(!page.layoutVersion || page.alignmentVersion===1) return page;
  const items=translationItems(withoutIconCatalogs(fragments),page.sourceSize?.[0]??612,page.sourceSize?.[1]);
  const groups=new Map<string,{chars:Character[];stream:string;cursor:number}>();
  const sentences=page.sentences.map((sentence):Sentence=>{
    if(!canonical(sentence.originalText)) return {...sentence,regions:[],alignment:"block"};
    if(!["paragraph","heading","caption","dialogue"].includes(sentence.kind??"") || sentence.confidence==="uncertain") return {...sentence,alignment:"block"};
    const region=sentence.regions.find(r=>r.page===page.page);
    if(!region?.boxes.length) return {...sentence,regions:[],alignment:"unavailable"};
    let group=groups.get(sentence.paragraphId);
    if(!group) {
      const bounds:Box=[Math.min(...region.boxes.map(b=>b[0])),Math.min(...region.boxes.map(b=>b[1])),Math.max(...region.boxes.map(b=>b[2])),Math.max(...region.boxes.map(b=>b[3]))];
      const chars=characters(items,bounds);
      group={chars,stream:chars.map(c=>c.text).join(""),cursor:0};groups.set(sentence.paragraphId,group);
    }
    const match=locate(sentence.originalText,group.stream,group.cursor) ?? (sentence.kind==="dialogue"
      ?locate(sentence.originalText.replace(/^[\w.-]+:\s*/,""),group.stream,group.cursor):null);
    if(!match) return {...sentence,regions:[],alignment:"unavailable"};
    group.cursor=match.end;
    return {...sentence,alignment:match.alignment,regions:[{page:page.page,boxes:boxes(group.chars.slice(match.start,match.end))}]};
  });
  return {...page,sentences,alignmentVersion:1};
}
