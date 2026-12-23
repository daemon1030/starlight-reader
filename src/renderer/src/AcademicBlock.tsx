import { useState } from "react";
import { Check, Copy } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import type { PageData, Sentence } from "../../shared/types";
import { normalizeMathMarkdown, validMathMarkdown } from "../../shared/math-markdown";
import { originalContent } from "../../shared/original-content";
import { hasLanguageText, tableTextPairs } from "../../shared/visual-text";

function Markdown({ text, inline = false }: { text: string; inline?: boolean }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]}
    rehypePlugins={[[rehypeKatex, { trust: false, strict: "error", maxExpand: 500, maxSize: 20 }]]}
    skipHtml components={{ img: () => null, a: ({ children }) => <span>{children}</span>,
      ...(inline ? { p: ({ children }: { children?: React.ReactNode }) => <span>{children}</span> } : {}) }}>{normalizeMathMarkdown(text)}</ReactMarkdown>;
}
function EquationBlock({sentence,data}:{sentence:Sentence;data:PageData}) {
  const [status,setStatus]=useState<"idle"|"copied"|"error">("idle");
  const image=sentence.sourceImage??data.sourceImage;
  const box=sentence.sourceImage?(sentence.imageBox??[0,0,1,1]):sentence.sourceBox;
  const size=sentence.sourceImage?sentence.imageSize:data.sourceSize;
  const copyable=sentence.confidence!=="uncertain" && validMathMarkdown(sentence.originalText,true);
  if(!image && !copyable) return null;
  const [w,h]=size??[612,792], [left,top,right,bottom]=box??[0,0,1,1];
  return <div className="academic-block academic-equation">
    {image ? <svg className="equation-original" role="img" aria-label="원본 수식"
      viewBox={`${left*w} ${top*h} ${(right-left)*w} ${(bottom-top)*h}`} width={(right-left)*w}>
      <image href={image} width={w} height={h} />
    </svg> : <Markdown text={sentence.originalText} />}
    <button className="equation-copy" aria-label="수식 LaTeX 복사" disabled={!copyable}
      title={copyable?"수식 LaTeX 복사":"수식을 정확히 인식한 후 복사할 수 있습니다"}
      onClick={async event=>{
        event.stopPropagation();
        try { await navigator.clipboard.writeText(sentence.originalText); setStatus("copied"); }
        catch { setStatus("error"); }
      }}>
      {status==="copied"?<Check size={14}/>:<Copy size={14}/>}
      <span>{status==="copied"?"복사됨":status==="error"?"복사 실패":"복사"}</span>
    </button>
  </div>;
}
export function AcademicBlock({ sentence, text, data }: { sentence: Sentence; text: string; data: PageData }) {
  if(sentence.kind==="equation") return <EquationBlock sentence={sentence} data={data} />;
  if(sentence.visualRegionId && !data.completedVisualRegions?.includes(sentence.visualRegionId)) return null;
  if(sentence.kind==="figure"||!hasLanguageText(sentence.originalText)) return null;
  if (originalContent(sentence, data)) text = sentence.originalText;
  const fallback = sentence.confidence === "uncertain";
  if (fallback) return null;
  if(sentence.kind==="table") return <div className="academic-block academic-visual-text">{tableTextPairs(sentence.originalText,text).map((label,index)=>(
    <div key={index}><Markdown text={label.text} /></div>
  ))}</div>;
  return <div className={`academic-block academic-${sentence.kind ?? "paragraph"}`}>
    {sentence.kind === "dialogue" && text !== sentence.originalText && <blockquote className="dialogue-original" lang="en"><Markdown text={sentence.originalText} /></blockquote>}
    <div className="academic-content"><Markdown text={text} inline={sentence.kind === "paragraph"} />{sentence.kind === "paragraph" ? " " : null}</div>
  </div>;
}
