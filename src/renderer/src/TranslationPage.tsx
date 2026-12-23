import { Fragment, useEffect, useState } from "react";
import { CircleAlert, Languages, Loader2, Play, RefreshCw } from "lucide-react";
import type { PageData, Sentence, Translation } from "../../shared/types";
import { AcademicBlock } from "./AcademicBlock";
import { hasLanguageText } from "../../shared/visual-text";
import { isFigureContent } from "../../shared/visual-page";

interface ActionsProps {
  onTranslate(): void;
  onTranslateAll(): void;
  disabled?: boolean;
  compact?: boolean;
}
export function TranslationActions({
  onTranslate,
  onTranslateAll,
  disabled,
  compact,
}: ActionsProps) {
  return (
    <div
      className={`translation-actions ${compact ? "translation-actions-compact" : ""}`}
    >
      <button
        className="translation-page-action"
        onClick={onTranslate}
        disabled={disabled}
      >
        <Languages size={19} />
        <span>페이지 번역</span>
      </button>
      <button
        className="translation-all-action"
        onClick={onTranslateAll}
        aria-label="모든 페이지 시작"
      >
        {compact ? (
          <>
            <span>모든 페이지</span>
            <span className="translation-start">시작</span>
          </>
        ) : (
          <>
            <Play size={14} />
            <span>모든 페이지 시작</span>
          </>
        )}
      </button>
    </div>
  );
}
interface Props {
  number: number;
  data?: PageData;
  translations?: Translation[];
  translating: boolean;
  completed?: number;
  progressTotal?: number;
  phase?: "image" | "guide" | "layout" | "translation";
  visualPending?: number;
  error?: string;
  hover: string;
  onHover(id: string): void;
  onSentence(sentence: Sentence, page: number): void;
  onTranslate(page: number): void;
  onTranslateAll(page: number): void;
}
export function TranslationPage({
  number,
  data,
  translations,
  translating,
  completed = 0,
  progressTotal,
  phase = "translation",
  visualPending = 0,
  error,
  hover,
  onHover,
  onSentence,
  onTranslate,
  onTranslateAll,
}: Props) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    setElapsed(0);
    if (!translating) return;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [translating, phase]);
  const translated = Boolean(translations?.length || data?.sentences.some(s=>s.visualRegionId&&s.sourceImage));
  const translationMap = new Map(
    translations?.map((item) => [item.id, item.text]) ?? [],
  );
  return (
    <section
      className={`translated-paper ${translated ? "" : "translation-untranslated"}`}
      data-page={number}
      aria-label={`번역 ${number}페이지`}
    >
      {error && (
        <div className="translation-notice" role="alert">
          <CircleAlert size={19} />
          <span>{error}</span>
        </div>
      )}
      {translated && (
        <div className="translation-retry">
          <button className="translation-page-action" disabled={translating}
            onClick={() => onTranslate(number)} title="선택한 모델로 이 페이지를 다시 번역합니다">
            <RefreshCw size={14} /> 다시 번역
          </button>
        </div>
      )}
      {translated && data ? (
        data.sentences.map((sentence, i) => {
          const originalEquation=sentence.kind==="equation" && Boolean(sentence.sourceImage || (data.sourceImage && sentence.sourceBox));
          const text = translationMap.get(sentence.id) ?? (sentence.visualRegionId ? sentence.originalText : undefined);
          if (!text || isFigureContent(data,sentence) || (sentence.kind!=="equation" && !hasLanguageText(sentence.originalText)) || sentence.kind==="figure" || (sentence.confidence==="uncertain"&&!originalEquation) ||
            (sentence.visualRegionId&&!data.completedVisualRegions?.includes(sentence.visualRegionId)&&!originalEquation)) return null;
          return (
            <Fragment key={sentence.id}>
              {i > 0 &&
              data.sentences[i - 1].paragraphId !== sentence.paragraphId ? (
                <div className="paragraph-gap" />
              ) : null}
              <div
                id={`s-${sentence.id}`}
                className={`translated-sentence ${hover === sentence.id ? "hovered" : ""}`}
                title={sentence.originalText}
                data-sentence-id={sentence.id}
                onMouseEnter={() => onHover(sentence.id)}
                onMouseLeave={() => onHover("")}
                onClick={() => onSentence(sentence, number)}
              >
                <AcademicBlock sentence={sentence} text={text} data={data} />
              </div>
            </Fragment>
          );
        })
      ) : !translating ? (
        <>
          <TranslationActions
            onTranslate={() => onTranslate(number)}
            onTranslateAll={() => onTranslateAll(number)}
            disabled={Boolean(data && !data.sentences.length && !data.visualRegions?.length)}
          />
          {data && !data.sentences.length && !data.visualRegions?.length && (
            <p className="translation-placeholder">
              이 페이지에서 텍스트를 추출할 수 없습니다.
            </p>
          )}
        </>
      ) : null}
      {translating && (
        <div className="translation-progress" role="status">
          <Loader2 size={20} className="spin" /> {phase === "image" ? "페이지 이미지 준비 중" : phase === "guide" ? "논문 용어 정리 중" : phase === "layout" ? "표·이미지 분석 중" : "본문 번역 중"}
          {visualPending > 0 && <span>· {phase === "layout" ? "" : "표·이미지 "}{visualPending}개 처리 중</span>}
          {elapsed > 0 && <span aria-hidden="true">· {elapsed}초 경과</span>}
          {data && phase === "translation" && ` (${completed}/${progressTotal ?? data.sentences.length}문장)`}
        </div>
      )}
    </section>
  );
}
