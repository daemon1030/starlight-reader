import React, { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import {
  BookOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  FileText,
  ChevronLeft,
  ChevronRight,
  Minus,
  Settings2,
  MessageSquare,
  Languages,
  Link2,
  Maximize2,
  ScanLine,
  Highlighter,
  NotebookPen,
  X,
  ArrowUp,
  Sun,
  Moon,
  Copy,
  Wand2,
  Library,
  Star,
  FolderPlus,
  Loader2,
  CircleAlert,
  Upload,
  Menu,
  Paperclip,
  RotateCw,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { normalizeMathMarkdown } from "../../shared/math-markdown";
import "pdfjs-dist/web/pdf_viewer.css";
import "./styles.css";
import starLightIcon from "./assets/starlight.png";
import { PdfView } from "./PdfView";
import { TranslationPage, TranslationActions } from "./TranslationPage";
import { visiblePage, scrollToPage, scrollWithin } from "./readerScroll";
import { LibraryPanel } from "./LibraryPanel";
import { AppUpdates } from "./AppUpdates";
import { LibraryFolderList, LibraryOpenDialog } from "./LibraryDialogs";
import { openPdf, extractPage, renderVisualInput, alignPage, type PDFDocumentProxy } from "./pdf";
import {
  defaultSettings,
  PAGE_EXTRACTION_VERSION,
  type AuthStatus,
  type ChatSession,
  type Message,
  type Note,
  type PageData,
  type PageTranslationTiming,
  type Paper,
  type Provider,
  type Sentence,
  type Settings,
  type Translation,
  type TranslationGuide,
  type VisualResult,
} from "../../shared/types";
import { taskQueue } from "../../shared/task-queue";
import { mergeVisualResult, bodyPage } from "../../shared/visual-page";
const api = window.folio;
const paperTabMime = "application/x-folio-paper-tab";
const sidebarSections = [
  { id: "library", label: "라이브러리", Icon: Library },
  { id: "pages", label: "페이지", Icon: FileText },
  { id: "notes", label: "메모", Icon: NotebookPen },
] as const;
const minimumSidebarWidth = 170;
const minimumChatWidth = 220;
type ResizablePanel = "sidebar" | "chat";
const maximumSidebarWidth = () =>
  Math.max(minimumSidebarWidth, Math.min(480, window.innerWidth * 0.45));
const clampSidebarWidth = (width: number) =>
  Math.round(
    Math.max(minimumSidebarWidth, Math.min(maximumSidebarWidth(), width)),
  );
type TabView = {
  page: number;
  offset: number;
  scrollLeft: number;
  translationOffsets: Record<number, number>;
  zoom: number;
  chatOpen: boolean;
  chatSessionId: string | null;
  chatHistoryOpen: boolean;
  question: string;
  questionPage: number | null;
  image?: string;
  attachPdf: boolean;
  translations: Record<number, Translation[]>;
  translationKey: string;
  requestedPage: number | null;
  translateAll: boolean;
};
const usePreferences = create<{
  settings: Settings;
  setSettings: (s: Settings) => void;
}>((set) => ({
  settings: defaultSettings,
  setSettings: (settings) => set({ settings }),
}));
const IconButton = ({
  title,
  onClick,
  children,
  active = false,
  disabled = false,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
}) => (
  <button
    type="button"
    className={`icon-button ${active ? "pressed" : ""}`}
    title={title}
    aria-label={title}
    onClick={onClick}
    disabled={disabled}
  >
    {children}
  </button>
);
const errorText = (e: unknown) =>
  e instanceof Error
    ? e.message.replace(/^Error invoking remote method '[^']+': Error: /, "")
    : String(e);
const uid = () => crypto.randomUUID();
function StarLightBrand() {
  return (
    <span className="brand">
      <img className="brand-icon" src={starLightIcon} alt="" />
      <strong>StarLight</strong>
    </span>
  );
}
function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkMath, remarkGfm]}
      rehypePlugins={[rehypeKatex]}
    >
      {normalizeMathMarkdown(text)}
    </ReactMarkdown>
  );
}
function SettingsDialog({
  onClose,
  onError,
  paperId,
}: {
  onClose: () => void;
  onError: (s: string) => void;
  paperId?: string;
}) {
  const { settings, setSettings } = usePreferences();
  const [auth, setAuth] = useState<AuthStatus>({ apiKey: false, accounts: [] }),
    [key, setKey] = useState(""),
    [models, setModels] = useState<{ id: string; label: string }[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [guide, setGuide] = useState<TranslationGuide | null>(null);
  useEffect(() => {
    let stopped = false;
    if (paperId) void api.getTranslationGuide(paperId, settings.glossary)
      .then((value) => { if (!stopped) setGuide(value); }).catch(() => {});
    else setGuide(null);
    return () => { stopped = true; };
  }, [paperId, settings.glossary]);
  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    void api.saveSettings(next).catch((e) => onError(errorText(e)));
  };
  useEffect(() => {
    void api
      .getAuth()
      .then(setAuth)
      .catch((e) => onError(errorText(e)));
  }, []);
  useEffect(() => {
    setModels([]);
    if (
      settings.provider === "mock" ||
      (settings.provider === "openai" && auth.apiKey) ||
      (settings.provider === "chatgpt" &&
        auth.accounts.some((a) => a.id === auth.activeAccount && a.connected))
    )
      void api
        .listModels(settings.provider)
        .then(setModels)
        .catch((e) => setMessage(errorText(e)));
  }, [settings.provider, auth.apiKey, auth.activeAccount, auth.accounts]);
  async function signIn(id?: string) {
    setBusy(true);
    setMessage("브라우저에서 로그인 및 구독 사용 권한을 승인하세요.");
    try {
      setAuth(await api.signIn(id));
      update({ provider: "chatgpt", model: "", chatModel: "" });
      setMessage("ChatGPT 연결 완료");
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function saveKey() {
    try {
      await api.saveApiKey(key);
      setKey("");
      setAuth(await api.getAuth());
      update({ provider: "openai", model: "", chatModel: "" });
    } catch (e) {
      setMessage(errorText(e));
    }
  }
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2>환경 설정</h2>
            <p>StarLight의 읽기 환경과 AI 연결을 관리합니다.</p>
          </div>
          <IconButton title="닫기" onClick={onClose}>
            <X size={20} />
          </IconButton>
        </header>
        <div className="settings-content">
          <h3>AI 연결</h3>
          <label>
            AI 서비스
            <select
              value={settings.provider}
              onChange={(e) =>
                update({ provider: e.target.value as Provider, model: "", chatModel: "" })
              }
            >
              <option value="mock">개발용 데모</option>
              <option value="chatgpt">ChatGPT 구독</option>
              <option value="openai">OpenAI API 키</option>
            </select>
          </label>
          <div className="connection-card">
            <div>
              <strong>ChatGPT</strong>
              <p>공식 OAuth로 구독 계정 연결</p>
            </div>
            <button
              className="primary small"
              disabled={busy}
              onClick={() => void signIn()}
            >
              {busy ? <Loader2 className="spin" size={16} /> : null}Continue
              with ChatGPT
            </button>
          </div>
          {auth.accounts.map((a) => (
            <div className="account-row" key={a.id}>
              <span>
                {a.label} {a.id === auth.activeAccount ? "· 선택됨" : ""}
              </span>
              <button
                onClick={() =>
                  void (
                    a.connected
                      ? api.selectAccount(a.id).then((v) => {
                          setAuth(v);
                          update({ provider: "chatgpt", model: "", chatModel: "" });
                        })
                      : signIn(a.id)
                  ).catch((e) => setMessage(errorText(e)))
                }
              >
                {a.connected ? "선택" : "재연결"}
              </button>
              {a.connected && (
                <button
                  onClick={() =>
                    void api
                      .signOut(a.id)
                      .then(setAuth)
                      .catch((e) => {
                        setMessage(errorText(e));
                        void api.getAuth().then(setAuth);
                      })
                  }
                >
                  로그아웃
                </button>
              )}
            </div>
          ))}
          <label>
            OpenAI API 키
            <div className="input-row">
              <input
                type="password"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder={auth.apiKey ? "저장됨 · 새 키 입력" : "sk-..."}
              />
              <button onClick={() => void saveKey()}>연결</button>
            </div>
          </label>
          <label>
            번역 모델
            <select
              aria-label="번역 모델"
              value={settings.model}
              onChange={(e) => update({ model: e.target.value })}
            >
              <option value="">자동 선택</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            채팅 모델
            <select
              aria-label="채팅 모델"
              value={settings.chatModel ?? settings.model}
              onChange={(e) => update({ chatModel: e.target.value })}
            >
              <option value="">자동 선택</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <p className="hint">
            번역 모델을 바꿔도 기존 번역은 유지됩니다. 다시 번역할 때 적용됩니다.
          </p>
          {message && <p className="notice">{message}</p>}
          <p className="hint">
            실제 AI 서비스를 선택하면 논문 문맥, 번역할 문장과 필요한 표·이미지 영역,
            질문에 포함된 내용이 선택한 서비스로 전송됩니다.
          </p>
          <h3>읽기 및 번역</h3>
          {guide && (
            <details className="paper-glossary">
              <summary>이 논문의 용어 사전</summary>
              <p>{guide.summary}</p>
              <dl>{guide.terms.map((term) => (
                <Fragment key={term.source}><dt>{term.source}</dt>
                  <dd>{term.mode === "preserve" ? "원문 유지" : term.korean}</dd></Fragment>
              ))}</dl>
            </details>
          )}
          <label>
            자동 번역 범위
            <select
              value={settings.mode}
              onChange={(e) =>
                update({ mode: e.target.value as Settings["mode"] })
              }
            >
              <option value="current">현재 페이지</option>
              <option value="smart">현재 및 다음 2페이지</option>
              <option value="all">전체 논문</option>
            </select>
          </label>
          <label>
            동시 번역 페이지 수
            <select aria-label="동시 번역 페이지 수"
              value={settings.translationConcurrency ?? 3}
              onChange={(e) => update({ translationConcurrency: Number(e.target.value) })}>
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}페이지{n === 3 ? " (권장)" : ""}</option>)}
            </select>
          </label>
          <p className="hint">본문은 바로 번역하고 표·이미지는 별도로 분석합니다. 결과는 완성되는 부분부터 저장합니다.</p>
          <label>
            번역 용어 사전
            <textarea
              rows={3}
              value={settings.glossary}
              onChange={(e) => update({ glossary: e.target.value })}
              placeholder="예: substrate = 기판"
            />
          </label>
          <label>
            테마
            <select
              value={settings.theme}
              onChange={(e) =>
                update({ theme: e.target.value as Settings["theme"] })
              }
            >
              <option value="light">라이트</option>
              <option value="dark">다크</option>
            </select>
          </label>
          <AppUpdates />
        </div>
        <footer>
          <button className="primary" onClick={onClose}>
            완료
          </button>
        </footer>
      </section>
    </div>
  );
}
function PagePreview({
  doc,
  number,
  active,
  onClick,
}: {
  doc: PDFDocumentProxy;
  number: number;
  active: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    let task:
      | ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>
      | undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      void (async () => {
        const p = await doc.getPage(number);
        const c = ref.current;
        if (cancelled || !c) return;
        const original = p.getViewport({ scale: 1 });
        const viewport = p.getViewport({ scale: 124 / original.width });
        c.width = Math.round(viewport.width);
        c.height = Math.round(viewport.height);
        task = p.render({ canvas: c, viewport });
        await task.promise;
      })().catch(() => {});
    });
    if (ref.current) observer.observe(ref.current);
    return () => {
      cancelled = true;
      observer.disconnect();
      task?.cancel();
    };
  }, [doc, number]);
  return (
    <button
      className={`page-preview ${active ? "active" : ""}`}
      onClick={onClick}
    >
      <canvas ref={ref} width={124} height={160} />
      <span>{number}</span>
    </button>
  );
}
export default function App() {
  const { settings, setSettings } = usePreferences();
  const [papers, setPapers] = useState<Paper[]>([]),
    [tabs, setTabs] = useState<string[]>([]),
    [tabDrag, setTabDrag] = useState<{
      id: string;
      beforeId?: string | null;
    } | null>(null),
    [tabPickerOpen, setTabPickerOpen] = useState(false),
    [workspaceReady, setWorkspaceReady] = useState(false),
    [paper, setPaper] = useState<Paper | null>(null),
    [savingPaper, setSavingPaper] = useState(false),
    [saveDestination, setSaveDestination] = useState<{
      id: string;
      title: string;
      folder: string;
    } | null>(null),
    [newSaveFolder, setNewSaveFolder] = useState<string | null>(null),
    [doc, setDoc] = useState<PDFDocumentProxy | null>(null),
    [pages, setPages] = useState<Record<number, PageData>>({}),
    [savedPageRevision, setSavedPageRevision] = useState(0),
    [page, setPage] = useState(1),
    [translationPage, setTranslationPage] = useState(1),
    [requestedPage, setRequestedPage] = useState<number | null>(null),
    [forceTranslation, setForceTranslation] = useState(false),
    [translateAll, setTranslateAll] = useState(false),
    [forceAll, setForceAll] = useState(false),
    [zoom, setZoom] = useState(1),
    [translations, setTranslations] = useState<Record<number, Translation[]>>(
      {},
    ),
    [translationProgress, setTranslationProgress] = useState<Record<number, {
      phase: "image" | "guide" | "layout" | "translation";
      items: Translation[];
      completed: number;
      total?: number;
      visualPending?: number;
      startedAt?: number;
      bodyMs?: number;
      bodyCached?: boolean;
    }>>({}),
    [translationErrors, setTranslationErrors] = useState<
      Record<number, string>
    >({}),
    [retry, setRetry] = useState(0),
    [hover, setHover] = useState(""),
    [notes, setNotes] = useState<Note[]>([]),
    [messages, setMessages] = useState<Message[]>([]),
    [chatSessions, setChatSessions] = useState<ChatSession[]>([]),
    [chatSessionId, setChatSessionId] = useState<string | null>(null),
    [chatHistoryOpen, setChatHistoryOpen] = useState(false),
    [chatSessionLoading, setChatSessionLoading] = useState(false),
    [question, setQuestion] = useState(""),
    [questionPage, setQuestionPage] = useState<number | null>(null),
    [chatOpen, setChatOpen] = useState(false),
    [chatBusy, setChatBusy] = useState(false),
    [areaMode, setAreaMode] = useState(false),
    [selected, setSelected] = useState<{
      text: string;
      sentence?: Sentence;
      page: number;
    } | null>(null),
    [image, setImage] = useState<string | undefined>(),
    [attachPdf, setAttachPdf] = useState(false),
    [sidebar, setSidebar] = useState(true),
    [sidebarPeek, setSidebarPeek] = useState(false),
    [sidebarDetail, setSidebarDetail] = useState(false),
    [sidebarInteraction, setSidebarInteraction] = useState(false),
    [sidebarWidth, setSidebarWidth] = useState(() =>
      window.innerWidth <= 1100 ? 200 : 238,
    ),
    [viewportWidth, setViewportWidth] = useState(window.innerWidth),
    [chatWidth, setChatWidth] = useState(() =>
      window.innerWidth <= 1100 ? 280 : 330,
    ),
    [resizingPanel, setResizingPanel] = useState<ResizablePanel | null>(null),
    [section, setSection] = useState<"library" | "notes" | "pages">("library"),
    [folders, setFolders] = useState<string[]>([]),
    [selectedFolder, setSelectedFolder] = useState(""),
    [settingsOpen, setSettingsOpen] = useState(false),
    [leftPercent, setLeftPercent] = useState(54),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [dragging, setDragging] = useState(false),
    [editor, setEditor] = useState<{
      kind: "note";
      text: string;
    } | null>(null);
  const translationErrorRef = useRef<Record<number, string>>({}),
    sidebarDock = useRef<HTMLDivElement>(null),
    sidebarCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    sidebarWidthRef = useRef(sidebarWidth),
    chatWidthRef = useRef(chatWidth),
    panelResize = useRef<{
      panel: ResizablePanel;
      pointerId: number;
      startX: number;
      startWidth: number;
    } | null>(null),
    originalPanel = useRef<HTMLDivElement>(null),
    tabViews = useRef(new Map<string, TabView>()),
    pendingView = useRef<TabView | null>(null),
    pendingTranslationOffsets = useRef<Record<number, number>>({}),
    topTabs = useRef<HTMLDivElement>(null),
    initialPageRef = useRef(1),
    translationRef = useRef<Record<number, Translation[]>>({}),
    translationKeyRef = useRef(""),
    loadVersion = useRef(0),
    activeRequests = useRef(new Map<number, string>()),
    bodyRequests = useRef(new Set<string>()),
    chatRequest = useRef<string | null>(null),
    chatSessionRef = useRef<string | null>(null),
    chatSessionVersion = useRef(0),
    chatEnd = useRef<HTMLDivElement>(null),
    pageRef = useRef(page),
    paperRef = useRef(paper),
    settingsRef = useRef(settings),
    messagesRef = useRef(messages),
    pagesRef = useRef(pages);
  pageRef.current = page;
  paperRef.current = paper;
  settingsRef.current = settings;
  messagesRef.current = messages;
  pagesRef.current = pages;
  function report(e: unknown) {
    setError(errorText(e));
  }
  function revealSidebar() {
    if (sidebarCloseTimer.current) clearTimeout(sidebarCloseTimer.current);
    sidebarCloseTimer.current = null;
    if (!sidebar) setSidebarPeek(true);
  }
  function scheduleSidebarClose() {
    if (sidebar || panelResize.current?.panel === "sidebar") return;
    if (sidebarCloseTimer.current) clearTimeout(sidebarCloseTimer.current);
    sidebarCloseTimer.current = setTimeout(() => {
      if (
        panelResize.current?.panel !== "sidebar" &&
        !sidebarDock.current?.matches(":hover")
      ) {
        setSidebarPeek(false);
        setSidebarDetail(false);
      }
      sidebarCloseTimer.current = null;
    }, 100);
  }
  useEffect(
    () => () => {
      if (sidebarCloseTimer.current) clearTimeout(sidebarCloseTimer.current);
    },
    [],
  );
  function updateSettings(patch: Partial<Settings>) {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
    void api.saveSettings(next).catch(report);
  }
  function setSidebarSize(width: number) {
    const next = clampSidebarWidth(width);
    sidebarWidthRef.current = next;
    setSidebarWidth(next);
  }
  const maximumChatWidth = Math.max(
    minimumChatWidth,
    Math.min(
      650,
      Math.round((viewportWidth - (sidebar ? sidebarWidth : 48)) * 0.58),
    ),
  );
  function setChatSize(width: number) {
    const next = Math.round(
      Math.max(minimumChatWidth, Math.min(maximumChatWidth, width)),
    );
    chatWidthRef.current = next;
    setChatWidth(next);
  }
  useEffect(() => {
    setChatSize(
      typeof settings.chatWidth === "number" &&
        Number.isFinite(settings.chatWidth)
        ? settings.chatWidth
        : chatWidthRef.current,
    );
  }, [settings.chatWidth, maximumChatWidth]);
  useEffect(() => {
    if (
      typeof settings.sidebarWidth === "number" &&
      Number.isFinite(settings.sidebarWidth)
    )
      setSidebarSize(settings.sidebarWidth);
  }, [settings.sidebarWidth]);
  useEffect(() => {
    const clampToWindow = () => {
      setViewportWidth(window.innerWidth);
      setSidebarSize(sidebarWidthRef.current);
    };
    window.addEventListener("resize", clampToWindow);
    return () => window.removeEventListener("resize", clampToWindow);
  }, []);
  function startPanelResize(
    event: React.PointerEvent<HTMLDivElement>,
    panel: ResizablePanel,
  ) {
    if (event.button !== 0) return;
    event.preventDefault();
    if (panel === "sidebar") revealSidebar();
    panelResize.current = {
      panel,
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth:
        panel === "sidebar" ? sidebarWidthRef.current : chatWidthRef.current,
    };
    setResizingPanel(panel);
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function movePanelResize(event: React.PointerEvent<HTMLDivElement>) {
    const drag = panelResize.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.panel === "sidebar")
      setSidebarSize(drag.startWidth + event.clientX - drag.startX);
    else setChatSize(drag.startWidth + drag.startX - event.clientX);
  }
  function finishPanelResize(event: React.PointerEvent<HTMLDivElement>) {
    const drag = panelResize.current;
    if (drag?.pointerId !== event.pointerId) return;
    panelResize.current = null;
    setResizingPanel(null);
    if (drag.panel === "sidebar")
      updateSettings({ sidebarWidth: sidebarWidthRef.current });
    else updateSettings({ chatWidth: chatWidthRef.current });
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (drag.panel === "sidebar" && !sidebarDock.current?.matches(":hover"))
      scheduleSidebarClose();
  }
  function resizePanelWithKeyboard(
    event: React.KeyboardEvent<HTMLDivElement>,
    panel: ResizablePanel,
  ) {
    const isSidebar = panel === "sidebar";
    const width = isSidebar ? sidebarWidthRef.current : chatWidthRef.current;
    const step = isSidebar ? 16 : -16;
    const target =
      event.key === "ArrowLeft"
        ? width - step
        : event.key === "ArrowRight"
          ? width + step
          : event.key === "Home"
            ? isSidebar
              ? minimumSidebarWidth
              : minimumChatWidth
            : event.key === "End"
              ? isSidebar
                ? maximumSidebarWidth()
                : maximumChatWidth
              : null;
    if (target === null) return;
    event.preventDefault();
    if (isSidebar) {
      setSidebarSize(target);
      updateSettings({ sidebarWidth: sidebarWidthRef.current });
    } else {
      setChatSize(target);
      updateSettings({ chatWidth: chatWidthRef.current });
    }
  }
  async function refreshLibrary() {
    const [rows, directories] = await Promise.all([
      api.listPapers(),
      api.listFolders(),
    ]);
    setPapers(rows);
    setFolders(directories);
    setPaper((current) =>
      current
        ? (rows.find((row) => row.id === current.id) ?? current)
        : current,
    );
  }
  useEffect(() => {
    void Promise.all([api.getSettings(), api.listPapers(), api.listFolders()])
      .then(([preferences, rows, directories]) => {
        settingsRef.current = preferences;
        setSettings(preferences);
        setPapers(rows);
        setFolders(directories);
        const ids = new Set(rows.map((row) => row.id));
        const restoredTabs = (
          preferences.openTabs ?? rows.slice(0, 1).map((row) => row.id)
        ).filter((id) => ids.has(id));
        setTabs(restoredTabs);
        const active = restoredTabs.includes(preferences.activePaperId ?? "")
          ? preferences.activePaperId
          : restoredTabs.at(-1);
        const restoredPaper = rows.find((row) => row.id === active);
        if (restoredPaper) void openPaper(restoredPaper);
        setWorkspaceReady(true);
      })
      .catch(report);
    const dispose = api.onStream((event) => {
      if (event.requestId !== chatRequest.current) return;
      if (event.delta) {
        setMessages((old) => {
          if (event.requestId !== chatRequest.current) return old;
          const next = [...old];
          const last = next.at(-1);
          if (last?.role === "assistant")
            next[next.length - 1] = {
              ...last,
              content: last.content + event.delta,
            };
          messagesRef.current = next;
          return next;
        });
      }
    });
    return dispose;
  }, []);
  useEffect(() => {
    if (!workspaceReady) return;
    const activePaperId = paper?.id ?? null;
    const previous = settingsRef.current;
    if (!tabs.length && previous.openTabs === undefined) return;
    if (
      JSON.stringify(previous.openTabs) !== JSON.stringify(tabs) ||
      previous.activePaperId !== activePaperId
    )
      updateSettings({ openTabs: tabs, activePaperId });
  }, [workspaceReady, tabs, paper?.id]);
  useEffect(() => {
    topTabs.current
      ?.querySelector(".tab.current")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [workspaceReady, paper?.id]);
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages.length, messages.at(-1)?.content]);
  useEffect(() => {
    translationErrorRef.current = {};
    setTranslationErrors({});
  }, [settings.provider, settings.model, settings.glossary]);
  useLayoutEffect(() => {
    if (!doc) return;
    const container = originalPanel.current;
    scrollToPage(container, initialPageRef.current);
    const view = pendingView.current;
    const row = container?.querySelector<HTMLElement>(
      `.reader-page-card[data-page="${initialPageRef.current}"]`,
    );
    if (view && container && row) {
      container.scrollTop += view.offset * row.getBoundingClientRect().height;
      container.scrollLeft = view.scrollLeft;
    }
    pendingView.current = null;
  }, [doc]);
  function rememberTab() {
    const current = paperRef.current;
    const container = originalPanel.current;
    if (!current || !doc || !container) return;
    const number = visiblePage(container) ?? pageRef.current;
    const row = container.querySelector<HTMLElement>(
      `.reader-page-card[data-page="${number}"]`,
    );
    const padding = parseFloat(getComputedStyle(container).paddingTop) || 0;
    tabViews.current.set(current.id, {
      page: number,
      offset: row
        ? (container.getBoundingClientRect().top +
            padding -
            row.getBoundingClientRect().top) /
          Math.max(1, row.getBoundingClientRect().height)
        : 0,
      scrollLeft: container.scrollLeft,
      translationOffsets: Object.fromEntries(
        Array.from(
          container.querySelectorAll<HTMLElement>(
            ".translation-scroll[data-page-number]",
          ),
        )
          .filter((element) => element.scrollTop > 0)
          .map((element) => [
            Number(element.dataset.pageNumber),
            element.scrollTop,
          ]),
      ),
      zoom,
      chatOpen,
      chatSessionId,
      chatHistoryOpen,
      question,
      questionPage,
      image,
      attachPdf,
      translations: translationRef.current,
      translationKey: translationKeyRef.current,
      requestedPage,
      translateAll,
    });
  }
  function stopChat() {
    if (chatRequest.current) {
      void api.cancel(chatRequest.current);
      const current = paperRef.current;
      if (current && chatSessionRef.current)
        void api
          .saveMessages(
            current.id,
            messagesRef.current.filter(
              (message) => message.role !== "assistant" || message.content,
            ),
            chatSessionRef.current,
          )
          .catch(report);
    }
    chatRequest.current = null;
    setChatBusy(false);
  }
  function activateChatSession(id: string | null, data: Message[]) {
    chatSessionRef.current = id;
    setChatSessionId(id);
    messagesRef.current = data;
    setMessages(data);
  }
  async function refreshChatSessions(documentId: string) {
    const sessions = await api.listChatSessions(documentId);
    if (paperRef.current?.id === documentId) setChatSessions(sessions);
  }
  function showChatHistory() {
    setChatHistoryOpen(true);
    if (paperRef.current)
      void refreshChatSessions(paperRef.current.id).catch(report);
  }
  async function changeChatSession(session?: ChatSession) {
    const current = paperRef.current;
    if (!current || chatSessionLoading) return;
    if (session && session.id === chatSessionRef.current) {
      setChatHistoryOpen(false);
      return;
    }
    stopChat();
    const version = ++chatSessionVersion.current;
    setChatSessionLoading(true);
    try {
      const next = session ?? (await api.createChatSession(current.id));
      const data = session
        ? await api.loadMessages(current.id, session.id)
        : [];
      if (
        version !== chatSessionVersion.current ||
        current.id !== paperRef.current?.id
      )
        return;
      activateChatSession(next.id, data);
      if (!session) setChatSessions((old) => [next, ...old]);
      setQuestion("");
      setQuestionPage(null);
      setImage(undefined);
      setAttachPdf(false);
      setChatHistoryOpen(false);
      void refreshChatSessions(current.id).catch(report);
    } catch (e) {
      if (version === chatSessionVersion.current) report(e);
    } finally {
      if (version === chatSessionVersion.current) setChatSessionLoading(false);
    }
  }
  async function openPaper(p: Paper) {
    if (paperRef.current?.id === p.id && doc) return;
    rememberTab();
    stopChat();
    const view = tabViews.current.get(p.id);
    const cacheKey = p.id;
    const restoredTranslations =
      view?.translationKey === cacheKey ? view.translations : {};
    const initialPage = view?.page ?? p.lastPage ?? 1;
    const v = ++loadVersion.current;
    chatSessionVersion.current++;
    setChatSessionLoading(false);
    pendingView.current = view ?? null;
    pendingTranslationOffsets.current = { ...view?.translationOffsets };
    setLoading(true);
    paperRef.current = p;
    setPaper(p);
    setTabs((old) => (old.includes(p.id) ? old : [...old, p.id]));
    pageRef.current = initialPage;
    setPage(initialPage);
    initialPageRef.current = initialPage;
    setZoom(view?.zoom ?? 1);
    setRequestedPage(view?.requestedPage ?? null);
    setForceTranslation(false);
    setTranslateAll(view?.translateAll ?? false);
    setForceAll(false);
    setQuestion(view?.question ?? "");
    setQuestionPage(view?.questionPage ?? null);
    setChatOpen(view?.chatOpen ?? false);
    setChatHistoryOpen(view?.chatHistoryOpen ?? false);
    setAttachPdf(view?.attachPdf ?? false);
    setAreaMode(false);
    setDoc(null);
    setPages({});
    translationKeyRef.current = cacheKey;
    translationRef.current = restoredTranslations;
    setTranslations(restoredTranslations);
    setNotes([]);
    setChatSessions([]);
    activateChatSession(null, []);
    setSelected(null);
    setImage(view?.image);
    setHover("");
    translationErrorRef.current = {};
    setTranslationErrors({});
    try {
      const [bytes, saved, savedNotes, savedSessions] = await Promise.all([
        api.readPdf(p.id),
        api.loadPages(p.id),
        api.listNotes(p.id),
        api.listChatSessions(p.id),
      ]);
      if (v !== loadVersion.current) return;
      const selectedSession =
        savedSessions.find((session) => session.id === view?.chatSessionId) ??
        savedSessions[0];
      const savedMessages = selectedSession
        ? await api.loadMessages(p.id, selectedSession.id)
        : [];
      const pdf = await openPdf(bytes);
      if (v !== loadVersion.current) {
        void pdf.loadingTask.destroy();
        return;
      }
      setDoc(pdf);
      const initial = Math.max(1, Math.min(initialPage, pdf.numPages));
      initialPageRef.current = initial;
      setPage(initial);
      setNotes(savedNotes);
      setChatSessions(savedSessions);
      activateChatSession(selectedSession?.id ?? null, savedMessages);
      const cache = Object.fromEntries(saved
        .filter((item) => item.extractionVersion === PAGE_EXTRACTION_VERSION && (item.layoutVersion || item.visualVersion === 1))
        .map((item) => [item.page, item]));
      setPages(cache);
      pagesRef.current = cache;
      void api
        .updatePaper(p.id, { pages: pdf.numPages, lastPage: initial })
        .then(refreshLibrary)
        .catch(report);
      void (async () => {
        const data = { ...cache };
        const remaining = new Set(
          Array.from({ length: pdf.numPages }, (_, i) => i + 1).filter(
            (n) => !data[n],
          ),
        );
        while (remaining.size) {
          if (v !== loadVersion.current) return;
          const priorityPages = [pageRef.current, pageRef.current + 1];
          const n =
            priorityPages.find((number) => remaining.has(number)) ??
            remaining.values().next().value!;
          remaining.delete(n);
          data[n] = await extractPage(pdf, p.id, n);
          if (v !== loadVersion.current) return;
          setPages((old) => ({ ...old, [n]: data[n] }));
          if (n === initial || Object.keys(data).length % 8 === 0) {
            await api.savePages(p.id, Object.values(data));
            if (v === loadVersion.current) setSavedPageRevision((value) => value + 1);
          }
        }
        await api.savePages(p.id, Object.values(data));
        if (v === loadVersion.current) setSavedPageRevision((value) => value + 1);
      })().catch((e) => {
        if (v === loadVersion.current) report(e);
      });
    } catch (e) {
      if (v === loadVersion.current) report(e);
    } finally {
      if (v === loadVersion.current) setLoading(false);
    }
  }
  async function importPapers(dropped?: File[], folder = "", saved = false) {
    try {
      const imported = dropped
        ? await api.importPaths(
            dropped.map((file) => api.filePath(file)),
            folder,
            saved,
          )
        : await api.pickPdf(folder, saved);
      await refreshLibrary();
      if (imported.length) {
        setTabs((old) => [...new Set([...old, ...imported.map((p) => p.id)])]);
        await openPaper(imported[0]);
      }
    } catch (e) {
      report(e);
    }
  }
  async function applyLibrarySave(
    id: string,
    saved: boolean,
    folder?: string,
    title?: string,
  ) {
    if (savingPaper) return;
    setSavingPaper(true);
    try {
      await api.updatePaper(id, {
        saved,
        ...(folder !== undefined ? { folder } : {}),
        ...(title !== undefined ? { title: title.trim() } : {}),
      });
      await refreshLibrary();
      setSaveDestination(null);
      setNewSaveFolder(null);
    } catch (e) {
      report(e);
    } finally {
      setSavingPaper(false);
    }
  }
  function toggleLibrarySave() {
    if (!paper || savingPaper) return;
    if (paper.saved) void applyLibrarySave(paper.id, false);
    else {
      setNewSaveFolder(null);
      setSaveDestination({
        id: paper.id,
        title: paper.title,
        folder: folders.includes(paper.folder) ? paper.folder : "",
      });
    }
  }
  async function createSaveFolder() {
    if (!saveDestination || !newSaveFolder?.trim() || savingPaper) return;
    setSavingPaper(true);
    try {
      const folder = await api.createFolder(
        saveDestination.folder,
        newSaveFolder.trim(),
      );
      await refreshLibrary();
      setSaveDestination((current) =>
        current ? { ...current, folder } : current,
      );
      setNewSaveFolder(null);
    } catch (e) {
      report(e);
    } finally {
      setSavingPaper(false);
    }
  }
  function recordOriginalPage(n: number) {
    if (pageRef.current === n) return;
    pageRef.current = n;
    setPage(n);
    if (paperRef.current) {
      const id = paperRef.current.id;
      setPapers((old) =>
        old.map((item) => (item.id === id ? { ...item, lastPage: n } : item)),
      );
      void api.updatePaper(id, { lastPage: n }).catch(report);
    }
  }
  function goPage(n: number) {
    const next = Math.max(1, Math.min(doc?.numPages || 1, Math.round(n)));
    setHover("");
    setSelected(null);
    recordOriginalPage(next);
    scrollToPage(originalPanel.current, next);
  }
  function onReaderScroll() {
    const number = visiblePage(originalPanel.current);
    if (number) recordOriginalPage(number);
  }
  function setPageTranslationError(number: number, message?: string) {
    const errors = { ...translationErrorRef.current };
    if (message) errors[number] = message;
    else delete errors[number];
    translationErrorRef.current = errors;
    setTranslationErrors(errors);
  }
  const settingsKey = JSON.stringify([
    settings.provider,
    settings.model,
    settings.glossary,
  ]);
  useEffect(() => {
    if(!doc) return;
    let cancelled=false;
    for(const entry of Object.values(pages)) {
      if(!entry.layoutVersion || entry.alignmentVersion===1) continue;
      void alignPage(doc,entry).then(aligned=>{
        if(cancelled || pagesRef.current[entry.page]!==entry) return;
        const next={...pagesRef.current,[entry.page]:aligned};
        pagesRef.current=next;setPages(next);
      }).catch(error=>{if(!cancelled)report(error);});
    }
    return ()=>{cancelled=true;};
  },[doc,pages]);
  // Prioritize the next visible body after active text requests finish.
  useEffect(() => {
    if (!translateAll && !bodyRequests.current.size) setTranslationPage(page);
  }, [page, translateAll, translationProgress]);
  useEffect(() => {
    if (!paper || !doc) return;
    const key = paper.id;
    translationKeyRef.current = key;
    let cancelled = false;
    void api
      .cachedTranslations(paper.id, settings)
      .then((cached) => {
        if (cancelled || translationKeyRef.current !== key) return;
        const next = { ...cached, ...translationRef.current };
        translationRef.current = next;
        setTranslations(next);
      })
      .catch(report);
    return () => {
      cancelled = true;
    };
  }, [paper?.id, doc, settingsKey, savedPageRevision]);
  useEffect(() => {
    if (
      !paper ||
      !doc ||
      chatBusy ||
      (!settings.autoTranslate && !translateAll && requestedPage === null)
    )
      return;
    let stopped = false;
    const ownRequests = new Map<number, string>();
    const subscriptions = new Set<() => void>();
    const imageRequests = new Set<AbortController>();
    const runVisual = taskQueue(2);
    const pageCompletions: Promise<void>[] = [];
    const automatic =
      !translateAll && settings.mode === "current"
        ? [translationPage]
        : !translateAll && settings.mode === "smart"
          ? [translationPage, translationPage + 1, translationPage + 2]
          : [translationPage, ...Array.from({ length: doc.numPages }, (_, i) => i + 1)];
    const targets = [
      ...new Set([
        ...(requestedPage ? [requestedPage] : []),
        ...(settings.autoTranslate || translateAll ? automatic : []),
      ]),
    ].filter((n) => n >= 1 && n <= doc.numPages);
    const key = paper.id;
    if (translationKeyRef.current !== key) {
      translationKeyRef.current = key;
      translationRef.current = {};
      setTranslations({});
    }
    const timer = setTimeout(
      () =>
        void (async () => {
          let cursor = 0;
          const worker = async () => {
            while (cursor < targets.length && !stopped) {
              const number = targets[cursor++];
              if (stopped) return;
              const manual = number === requestedPage;
              let entry = pagesRef.current[number];
              while (!entry && !stopped) {
                await new Promise((resolve) => setTimeout(resolve, 100));
                entry = pagesRef.current[number];
              }
              if (stopped || !entry) return;
              const force=forceAll || (manual && forceTranslation);
              const previousTranslations=translationRef.current[number];
              const bodyCached=previousTranslations && bodyPage(entry).sentences.every(s=>previousTranslations.some(t=>t.id===s.id));
              const visualsCached=settings.provider==="mock" || !(entry.visualRegions??[]).some(r=>!entry.completedVisualRegions?.includes(r.id));
              if (
                (!entry.sentences.length && !entry.visualRegions?.length) ||
                (bodyCached && visualsCached && !force) ||
                (!manual && translationErrorRef.current[number])
              ) {
                continue;
              }
              const requestId = uid();
              ownRequests.set(number, requestId);
              activeRequests.current.set(number, requestId);
              const startedAt=Date.now(), started=performance.now();
              let bodyMs:number|undefined, bodyWasCached=Boolean(bodyCached&&!force), bodySucceeded=false;
              let reviewedEntry = entry;
              const oldTranslations = translationRef.current[number];
              const visualTargets=settings.provider==="mock"?[]:(entry.visualRegions??[]).filter(r=>force || !entry.completedVisualRegions?.includes(r.id));
              let visualPending=visualTargets.length, bodyFinished=false;
              const committed=new Map((oldTranslations??[]).map(t=>[t.id,t]));
              const partial=new Map<string,Translation>();
              const visualResults=new Map<string,VisualResult>();
              const errors:string[]=[];
              const applyPage=()=>{
                pagesRef.current={...pagesRef.current,[number]:reviewedEntry};
                setPages(pagesRef.current);
              };
              const commitItems=()=>{
                translationRef.current={...translationRef.current,[number]:[...committed.values()]};
                setTranslations(translationRef.current);
              };
              const progress=()=>{
                if(stopped) return;
                const visible=new Map(committed);
                for(const [id,item] of partial) visible.set(id,item);
                setTranslationProgress(current=>({...current,[number]:{
                  phase:bodyFinished&&visualPending?"layout":"translation",
                  items:[...visible.values()],completed:partial.size,total:bodyPage(reviewedEntry).sentences.length,visualPending,
                  startedAt,bodyMs,bodyCached:bodyWasCached,
                }}));
              };
              const applyVisual=(result:VisualResult)=>{
                if(stopped || visualResults.has(result.regionId)) return;
                for(const sentence of reviewedEntry.sentences.filter(s=>s.visualRegionId===result.regionId)) committed.delete(sentence.id);
                reviewedEntry=mergeVisualResult(reviewedEntry,result);
                visualResults.set(result.regionId,result);
                for(const t of result.translations) committed.set(t.id,t);
                applyPage(); commitItems(); progress();
              };
              progress();
              const unsubscribeTranslation=api.onTranslation(event=>{
                if(stopped || event.requestId!==requestId) return;
                if(event.bodyCached!==undefined) bodyWasCached=event.bodyCached;
                if(event.visualResult) { applyVisual(event.visualResult); return; }
                if(event.page) {
                  const existing=reviewedEntry;
                  reviewedEntry={...event.page,sentences:event.page.sentences.map(s=>existing.sentences.find(current=>current.id===s.id&&current.sourceImage)??s)};
                  for(const result of visualResults.values()) reviewedEntry=mergeVisualResult(reviewedEntry,result);
                  applyPage();
                }
                if(event.sentence) partial.set(event.sentence.id,event.sentence);
                progress();
              });
              subscriptions.add(unsubscribeTranslation);
              const imageController=new AbortController();
              imageRequests.add(imageController);
              const request={requestId,paper,page:entry,
                previous:pagesRef.current[number-1]?.text.slice(-1800)||"",
                next:pagesRef.current[number+1]?.text.slice(0,1800)||"",
                abstract:pagesRef.current[1]?.text.slice(0,3000)||"",settings,force,
              };
              let body:Promise<void>=Promise.resolve();
              const complete=(async()=>{
              try {
                bodyRequests.current.add(requestId);
                // Start text translation before rendering or awaiting any visual crop.
                body=api.translate(request).then(result=>{
                  if(stopped) return;
                  bodySucceeded=true;
                  if(bodyPage(entry).sentences.length) bodyMs=performance.now()-started;
                  for(const t of result) committed.set(t.id,t);
                  partial.clear(); commitItems();
                }).catch(error=>{ if(!stopped) errors.push(errorText(error)); })
                  .finally(()=>{bodyRequests.current.delete(requestId);bodyFinished=true;progress();});
                let visualCursor=0;
                const visualWorker=async()=>{
                  while(visualCursor<visualTargets.length && !stopped) {
                    const region=visualTargets[visualCursor++];
                    try {
                      await runVisual(imageController.signal,async()=>{
                      const input=await renderVisualInput(doc,number,region,imageController.signal);
                      if(stopped) return;
                      reviewedEntry={...reviewedEntry,sentences:reviewedEntry.sentences.map(s=>s.visualRegionId===region.id?{
                        ...s,sourceImage:input.image,imageBox:[0,0,1,1],imageSize:[(region.box[2]-region.box[0])*(entry.sourceSize?.[0]??612),(region.box[3]-region.box[1])*(entry.sourceSize?.[1]??792)],
                      }:s)};
                      applyPage();
                      const response=await api.translateVisuals({...request,visuals:[input]});
                      if(stopped) return;
                      response.results.forEach(applyVisual);
                      if(response.warnings.length) errors.push("표·이미지 분석: "+response.warnings.join(" / "));
                      });
                    } catch(error) { if(!stopped) errors.push("표·이미지 분석: "+errorText(error)); }
                    finally { visualPending--; progress(); }
                  }
                };
                await Promise.all([body,...Array.from({length:Math.min(2,visualTargets.length)},()=>visualWorker())]);
                if(!stopped) {
                  const timing:PageTranslationTiming={startedAt,totalMs:performance.now()-started,bodyMs,bodyCached:bodyWasCached,
                    status:!errors.length?"completed":(bodySucceeded&&bodyPage(entry).sentences.length>0)||visualResults.size>0?"partial":"failed",
                    provider:settings.provider,model:settings.model,
                  };
                  try { await api.savePageTiming(paper.id,number,timing); }
                  catch(error) { report(error); }
                  if(stopped) return;
                  reviewedEntry={...reviewedEntry,translationTiming:timing};
                  applyPage(); commitItems();
                  setPageTranslationError(number,errors.length?errors.join(" / "):undefined);
                  setSavedPageRevision(value=>value+1);
                }
              } finally {
                bodyRequests.current.delete(requestId);
                imageRequests.delete(imageController);
                unsubscribeTranslation(); subscriptions.delete(unsubscribeTranslation);
                if(!stopped) setTranslationProgress(current=>{const next={...current};delete next[number];return next;});
                if(activeRequests.current.get(number)===requestId) activeRequests.current.delete(number);
                ownRequests.delete(number);
              }
              })();
              pageCompletions.push(complete);
              await body;
            }
          };
          const concurrency = Math.max(1, Math.min(4, Math.floor(settings.translationConcurrency ?? 3) || 3));
          await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()));
          await Promise.all(pageCompletions);
          if (!stopped) {
            setRequestedPage(null);
            setForceTranslation(false);
            setForceAll(false);
            setTranslationPage(pageRef.current);
          }
          if (translateAll && !stopped) setTranslateAll(false);
        })(),
      180,
    );
    return () => {
      stopped = true;
      clearTimeout(timer);
      for (const controller of imageRequests) controller.abort();
      for (const unsubscribe of subscriptions) unsubscribe();
      setTranslationProgress({});
      for (const [number, requestId] of ownRequests) {
        void api.cancel(requestId);
        if (activeRequests.current.get(number) === requestId) activeRequests.current.delete(number);
      }
    };
  }, [
    paper?.id,
    doc?.numPages,
    translationPage,
    settingsKey,
    settings.mode,
    settings.autoTranslate,
    settings.translationConcurrency,
    chatBusy,
    requestedPage,
    forceTranslation,
    translateAll,
    forceAll,
    retry,
  ]);
  function translateNow(number: number) {
    setPageTranslationError(number);
    setForceTranslation(Boolean(translationRef.current[number]?.length));
    setRequestedPage(number);
    setRetry((value) => value + 1);
  }
  function startAllPages(number: number, force = false) {
    translationErrorRef.current = {};
    setTranslationErrors({});
    setTranslateAll(true);
    setForceAll(force);
    setForceTranslation(false);
    setRequestedPage(number);
    setRetry((value) => value + 1);
  }
  async function saveNote(
    kind: Note["kind"],
    sentence?: Sentence,
    text?: string,
  ) {
    if (!paper) return;
    const note: Note = {
      id: uid(),
      documentId: paper.id,
      sentenceId: sentence?.id,
      page: sentence?.regions[0]?.page ?? selected?.page ?? page,
      text: text || sentence?.originalText || "",
      color: "#f6d982",
      kind,
    };
    try {
      await api.saveNote(note);
      setNotes((old) => [...old, note]);
      setSelected(null);
    } catch (e) {
      report(e);
    }
  }
  async function sendQuestion(text = question) {
    if (!paper || chatBusy || chatSessionLoading || !text.trim()) return;
    const id = uid(),
      documentId = paper.id;
    let sessionId = chatSessionRef.current;
    chatRequest.current = id;
    setChatOpen(true);
    setChatHistoryOpen(false);
    setChatBusy(true);
    setQuestion("");
    setSelected(null);
    const selectedImage = image;
    const contextPage = questionPage ?? page;
    setQuestionPage(null);
    setImage(undefined);
    const next: Message[] = [
      ...messages,
      {
        role: "user",
        content: text.trim(),
        page: contextPage,
        image: selectedImage,
      },
    ];
    const pending: Message[] = [...next, { role: "assistant", content: "" }];
    setMessages(pending);
    messagesRef.current = pending;
    try {
      if (!sessionId) {
        const session = await api.createChatSession(documentId);
        sessionId = session.id;
        if (chatRequest.current === id) {
          chatSessionRef.current = sessionId;
          setChatSessionId(sessionId);
          setChatSessions((old) => [session, ...old]);
        }
      }
      await api.saveMessages(documentId, next, sessionId);
      if (chatRequest.current !== id) return;
      void refreshChatSessions(documentId).catch(report);
      await Promise.all([...activeRequests.current.values()].map((requestId) => api.cancel(requestId)));
      if (chatRequest.current !== id) return;
      const context = (
        attachPdf
          ? Object.values(pages).sort((a, b) => a.page - b.page)
          : [pages[contextPage - 1], pages[contextPage], pages[contextPage + 1]]
      )
        .filter(Boolean)
        .map((p) => `[p. ${p.page}]\n${p.text}`)
        .join("\n\n")
        .slice(0, attachPdf ? 150000 : 30000);
      await api.chat({
        requestId: id,
        paper,
        messages: next,
        context,
        page: contextPage,
        image: selectedImage,
        file: attachPdf,
        settings,
      });
      if (chatRequest.current === id) {
        await api.saveMessages(documentId, messagesRef.current, sessionId);
        if (chatRequest.current === id) setAttachPdf(false);
        void refreshChatSessions(documentId).catch(report);
      }
    } catch (e) {
      if (chatRequest.current === id) {
        const updated = messagesRef.current.map((m, i) =>
          i === messagesRef.current.length - 1 && m.role === "assistant"
            ? { ...m, content: m.content || errorText(e) }
            : m,
        );
        setMessages(updated);
        if (sessionId) {
          void api
            .saveMessages(documentId, updated, sessionId)
            .then(() => refreshChatSessions(documentId))
            .catch(report);
        }
      }
    } finally {
      if (chatRequest.current === id) {
        chatRequest.current = null;
        setChatBusy(false);
      }
    }
  }
  function askSelection(prefix: string) {
    if (!selected) return;
    setChatOpen(true);
    setChatHistoryOpen(false);
    setQuestion(`${prefix}\n\n${selected.text}`);
    setQuestionPage(selected.page);
    setSelected(null);
  }
  function selectImage(data: string, number: number) {
    setQuestionPage(number);
    setImage(data);
    setAreaMode(false);
    setChatOpen(true);
    setChatHistoryOpen(false);
    setQuestion("이 그림, 표 또는 수식을 논문 문맥에서 설명해 주세요.");
  }
  function closeTab(id: string) {
    const rest = tabs.filter((t) => t !== id);
    setTabs(rest);
    if (id === paper?.id) {
      const next = papers.find(
        (p) => p.id === rest[Math.min(tabs.indexOf(id), rest.length - 1)],
      );
      if (next) void openPaper(next);
      else {
        stopChat();
        loadVersion.current++;
        paperRef.current = null;
        setPaper(null);
        setDoc(null);
        setSelected(null);
        setChatOpen(false);
      }
    }
    tabViews.current.delete(id);
  }
  function tabInsertionPoint(container: HTMLElement, id: string, x: number) {
    for (const tab of container.querySelectorAll<HTMLElement>(
      "[data-paper-tab]",
    )) {
      if (tab.dataset.paperTab === id) continue;
      const bounds = tab.getBoundingClientRect();
      if (x < bounds.left + bounds.width / 2) return tab.dataset.paperTab!;
    }
    return null;
  }
  function dragOverTabs(event: React.DragEvent<HTMLDivElement>) {
    if (!tabDrag || !event.dataTransfer.types.includes(paperTabMime)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    const container = event.currentTarget;
    const bounds = container.getBoundingClientRect();
    if (event.clientX < bounds.left + 24) container.scrollLeft -= 16;
    else if (event.clientX > bounds.right - 24) container.scrollLeft += 16;
    const beforeId = tabInsertionPoint(container, tabDrag.id, event.clientX);
    if (beforeId !== tabDrag.beforeId) setTabDrag({ id: tabDrag.id, beforeId });
  }
  function dropTab(event: React.DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes(paperTabMime)) return;
    event.preventDefault();
    event.stopPropagation();
    const id = event.dataTransfer.getData(paperTabMime);
    const beforeId = tabInsertionPoint(event.currentTarget, id, event.clientX);
    setTabs((old) => {
      if (!old.includes(id)) return old;
      const next = old.filter((tab) => tab !== id);
      const index = beforeId === null ? next.length : next.indexOf(beforeId);
      if (index < 0) return old;
      next.splice(index, 0, id);
      return next.every((tab, i) => tab === old[i]) ? old : next;
    });
    setTabDrag(null);
  }
  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function resize(e: React.PointerEvent<HTMLDivElement>) {
    if (e.buttons !== 1) return;
    const row = e.currentTarget.closest<HTMLElement>(".reader-page-card");
    const source = row?.querySelector<HTMLElement>(".pdf-page-slot");
    const translation = row?.querySelector<HTMLElement>(
      ".page-translation-pane",
    );
    if (!row || !source || !translation) return;
    const baseWidth = source.clientWidth / zoom + translation.clientWidth;
    setLeftPercent(
      Math.max(
        26,
        Math.min(
          74,
          ((e.clientX - row.getBoundingClientRect().left) / zoom / baseWidth) *
            100,
        ),
      ),
    );
  }
  const sidebarDetailVisible =
    sidebarInteraction || (sidebarDetail && (sidebar || sidebarPeek));
  const sidebarPanelVisible = sidebar || sidebarDetailVisible;
  const sidebarLabelsVisible = !sidebar && sidebarPeek && !sidebarDetailVisible;
  const panelWidthHandle = (panel: ResizablePanel) => (
    <div
      className={`panel-width-handle ${panel}-width-handle`}
      title={`드래그하여 ${panel === "sidebar" ? "사이드바" : "AI 질문"} 너비 조절`}
      role="separator"
      aria-orientation="vertical"
      aria-label={
        panel === "sidebar" ? "사이드바 너비 조절" : "AI 질문 너비 조절"
      }
      aria-valuemin={
        panel === "sidebar" ? minimumSidebarWidth : minimumChatWidth
      }
      aria-valuemax={
        panel === "sidebar" ? maximumSidebarWidth() : maximumChatWidth
      }
      aria-valuenow={panel === "sidebar" ? sidebarWidth : chatWidth}
      tabIndex={0}
      onPointerDown={(event) => startPanelResize(event, panel)}
      onPointerMove={movePanelResize}
      onPointerUp={finishPanelResize}
      onPointerCancel={finishPanelResize}
      onLostPointerCapture={finishPanelResize}
      onKeyDown={(event) => resizePanelWithKeyboard(event, panel)}
    />
  );
  const showTranslationPanel =
    translateAll ||
    requestedPage !== null ||
    Object.keys(translationProgress).length > 0 ||
    Object.values(translations).some((result) => result.length > 0) ||
    Object.keys(translationErrors).length > 0;
  useLayoutEffect(() => {
    if (doc && visiblePage(originalPanel.current) !== pageRef.current)
      scrollToPage(originalPanel.current, pageRef.current);
  }, [showTranslationPanel, doc]);
  useLayoutEffect(() => {
    if (!doc || !showTranslationPanel) return;
    for (const [number, offset] of Object.entries(
      pendingTranslationOffsets.current,
    )) {
      const element = originalPanel.current?.querySelector<HTMLElement>(
        `.translation-scroll[data-page-number="${number}"]`,
      );
      if (element && translations[Number(number)]) {
        element.scrollTop = offset;
        delete pendingTranslationOffsets.current[Number(number)];
      }
    }
  }, [doc, showTranslationPanel, translations]);
  async function removeLibraryPaper(id: string) {
    if (id === paperRef.current?.id) {
      loadVersion.current++;
      chatSessionVersion.current++;
      await Promise.all([...activeRequests.current.values()].map((requestId) => api.cancel(requestId)));
      if (chatRequest.current) await api.cancel(chatRequest.current);
      activeRequests.current.clear();
      chatRequest.current = null;
      setChatBusy(false);
      setPaper(null);
      setDoc(null);
      setSelected(null);
      setChatOpen(false);
    }
    await api.removePaper(id);
    tabViews.current.delete(id);
    setTabs((old) => old.filter((tab) => tab !== id));
    await refreshLibrary();
  }
  const libraryPapers = papers.filter((item) => item.saved);
  const saveLabel = paper?.saved ? "저장됨" : "라이브러리에 저장";
  function librarySaveButton(rail = false) {
    return (
      <button
        className={`${rail ? "sidebar-rail-button" : "sidebar-save-button"} ${paper?.saved ? "library-saved" : ""}`}
        aria-label={saveLabel}
        aria-pressed={Boolean(paper?.saved)}
        title={paper?.saved ? "라이브러리에서 제거" : saveLabel}
        disabled={!paper || savingPaper}
        onMouseEnter={revealSidebar}
        onFocus={revealSidebar}
        onClick={() => void toggleLibrarySave()}
      >
        <Star
          size={rail ? 19 : 18}
          fill={paper?.saved ? "currentColor" : "none"}
        />
        <span className={rail ? "sidebar-rail-label" : ""}>{saveLabel}</span>
      </button>
    );
  }
  function openPdfButton(rail = false) {
    return (
      <button
        className={rail ? "sidebar-rail-button" : "sidebar-save-button"}
        aria-label="PDF 열기"
        title="PDF 열기"
        onClick={() => void importPapers()}
        onMouseEnter={revealSidebar}
        onFocus={revealSidebar}
      >
        <Upload size={rail ? 19 : 18} />
        <span className={rail ? "sidebar-rail-label" : ""}>PDF 열기</span>
      </button>
    );
  }
  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault();
        if (Array.from(e.dataTransfer.types).includes("Files"))
          setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length)
          void importPapers(Array.from(e.dataTransfer.files));
      }}
    >
      {navigator.platform.startsWith("Mac") && (
        <div className="window-chrome" aria-hidden="true" />
      )}
      <div className="workspace">
        <div
          ref={sidebarDock}
          className={`sidebar-dock ${sidebar ? "sidebar-pinned" : "sidebar-collapsed"} ${resizingPanel === "sidebar" ? "panel-resizing" : ""}`}
          style={
            {
              "--folio-sidebar-width": `${sidebarWidth}px`,
            } as React.CSSProperties
          }
          onMouseEnter={revealSidebar}
          onMouseLeave={scheduleSidebarClose}
          onBlurCapture={(event) => {
            if (
              !event.currentTarget.contains(event.relatedTarget as Node) &&
              !event.currentTarget.matches(":hover")
            )
              scheduleSidebarClose();
          }}
        >
          {!sidebar && (
            <nav
              className={`sidebar-rail ${sidebarLabelsVisible ? "labels-visible" : ""}`}
              aria-label="접힌 사이드바"
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes("Files")) {
                  event.preventDefault();
                  event.stopPropagation();
                  setSection("library");
                  setSidebarPeek(true);
                  setSidebarDetail(true);
                  setDragging(false);
                }
              }}
            >
              <button
                className="rail-brand-button"
                aria-label="사이드바 펼치기"
                title="사이드바 펼치기"
                onClick={() => {
                  setSidebar(true);
                  setSidebarPeek(false);
                  setSidebarDetail(false);
                }}
              >
                <StarLightBrand />
                <PanelLeftOpen size={17} className="rail-brand-toggle" />
              </button>
              <div className="rail-divider" />
              {sidebarSections.map(({ id, label, Icon }) => (
                <React.Fragment key={id}>
                  <button
                    className={`sidebar-rail-button ${section === id ? "active" : ""}`}
                    title={label}
                    aria-label={label}
                    aria-controls="workspace-sidebar"
                    aria-expanded={sidebarDetailVisible && section === id}
                    onMouseEnter={revealSidebar}
                    onPointerMove={revealSidebar}
                    onFocus={revealSidebar}
                    onClick={() => {
                      setSection(id);
                      setSidebarPeek(true);
                      setSidebarDetail(true);
                    }}
                  >
                    <Icon size={19} />
                    <span className="sidebar-rail-label">{label}</span>
                  </button>
                  {id === "library" && librarySaveButton(true)}
                  {id === "library" && openPdfButton(true)}
                </React.Fragment>
              ))}
            </nav>
          )}
          <aside
            id="workspace-sidebar"
            className={`folio-sidebar ${sidebar ? "" : `sidebar-flyout ${sidebarDetailVisible ? "is-visible" : ""}`}`}
            inert={!sidebarPanelVisible}
            aria-hidden={!sidebarPanelVisible ? true : undefined}
          >
            <div className="sidebar-header">
              <div className="sidebar-header-label">
                {sidebarDetailVisible && (
                  <IconButton
                    title="사이드바 메뉴로 돌아가기"
                    onClick={() => {
                      setSidebarDetail(false);
                      setSidebarPeek(true);
                    }}
                  >
                    <ChevronLeft size={17} />
                  </IconButton>
                )}
                <StarLightBrand />
              </div>
              {sidebar ? (
                <IconButton
                  title="사이드바 접기"
                  onClick={() => {
                    setSidebar(false);
                    setSidebarPeek(false);
                    setSidebarDetail(false);
                  }}
                >
                  <PanelLeftClose size={17} />
                </IconButton>
              ) : (
                <IconButton
                  title="사이드바 고정"
                  onClick={() => {
                    setSidebar(true);
                    setSidebarPeek(false);
                    setSidebarDetail(false);
                  }}
                >
                  <PanelLeftOpen size={17} />
                </IconButton>
              )}
            </div>
            {sidebar && !sidebarDetailVisible && (
              <nav className="sidebar-menu" aria-label="사이드바 메뉴">
                {sidebarSections.map(({ id, label, Icon }) => (
                  <React.Fragment key={id}>
                    <button
                      onClick={() => {
                        revealSidebar();
                        setSection(id);
                        setSidebarDetail(true);
                      }}
                    >
                      <Icon size={18} />
                      <span>{label}</span>
                      <ChevronRight size={15} />
                    </button>
                    {id === "library" && librarySaveButton()}
                    {id === "library" && openPdfButton()}
                  </React.Fragment>
                ))}
              </nav>
            )}
            <div
              className="sidebar-detail-content"
              hidden={!sidebarDetailVisible}
            >
              {section === "library" ? (
                <LibraryPanel
                  papers={libraryPapers}
                  folders={folders}
                  activePaper={paper?.id}
                  selected={selectedFolder}
                  onSelect={setSelectedFolder}
                  onOpen={(p) => void openPaper(p)}
                  onImport={(folder, files) => {
                    setDragging(false);
                    setSelectedFolder(folder);
                    void importPapers(files, folder, true);
                  }}
                  onRefresh={refreshLibrary}
                  onRemovePaper={removeLibraryPaper}
                  onError={report}
                  onDragTarget={() => setDragging(false)}
                  onInteractionChange={setSidebarInteraction}
                />
              ) : section === "pages" ? (
                <div className="page-preview-list">
                  {doc ? (
                    Array.from({ length: doc.numPages }, (_, i) => (
                      <PagePreview
                        key={`${paper?.id}-${i}`}
                        doc={doc}
                        number={i + 1}
                        active={page === i + 1}
                        onClick={() => goPage(i + 1)}
                      />
                    ))
                  ) : (
                    <p className="sidebar-empty">논문을 먼저 열어 주세요.</p>
                  )}
                </div>
              ) : (
                <div className="note-list">
                  <button
                    className="outline-button"
                    disabled={!paper}
                    onClick={() => setEditor({ kind: "note", text: "" })}
                  >
                    <Plus size={15} /> 새 메모
                  </button>
                  {notes.map((n) => (
                    <div className="note-card" key={n.id}>
                      <button
                        onClick={() => {
                          goPage(n.page);
                          setHover(n.sentenceId || "");
                        }}
                      >
                        <small>
                          p. {n.page} ·{" "}
                          {n.kind === "note" ? "메모" : "하이라이트"}
                        </small>
                        <p>{n.text}</p>
                      </button>
                      <IconButton
                        title="메모 삭제"
                        onClick={() =>
                          void api
                            .removeNote(n.id)
                            .then(() =>
                              setNotes((old) =>
                                old.filter((x) => x.id !== n.id),
                              ),
                            )
                            .catch(report)
                        }
                      >
                        <X size={13} />
                      </IconButton>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {sidebar && panelWidthHandle("sidebar")}
          </aside>
        </div>
        <main className="reader">
          <header className="topbar">
            <div
              className="top-tabs"
              ref={topTabs}
              aria-label="열린 논문"
              onDragOver={dragOverTabs}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node))
                  setTabDrag((drag) => drag && { id: drag.id });
              }}
              onDrop={dropTab}
            >
              {tabs.map((id) => {
                const p = papers.find((p) => p.id === id);
                if (!p) return null;
                return (
                  <div
                    className={`tab ${paper?.id === id ? "current" : ""} ${tabDrag?.id === id ? "tab-dragging" : ""} ${tabDrag?.beforeId === id ? "tab-drop-before" : ""}`}
                    data-paper-tab={id}
                    key={id}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(paperTabMime, id);
                      event.dataTransfer.effectAllowed = "move";
                      setTabDrag({ id });
                    }}
                    onDragEnd={() => setTabDrag(null)}
                  >
                    <button
                      title={p.title}
                      aria-current={paper?.id === id ? "page" : undefined}
                      onClick={() => void openPaper(p)}
                    >
                      <FileText size={14} />
                      <span>{p.title}</span>
                    </button>
                    <IconButton title="탭 닫기" onClick={() => closeTab(id)}>
                      <X size={13} />
                    </IconButton>
                  </div>
                );
              })}
              <button
                className={`new-tab ${tabDrag?.beforeId === null ? "tab-drop-before" : ""}`}
                title="라이브러리에서 논문 열기"
                aria-label="새 논문 열기"
                onClick={() => setTabPickerOpen(true)}
              >
                <Plus size={18} />
              </button>
            </div>
            <div className="top-actions">
              <IconButton
                title="테마 변경"
                onClick={() =>
                  updateSettings({
                    theme: settings.theme === "dark" ? "light" : "dark",
                  })
                }
              >
                {settings.theme === "dark" ? (
                  <Sun size={18} />
                ) : (
                  <Moon size={17} />
                )}
              </IconButton>
              <IconButton
                title="환경 설정"
                onClick={() => setSettingsOpen(true)}
              >
                <Settings2 size={19} />
              </IconButton>
            </div>
          </header>
          {!paper || !doc ? (
            <div className="empty-reader">
              <div className="empty-illustration">
                <div className="paper-mini paper-back" />
                <div className="paper-mini paper-front">
                  <span />
                  <span />
                  <span />
                  <div className="mini-chart">
                    <i />
                    <i />
                    <i />
                    <i />
                  </div>
                  <span />
                  <span />
                </div>
                <div className="empty-badge">
                  <BookOpen size={25} />
                </div>
              </div>
              <h1>{loading ? "논문을 불러오는 중" : "연구를 이어가세요."}</h1>
              <p>
                {loading
                  ? "PDF 페이지를 준비하고 있습니다."
                  : "PDF 논문을 열어 원문과 한국어 번역을 함께 읽고, 궁금한 부분은 AI와 이야기하세요."}
              </p>
              <button className="primary" onClick={() => void importPapers()}>
                <Upload size={18} /> PDF 열기
              </button>
              <small>PDF 또는 폴더를 이 창에 드래그 앤 드롭</small>
            </div>
          ) : (
            <>
              <div className="reader-toolbar">
                <div className="toolbar-center">
                  <div className="zoom-controls">
                    <IconButton
                      title="축소"
                      onClick={() => setZoom((z) => Math.max(0.6, z - 0.1))}
                    >
                      <Minus size={17} />
                    </IconButton>
                    <button className="zoom-label" onClick={() => setZoom(1)}>
                      {Math.round(zoom * 100)}%
                    </button>
                    <IconButton
                      title="확대"
                      onClick={() => setZoom((z) => Math.min(2.5, z + 0.1))}
                    >
                      <Plus size={17} />
                    </IconButton>
                  </div>
                  <div className="toolbar-divider" />
                  <button
                    title="그림 영역 선택"
                    className={`toolbar-text ${areaMode ? "pressed" : ""}`}
                    aria-pressed={areaMode}
                    onClick={() => setAreaMode((v) => !v)}
                  >
                    <ScanLine size={18} />
                    <span>영역 질문</span>
                  </button>
                  <div className="toolbar-divider" />
                  <div className="page-controls">
                    <IconButton
                      title="이전 페이지"
                      disabled={page <= 1}
                      onClick={() => goPage(page - 1)}
                    >
                      <ChevronLeft size={19} />
                    </IconButton>
                    <input
                      aria-label="페이지 번호"
                      type="number"
                      min={1}
                      max={doc.numPages}
                      value={page}
                      onChange={(e) => goPage(Number(e.target.value) || 1)}
                    />
                    <span>/ {doc.numPages}</span>
                    <IconButton
                      title="다음 페이지"
                      disabled={page >= doc.numPages}
                      onClick={() => goPage(page + 1)}
                    >
                      <ChevronRight size={19} />
                    </IconButton>
                  </div>
                </div>
                <div className="toolbar-right">
                  <button
                    className={`toolbar-text ${settings.autoTranslate || translateAll ? "pressed" : ""}`}
                    title={translateAll ? "모든 페이지 번역 중지" : "자동 번역"}
                    onClick={() => {
                      if (translateAll) {
                        setTranslateAll(false);
                        setForceAll(false);
                        setRequestedPage(null);
                      } else
                        updateSettings({
                          autoTranslate: !settings.autoTranslate,
                        });
                    }}
                  >
                    <Languages size={18} />
                    <span>{translateAll ? "번역 중지" : "자동 번역"}</span>
                  </button>
                  <IconButton title="모든 페이지 다시 번역"
                    disabled={translateAll || Object.keys(translationProgress).length > 0}
                    onClick={() => startAllPages(page, true)}>
                    <RotateCw size={18} />
                  </IconButton>
                  <IconButton
                    title="문장 동기화"
                    active={settings.sync}
                    onClick={() => updateSettings({ sync: !settings.sync })}
                  >
                    <Link2 size={19} />
                  </IconButton>
                  <button
                    className={`chat-toggle ${chatOpen ? "pressed" : ""}`}
                    aria-pressed={chatOpen}
                    onClick={() => setChatOpen((v) => !v)}
                  >
                    <MessageSquare size={17} /> AI 질문
                  </button>
                </div>
              </div>
              <div className="reading-area">
                <div className="split">
                  <PdfView
                    key={paper.id}
                    doc={doc}
                    scale={zoom}
                    pages={pages}
                    scrollRef={originalPanel}
                    hover={settings.sync ? hover : ""}
                    notes={notes}
                    areaMode={areaMode}
                    onHover={(id) => {
                      if (settings.sync) setHover(id);
                    }}
                    onSelect={(text, sentence, number) => {
                      setSelected({ text, sentence, page: number });
                      if (settings.sync && sentence) {
                        setHover(sentence.id);
                        const target = document.getElementById(
                          `s-${sentence.id}`,
                        );
                        scrollWithin(
                          target?.closest<HTMLElement>(".translation-scroll") ??
                            null,
                          target,
                        );
                      }
                    }}
                    onImage={selectImage}
                    onError={setError}
                    onScroll={onReaderScroll}
                    leftPercent={leftPercent}
                    onResizeStart={startResize}
                    onResize={resize}
                    originalActions={(number) => (
                      <TranslationActions
                        compact
                        onTranslate={() => {
                          goPage(number);
                          translateNow(number);
                        }}
                        onTranslateAll={() => {
                          goPage(number);
                          startAllPages(number);
                        }}
                        disabled={Boolean(
                          pages[number] && !pages[number].sentences.length && !pages[number].visualRegions?.length,
                        )}
                      />
                    )}
                    translation={
                      showTranslationPanel
                        ? (number) => (
                            <TranslationPage
                              number={number}
                              data={pages[number]}
                              translations={translationProgress[number]?.items ?? translations[number]}
                              completed={translationProgress[number]?.completed ?? 0}
                              progressTotal={translationProgress[number]?.total}
                              phase={translationProgress[number]?.phase ?? "translation"}
                              visualPending={translationProgress[number]?.visualPending??0}
                              startedAt={translationProgress[number]?.startedAt}
                              bodyMs={translationProgress[number]?.bodyMs}
                              bodyCached={translationProgress[number]?.bodyCached}
                              translating={Boolean(translationProgress[number])}
                              error={translationErrors[number]}
                              hover={settings.sync ? hover : ""}
                              onHover={(id) => {
                                if (settings.sync) setHover(id);
                              }}
                              onTranslate={translateNow}
                              onTranslateAll={startAllPages}
                              onSentence={(sentence, number) => {
                                setSelected({
                                  text: sentence.originalText,
                                  sentence,
                                  page: number,
                                });
                                if (settings.sync) {
                                  setHover(sentence.id);
                                  requestAnimationFrame(() => {
                                    const target =
                                      originalPanel.current?.querySelector(
                                        `.reader-page-card[data-page="${number}"] .pdf-highlight.active`,
                                      );
                                    if (target)
                                      scrollWithin(
                                        originalPanel.current,
                                        target,
                                      );
                                  });
                                }
                              }}
                            />
                          )
                        : undefined
                    }
                  />
                </div>
                {chatOpen && (
                  <aside
                    className={`chat-panel ${resizingPanel === "chat" ? "panel-resizing" : ""}`}
                    style={{ width: chatWidth }}
                  >
                    {panelWidthHandle("chat")}
                    <div className="panel-header">
                      <span className="chat-panel-heading">
                        <IconButton
                          title={
                            chatHistoryOpen
                              ? "현재 대화로 돌아가기"
                              : "대화 목록"
                          }
                          onClick={() =>
                            chatHistoryOpen
                              ? setChatHistoryOpen(false)
                              : showChatHistory()
                          }
                        >
                          {chatHistoryOpen ? (
                            <ChevronRight size={17} />
                          ) : (
                            <ChevronLeft size={17} />
                          )}
                        </IconButton>
                        <MessageSquare size={17} />{" "}
                        {chatHistoryOpen ? "대화 목록" : "AI 연구 도우미"}
                      </span>
                      <IconButton
                        title="AI 패널 닫기"
                        onClick={() => setChatOpen(false)}
                      >
                        <X size={18} />
                      </IconButton>
                    </div>
                    {chatHistoryOpen ? (
                      <div className="chat-history">
                        <button
                          className="outline-button chat-new-session"
                          disabled={chatSessionLoading}
                          onClick={() => void changeChatSession()}
                        >
                          <Plus size={16} /> 새 대화
                        </button>
                        <div className="chat-session-list">
                          {chatSessions.map((session) => (
                            <button
                              key={session.id}
                              className={`chat-session-row ${session.id === chatSessionId ? "selected" : ""}`}
                              aria-current={
                                session.id === chatSessionId
                                  ? "true"
                                  : undefined
                              }
                              disabled={chatSessionLoading}
                              onClick={() => void changeChatSession(session)}
                              title={session.title}
                            >
                              <MessageSquare size={16} />
                              <span>{session.title}</span>
                              <ChevronRight size={15} />
                            </button>
                          ))}
                          {!chatSessions.length && (
                            <p className="sidebar-empty">
                              저장된 대화가 없습니다.
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="chat-messages">
                          {messages.length ? (
                            messages.map((m, i) => (
                              <div key={i} className={`message ${m.role}`}>
                                <div className="message-role">
                                  {m.role === "user" ? "나" : "StarLight AI"}
                                  {m.page && (
                                    <button onClick={() => goPage(m.page!)}>
                                      p. {m.page}
                                    </button>
                                  )}
                                </div>
                                {m.image && (
                                  <img src={m.image} alt="선택한 PDF 영역" />
                                )}
                                <Markdown text={m.content || "…"} />
                                {m.role === "assistant" &&
                                  [
                                    ...new Set(
                                      [
                                        ...m.content.matchAll(
                                          /\[?p\.\s*(\d+)\]?/gi,
                                        ),
                                      ].map((match) => Number(match[1])),
                                    ),
                                  ].map((n) => (
                                    <button
                                      className="source-link"
                                      key={n}
                                      onClick={() => goPage(n)}
                                    >
                                      p. {n} 보기
                                    </button>
                                  ))}
                              </div>
                            ))
                          ) : (
                            <div className="chat-empty">
                              <Wand2 size={25} />
                              <h3>논문에 대해 질문하세요</h3>
                              <p>
                                문장이나 그림을 선택하면 문맥에 맞는 설명을
                                요청할 수 있습니다.
                              </p>
                              <button
                                onClick={() =>
                                  setQuestion(
                                    "이 페이지의 핵심 내용을 요약해 주세요.",
                                  )
                                }
                              >
                                이 페이지 요약
                              </button>
                              <button
                                onClick={() => {
                                  setQuestion(
                                    "논문의 핵심 기여와 연구 방법을 분석해 주세요.",
                                  );
                                  setAttachPdf(true);
                                }}
                              >
                                논문 전체 분석
                              </button>
                            </div>
                          )}
                          <div ref={chatEnd} />
                        </div>
                        <div className="chat-compose">
                          {image && (
                            <div className="attachment">
                              <img src={image} alt="질문할 영역" />
                              <button
                                onClick={() => {
                                  setImage(undefined);
                                  setQuestionPage(null);
                                }}
                              >
                                <X size={14} />
                              </button>
                            </div>
                          )}
                          <textarea
                            aria-label="AI 질문"
                            placeholder="논문에 대해 질문하세요…"
                            rows={3}
                            disabled={chatSessionLoading}
                            value={question}
                            onChange={(e) => setQuestion(e.target.value)}
                            onKeyDown={(e) => {
                              if (
                                e.key === "Enter" &&
                                !e.shiftKey &&
                                !e.nativeEvent.isComposing
                              ) {
                                e.preventDefault();
                                void sendQuestion();
                              }
                            }}
                          />
                          <div className="compose-actions">
                            <button
                              className={`toolbar-text ${attachPdf ? "pressed" : ""}`}
                              title="논문 PDF 첨부"
                              onClick={() => setAttachPdf((v) => !v)}
                            >
                              <Paperclip size={16} />
                              {attachPdf ? "전체 PDF" : "PDF 첨부"}
                            </button>
                            {chatBusy ? (
                              <button
                                className="stop"
                                onClick={() =>
                                  chatRequest.current &&
                                  void api.cancel(chatRequest.current)
                                }
                              >
                                중지
                              </button>
                            ) : (
                              <button
                                className="send"
                                aria-label="질문 전송"
                                disabled={
                                  !question.trim() || chatSessionLoading
                                }
                                onClick={() => void sendQuestion()}
                              >
                                <ArrowUp size={19} />
                              </button>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </aside>
                )}
              </div>
            </>
          )}
        </main>
      </div>
      {selected && (
        <div className="selection-toolbar">
          <span>선택한 문장</span>
          <button onClick={() => askSelection("한국어로 번역해 주세요.")}>
            <Languages size={15} /> 번역
          </button>
          <button onClick={() => askSelection("쉽게 설명해 주세요.")}>
            <Wand2 size={15} /> 설명
          </button>
          <button onClick={() => askSelection("이 부분에 대해 질문:")}>
            <MessageSquare size={15} /> 질문
          </button>
          <button
            onClick={() =>
              void saveNote("highlight", selected.sentence, selected.text)
            }
          >
            <Highlighter size={15} /> 표시
          </button>
          <button
            onClick={() => {
              void navigator.clipboard.writeText(selected.text);
              setSelected(null);
            }}
          >
            <Copy size={15} /> 복사
          </button>
          <IconButton title="선택 닫기" onClick={() => setSelected(null)}>
            <X size={16} />
          </IconButton>
        </div>
      )}
      {tabPickerOpen && (
        <LibraryOpenDialog
          papers={libraryPapers}
          folders={folders}
          openTabs={tabs}
          onClose={() => setTabPickerOpen(false)}
          onOpen={(item) => {
            setTabPickerOpen(false);
            void openPaper(item);
          }}
        />
      )}
      {saveDestination && (
        <div
          className="modal-backdrop"
          onClick={() => !savingPaper && setSaveDestination(null)}
        >
          <section
            className="settings-modal save-destination-modal"
            role="dialog"
            aria-modal="true"
            aria-label="라이브러리에 저장"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !savingPaper)
                setSaveDestination(null);
            }}
          >
            <header>
              <div>
                <h2>라이브러리에 저장</h2>
              </div>
              <IconButton
                title="닫기"
                onClick={() => setSaveDestination(null)}
                disabled={savingPaper}
              >
                <X size={19} />
              </IconButton>
            </header>
            <div className="settings-content">
              <label>
                저장할 이름
                <input
                  autoFocus
                  value={saveDestination.title}
                  onChange={(event) =>
                    setSaveDestination({
                      ...saveDestination,
                      title: event.target.value,
                    })
                  }
                  disabled={savingPaper}
                  required
                />
              </label>
              <div className="save-folder-heading">
                <span>폴더 선택</span>
                <button
                  type="button"
                  onClick={() => setNewSaveFolder("")}
                  disabled={savingPaper || newSaveFolder !== null}
                >
                  <FolderPlus size={15} /> 새 폴더
                </button>
              </div>
              <LibraryFolderList
                folders={folders}
                selected={saveDestination.folder}
                disabled={savingPaper}
                onSelect={(folder) =>
                  setSaveDestination({ ...saveDestination, folder })
                }
              />
              {newSaveFolder !== null && (
                <form
                  className="save-folder-create"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void createSaveFolder();
                  }}
                >
                  <input
                    autoFocus
                    aria-label="새 폴더 이름"
                    placeholder="폴더 이름"
                    value={newSaveFolder}
                    onChange={(event) => setNewSaveFolder(event.target.value)}
                    disabled={savingPaper}
                  />
                  <button
                    type="submit"
                    className="primary"
                    disabled={savingPaper || !newSaveFolder.trim()}
                  >
                    만들기
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewSaveFolder(null)}
                    disabled={savingPaper}
                  >
                    취소
                  </button>
                </form>
              )}
            </div>
            <footer>
              <button
                className="outline-button library-cancel"
                onClick={() => setSaveDestination(null)}
                disabled={savingPaper}
              >
                취소
              </button>
              <button
                className="primary"
                disabled={
                  savingPaper ||
                  newSaveFolder !== null ||
                  !saveDestination.title.trim()
                }
                onClick={() =>
                  void applyLibrarySave(
                    saveDestination.id,
                    true,
                    saveDestination.folder,
                    saveDestination.title,
                  )
                }
              >
                저장 후 닫기
              </button>
            </footer>
          </section>
        </div>
      )}
      {editor && (
        <div className="modal-backdrop" onClick={() => setEditor(null)}>
          <section
            className="settings-modal compact-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <h2>새 메모</h2>
              <IconButton title="닫기" onClick={() => setEditor(null)}>
                <X size={19} />
              </IconButton>
            </header>
            <div className="settings-content">
              <label>
                메모 내용
                <textarea
                  autoFocus
                  rows={4}
                  value={editor.text}
                  onChange={(e) =>
                    setEditor({ ...editor, text: e.target.value })
                  }
                />
              </label>
            </div>
            <footer>
              <button
                className="primary"
                onClick={() => {
                  if (editor.text.trim())
                    void saveNote("note", undefined, editor.text.trim());
                  setEditor(null);
                }}
              >
                저장
              </button>
            </footer>
          </section>
        </div>
      )}
      <AppUpdates banner />
      {settingsOpen && (
        <SettingsDialog
          paperId={paper?.id}
          onClose={() => setSettingsOpen(false)}
          onError={report}
        />
      )}{" "}
      {error && (
        <div className="toast">
          <CircleAlert size={19} />
          <span>{error}</span>
          <IconButton title="알림 닫기" onClick={() => setError("")}>
            <X size={17} />
          </IconButton>
        </div>
      )}
      {dragging && (
        <div className="drop-overlay">
          <Upload size={42} />
          <h2>PDF 또는 폴더를 여기에 놓으세요</h2>
        </div>
      )}
    </div>
  );
}
