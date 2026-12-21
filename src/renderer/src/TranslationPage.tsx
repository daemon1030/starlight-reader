import { Fragment } from "react";
import { CircleAlert, Languages, Loader2, Play } from "lucide-react";
import type { PageData, Sentence, Translation } from "../../shared/types";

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
  error,
  hover,
  onHover,
  onSentence,
  onTranslate,
  onTranslateAll,
}: Props) {
  const translated = Boolean(translations?.length);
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
      {translated && data ? (
        data.sentences.map((sentence, i) => {
          const text = translationMap.get(sentence.id);
          if (!text) return null;
          return (
            <Fragment key={sentence.id}>
              {i > 0 &&
              data.sentences[i - 1].paragraphId !== sentence.paragraphId ? (
                <div className="paragraph-gap" />
              ) : null}
              <span
                id={`s-${sentence.id}`}
                className={`translated-sentence ${hover === sentence.id ? "hovered" : ""}`}
                onMouseEnter={() => onHover(sentence.id)}
                onMouseLeave={() => onHover("")}
                onClick={() => onSentence(sentence, number)}
              >
                {text}{" "}
              </span>
            </Fragment>
          );
        })
      ) : translating ? (
        <div className="translation-progress" role="status">
          <Loader2 size={20} className="spin" /> 번역 중
        </div>
      ) : (
        <>
          <TranslationActions
            onTranslate={() => onTranslate(number)}
            onTranslateAll={() => onTranslateAll(number)}
            disabled={Boolean(data && !data.sentences.length)}
          />
          {data && !data.sentences.length && (
            <p className="translation-placeholder">
              이 페이지에서 텍스트를 추출할 수 없습니다.
            </p>
          )}
        </>
      )}
    </section>
  );
}
