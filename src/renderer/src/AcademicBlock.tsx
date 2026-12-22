import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import type { PageData, Sentence } from "../../shared/types";
import { normalizeMathMarkdown, validMathMarkdown } from "../../shared/math-markdown";
import { originalContent } from "../../shared/original-content";

function Markdown({ text, inline = false }: { text: string; inline?: boolean }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]}
    rehypePlugins={[[rehypeKatex, { trust: false, strict: "error", maxExpand: 500, maxSize: 20 }]]}
    skipHtml components={{ img: () => null, a: ({ children }) => <span>{children}</span>,
      ...(inline ? { p: ({ children }: { children?: React.ReactNode }) => <span>{children}</span> } : {}) }}>{normalizeMathMarkdown(text)}</ReactMarkdown>;
}
function OriginalRegion({ sentence, data }: { sentence: Sentence; data: PageData }) {
  if (!data.sourceImage || !sentence.sourceBox || !data.sourceSize) return <pre>{sentence.originalText}</pre>;
  const [left, top, right, bottom] = sentence.sourceBox;
  const width = right - left, height = bottom - top;
  return <div className="original-region" style={{ aspectRatio: `${width * data.sourceSize[0]} / ${height * data.sourceSize[1]}` }}>
    <img alt={sentence.kind === "equation" ? "원문 수식" : sentence.kind === "table" ? "원문 표" : "원문 영역"}
      src={data.sourceImage} style={{ width: `${100 / width}%`, left: `${-100 * left / width}%`, top: `${-100 * top / height}%` }} />
  </div>;
}
export function AcademicBlock({ sentence, text, data }: { sentence: Sentence; text: string; data: PageData }) {
  if (originalContent(sentence, data)) text = sentence.originalText;
  const fallback = sentence.confidence === "uncertain" ||
    (sentence.kind === "equation" && !validMathMarkdown(text, true));
  if (sentence.kind === "figure" || fallback) return <div className="academic-original">
    {fallback && <p className="source-notice">인식이 불확실한 영역은 원문으로 표시합니다.</p>}
    <OriginalRegion sentence={sentence} data={data} />
  </div>;
  return <div className={`academic-block academic-${sentence.kind ?? "paragraph"}`}>
    {sentence.kind === "dialogue" && text !== sentence.originalText && <blockquote className="dialogue-original" lang="en"><Markdown text={sentence.originalText} /></blockquote>}
    <div className="academic-content"><Markdown text={text} inline={sentence.kind === "paragraph"} />{sentence.kind === "paragraph" ? " " : null}</div>
    {(sentence.kind === "table" || sentence.kind === "equation") && data.sourceImage &&
      <details className="original-toggle" onClick={(e) => e.stopPropagation()}><summary>{sentence.kind === "table" ? "원문 표 보기" : "원문 수식 보기"}</summary>
        <OriginalRegion sentence={sentence} data={data} />
      </details>}
  </div>;
}
