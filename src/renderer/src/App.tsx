import React, { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import {
  BookOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  FileText,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Minus,
  Settings2,
  MessageSquare,
  Languages,
  Link2,
  Maximize2,
  ScanLine,
  Highlighter,
  NotebookPen,
  Folder,
  X,
  ArrowUp,
  Sun,
  Moon,
  Copy,
  Wand2,
  ListTree,
  Library,
  Loader2,
  CircleAlert,
  Upload,
  Check,
  Menu,
  RotateCcw,
  Paperclip,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import "pdfjs-dist/web/pdf_viewer.css";
import "./styles.css";
import { PdfView } from "./PdfView";
import { openPdf, extractPage, type PDFDocumentProxy } from "./pdf";
import {
  defaultSettings,
  type AuthStatus,
  type Message,
  type Note,
  type PageData,
  type Paper,
  type Provider,
  type Sentence,
  type Settings,
  type Translation,
} from "../../shared/types";
const api = window.folio;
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
function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkMath, remarkGfm]}
      rehypePlugins={[rehypeKatex]}
    >
      {text}
    </ReactMarkdown>
  );
}
function SettingsDialog({
  onClose,
  onError,
}: {
  onClose: () => void;
  onError: (s: string) => void;
}) {
  const { settings, setSettings } = usePreferences();
  const [auth, setAuth] = useState<AuthStatus>({ apiKey: false, accounts: [] }),
    [key, setKey] = useState(""),
    [models, setModels] = useState<{ id: string; label: string }[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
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
      update({ provider: "chatgpt", model: "" });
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
      update({ provider: "openai", model: "" });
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
            <p>Folio의 읽기 환경과 AI 연결을 관리합니다.</p>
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
                update({ provider: e.target.value as Provider, model: "" })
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
                          update({ provider: "chatgpt", model: "" });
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
            AI 모델
            <select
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
          {message && <p className="notice">{message}</p>}
          <p className="hint">
            실제 AI 서비스를 선택하면 번역 대상 문장과 질문에 포함된 내용이
            선택한 서비스로 전송됩니다.
          </p>
          <h3>읽기 및 번역</h3>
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
    [paper, setPaper] = useState<Paper | null>(null),
    [doc, setDoc] = useState<PDFDocumentProxy | null>(null),
    [pages, setPages] = useState<Record<number, PageData>>({}),
    [page, setPage] = useState(1),
    [zoom, setZoom] = useState(1),
    [translations, setTranslations] = useState<Record<number, Translation[]>>(
      {},
    ),
    [translating, setTranslating] = useState<number | null>(null),
    [translationError, setTranslationError] = useState(""),
    [retry, setRetry] = useState(0),
    [hover, setHover] = useState(""),
    [notes, setNotes] = useState<Note[]>([]),
    [messages, setMessages] = useState<Message[]>([]),
    [question, setQuestion] = useState(""),
    [chatOpen, setChatOpen] = useState(false),
    [chatBusy, setChatBusy] = useState(false),
    [areaMode, setAreaMode] = useState(false),
    [selected, setSelected] = useState<{
      text: string;
      sentence?: Sentence;
    } | null>(null),
    [image, setImage] = useState<string | undefined>(),
    [attachPdf, setAttachPdf] = useState(false),
    [sidebar, setSidebar] = useState(true),
    [section, setSection] = useState<"library" | "outline" | "notes" | "pages">(
      "library",
    ),
    [query, setQuery] = useState(""),
    [settingsOpen, setSettingsOpen] = useState(false),
    [leftPercent, setLeftPercent] = useState(54),
    [outline, setOutline] = useState<{ title: string; page: number }[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [dragging, setDragging] = useState(false),
    [editor, setEditor] = useState<{
      kind: "folder" | "note";
      paper?: Paper;
      text: string;
    } | null>(null);
  const syncing = useRef<"original" | "translation" | null>(null),
    syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    translationRef = useRef<Record<number, Translation[]>>({}),
    translationKeyRef = useRef(""),
    loadVersion = useRef(0),
    activeRequest = useRef<string | null>(null),
    chatRequest = useRef<string | null>(null),
    translationPanel = useRef<HTMLDivElement>(null),
    chatEnd = useRef<HTMLDivElement>(null),
    split = useRef<HTMLDivElement>(null),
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
  function updateSettings(patch: Partial<Settings>) {
    const next = { ...settingsRef.current, ...patch };
    setSettings(next);
    void api.saveSettings(next).catch(report);
  }
  async function refreshLibrary() {
    setPapers(await api.listPapers());
  }
  useEffect(() => {
    void api.getSettings().then(setSettings).catch(report);
    void api
      .listPapers()
      .then((rows) => {
        setPapers(rows);
        if (rows[0]) void openPaper(rows[0]);
      })
      .catch(report);
    const dispose = api.onStream((event) => {
      if (event.requestId !== chatRequest.current) return;
      if (event.delta) {
        setMessages((old) => {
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
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages.length, messages.at(-1)?.content]);
  useEffect(() => {
    translationRef.current = {};
    setTranslations({});
    setTranslationError("");
  }, [settings.provider, settings.model, settings.glossary]);
  async function openPaper(p: Paper) {
    if (paperRef.current?.id === p.id && doc) return;
    const v = ++loadVersion.current;
    setLoading(true);
    setPaper(p);
    setTabs((old) => (old.includes(p.id) ? old : [...old, p.id]));
    setPage(p.lastPage || 1);
    setDoc(null);
    setPages({});
    translationRef.current = {};
    setTranslations({});
    setNotes([]);
    setMessages([]);
    setOutline([]);
    setSelected(null);
    setImage(undefined);
    setHover("");
    setTranslationError("");
    if (chatRequest.current) void api.cancel(chatRequest.current);
    chatRequest.current = null;
    setChatBusy(false);
    try {
      const [bytes, saved, savedNotes, savedMessages] = await Promise.all([
        api.readPdf(p.id),
        api.loadPages(p.id),
        api.listNotes(p.id),
        api.loadMessages(p.id),
      ]);
      const pdf = await openPdf(bytes);
      if (v !== loadVersion.current) {
        void pdf.loadingTask.destroy();
        return;
      }
      setDoc(pdf);
      const initial = Math.max(1, Math.min(p.lastPage || 1, pdf.numPages));
      setPage(initial);
      setNotes(savedNotes);
      setMessages(savedMessages);
      const cache = Object.fromEntries(saved.map((item) => [item.page, item]));
      setPages(cache);
      pagesRef.current = cache;
      void api
        .updatePaper(p.id, { pages: pdf.numPages, lastPage: initial })
        .then(refreshLibrary)
        .catch(report);
      void (async () => {
        try {
          const entries = await pdf.getOutline();
          const resolved: { title: string; page: number }[] = [];
          async function walk(items: NonNullable<typeof entries>) {
            for (const item of items) {
              if (item.dest) {
                const dest =
                  typeof item.dest === "string"
                    ? await pdf.getDestination(item.dest)
                    : item.dest;
                const ref = dest?.[0];
                if (ref != null) {
                  try {
                    const n =
                      typeof ref === "number"
                        ? ref + 1
                        : (await pdf.getPageIndex(ref)) + 1;
                    resolved.push({ title: item.title, page: n });
                  } catch {
                    /* Destination may refer to an external document. */
                  }
                }
              }
              if (item.items.length) await walk(item.items);
            }
          }
          if (entries) await walk(entries);
          if (v === loadVersion.current) setOutline(resolved);
        } catch {
          /* PDF may not have an outline. */
        }
      })();
      void (async () => {
        const data = { ...cache };
        const numbers = [
          initial,
          ...Array.from({ length: pdf.numPages }, (_, i) => i + 1).filter(
            (n) => n !== initial,
          ),
        ];
        for (const n of numbers) {
          if (v !== loadVersion.current) return;
          if (data[n]) continue;
          data[n] = await extractPage(pdf, p.id, n);
          if (v !== loadVersion.current) return;
          setPages((old) => ({ ...old, [n]: data[n] }));
          if (n === initial || Object.keys(data).length % 8 === 0)
            await api.savePages(p.id, Object.values(data));
        }
        await api.savePages(p.id, Object.values(data));
      })().catch(report);
    } catch (e) {
      if (v === loadVersion.current) report(e);
    } finally {
      if (v === loadVersion.current) setLoading(false);
    }
  }
  async function importPapers(dropped?: File[]) {
    try {
      const imported = dropped
        ? await api.importPaths(dropped.map((file) => api.filePath(file)))
        : await api.pickPdf();
      if (imported.length) {
        await refreshLibrary();
        setTabs((old) => [...new Set([...old, ...imported.map((p) => p.id)])]);
        await openPaper(imported[0]);
      }
    } catch (e) {
      report(e);
    }
  }
  function goPage(n: number) {
    const next = Math.max(1, Math.min(doc?.numPages || 1, n));
    setPage(next);
    setHover("");
    setSelected(null);
    setTranslationError("");
    translationPanel.current?.scrollTo(0, 0);
    if (paper) void api.updatePaper(paper.id, { lastPage: next }).catch(report);
  }
  const pageData = pages[page];
  // Wait for extraction when necessary. Only navigation or a changed request cancels the queue.
  const settingsKey = JSON.stringify([
    settings.provider,
    settings.model,
    settings.glossary,
    settings.mode,
  ]);
  useEffect(() => {
    if (!paper || !settings.autoTranslate || chatBusy || !pageData) return;
    let stopped = false;
    const targets =
      settings.mode === "current"
        ? [page]
        : settings.mode === "smart"
          ? [page, page + 1, page + 2]
          : [
              page,
              ...Array.from(
                { length: doc?.numPages || 0 },
                (_, i) => i + 1,
              ).filter((n) => n !== page),
            ];
    const key = `${paper.id}:${settingsKey}`;
    if (translationKeyRef.current !== key) {
      translationKeyRef.current = key;
      translationRef.current = {};
      setTranslations({});
    }
    void (async () => {
      for (const number of targets) {
        if (stopped) break;
        if (number > (doc?.numPages || 0)) continue;
        let entry = pagesRef.current[number];
        while (!entry && !stopped) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          entry = pagesRef.current[number];
        }
        if (stopped || !entry) return;
        if (translationRef.current[number] || !entry.sentences.length) continue;
        const requestId = uid();
        activeRequest.current = requestId;
        setTranslating(number);
        try {
          const result = await api.translate({
            requestId,
            paper,
            page: entry,
            previous: pagesRef.current[number - 1]?.text.slice(-1800) || "",
            next: pagesRef.current[number + 1]?.text.slice(0, 1800) || "",
            abstract: pagesRef.current[1]?.text.slice(0, 3000) || "",
            settings,
          });
          if (!stopped) {
            const next = { ...translationRef.current, [number]: result };
            translationRef.current = next;
            setTranslations(next);
          }
        } catch (e) {
          if (!stopped) {
            if (number === page) setTranslationError(errorText(e));
            break;
          }
        } finally {
          if (activeRequest.current === requestId) {
            activeRequest.current = null;
            setTranslating(null);
          }
        }
      }
    })();
    return () => {
      stopped = true;
      if (activeRequest.current) {
        void api.cancel(activeRequest.current);
        activeRequest.current = null;
        setTranslating(null);
      }
    };
  }, [
    paper?.id,
    page,
    settingsKey,
    settings.autoTranslate,
    chatBusy,
    Boolean(pageData),
    retry,
    doc?.numPages,
  ]);
  async function translateNow() {
    if (!paper || !pageData) return;
    setTranslationError("");
    if (settings.autoTranslate) {
      setRetry((n) => n + 1);
      return;
    }
    const requestId = uid();
    setTranslating(page);
    try {
      const result = await api.translate({
        requestId,
        paper,
        page: pageData,
        previous: pages[page - 1]?.text.slice(-1800) || "",
        next: pages[page + 1]?.text.slice(0, 1800) || "",
        abstract: pages[1]?.text.slice(0, 3000) || "",
        settings,
      });
      const next = { ...translationRef.current, [page]: result };
      translationRef.current = next;
      setTranslations(next);
    } catch (e) {
      setTranslationError(errorText(e));
    } finally {
      setTranslating(null);
    }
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
      page,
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
    if (!paper || chatBusy || !text.trim()) return;
    const id = uid(),
      documentId = paper.id;
    chatRequest.current = id;
    setChatOpen(true);
    setChatBusy(true);
    setQuestion("");
    setSelected(null);
    const selectedImage = image;
    setImage(undefined);
    const next: Message[] = [
      ...messages,
      { role: "user", content: text.trim(), page, image: selectedImage },
    ];
    const pending: Message[] = [...next, { role: "assistant", content: "" }];
    setMessages(pending);
    messagesRef.current = pending;
    try {
      if (activeRequest.current) await api.cancel(activeRequest.current);
      const context = (
        attachPdf
          ? Object.values(pages).sort((a, b) => a.page - b.page)
          : [pages[page - 1], pages[page], pages[page + 1]]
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
        page,
        image: selectedImage,
        file: attachPdf,
        settings,
      });
      if (chatRequest.current === id) {
        await api.saveMessages(documentId, messagesRef.current);
        setAttachPdf(false);
      }
    } catch (e) {
      if (chatRequest.current === id) {
        const updated = messagesRef.current.map((m, i) =>
          i === messagesRef.current.length - 1 && m.role === "assistant"
            ? { ...m, content: m.content || errorText(e) }
            : m,
        );
        setMessages(updated);
        void api.saveMessages(documentId, updated);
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
    setQuestion(`${prefix}\n\n${selected.text}`);
    setSelected(null);
  }
  function selectImage(data: string) {
    setImage(data);
    setAreaMode(false);
    setChatOpen(true);
    setQuestion("이 그림, 표 또는 수식을 논문 문맥에서 설명해 주세요.");
  }
  function closeTab(id: string) {
    const rest = tabs.filter((t) => t !== id);
    setTabs(rest);
    if (id === paper?.id) {
      const next = papers.find((p) => p.id === rest.at(-1));
      if (next) void openPaper(next);
      else {
        loadVersion.current++;
        setPaper(null);
        setDoc(null);
        setSelected(null);
        setChatOpen(false);
      }
    }
  }
  function syncScroll(source: "original" | "translation") {
    if (
      !settingsRef.current.sync ||
      (syncing.current && syncing.current !== source)
    )
      return;
    const original = document.querySelector<HTMLDivElement>(".pdf-scroll"),
      translated = translationPanel.current;
    if (!original || !translated) return;
    const from = source === "original" ? original : translated,
      to = source === "original" ? translated : original;
    const max = from.scrollHeight - from.clientHeight,
      targetMax = to.scrollHeight - to.clientHeight;
    if (max <= 0 || targetMax <= 0) return;
    syncing.current = source;
    to.scrollTop = (from.scrollTop / max) * targetMax;
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => {
      syncing.current = null;
    }, 100);
  }
  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function resize(e: React.PointerEvent<HTMLDivElement>) {
    if (e.buttons !== 1 || !split.current) return;
    const rect = split.current.getBoundingClientRect();
    setLeftPercent(
      Math.max(26, Math.min(74, ((e.clientX - rect.left) / rect.width) * 100)),
    );
  }
  const currentTranslation = translations[page] || [];
  const translationMap = new Map(currentTranslation.map((t) => [t.id, t.text]));
  const filter = papers.filter((p) =>
    p.title.toLowerCase().includes(query.toLowerCase()),
  );
  const folders = [...new Set(filter.map((p) => p.folder).filter(Boolean))];
  function paperRow(p: Paper) {
    return (
      <div
        key={p.id}
        className={`paper-list-row ${paper?.id === p.id ? "selected" : ""}`}
      >
        <button onClick={() => void openPaper(p)} title={p.title}>
          <FileText size={16} />
          <span>{p.title}</span>
        </button>
        <button
          className="folder-action"
          title="폴더 이동"
          onClick={() =>
            setEditor({ kind: "folder", paper: p, text: p.folder })
          }
        >
          <Folder size={13} />
        </button>
      </div>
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
        void importPapers(
          Array.from(e.dataTransfer.files).filter((f) =>
            f.name.toLowerCase().endsWith(".pdf"),
          ),
        );
      }}
    >
      <header className="topbar">
        <div className="brand">
          <BookOpen size={22} />
          <strong>
            folio<span>.</span>
          </strong>
        </div>
        <div className="top-tabs">
          {tabs.map((id) => {
            const p = papers.find((p) => p.id === id);
            if (!p) return null;
            return (
              <div
                className={`tab ${paper?.id === id ? "current" : ""}`}
                key={id}
              >
                <button title={p.title} onClick={() => void openPaper(p)}>
                  <FileText size={14} />
                  <span>{p.title}</span>
                </button>
                <IconButton title="탭 닫기" onClick={() => closeTab(id)}>
                  <X size={13} />
                </IconButton>
              </div>
            );
          })}
          <IconButton title="PDF 열기" onClick={() => void importPapers()}>
            <Plus size={18} />
          </IconButton>
        </div>
        <div className="top-actions">
          <button
            className="provider-pill"
            onClick={() => setSettingsOpen(true)}
          >
            <span
              className={`status-dot ${settings.provider === "mock" ? "mock" : ""}`}
            />
            {settings.provider === "mock"
              ? "개발용 데모"
              : settings.provider === "chatgpt"
                ? "ChatGPT"
                : "OpenAI"}
          </button>
          <IconButton
            title="테마 변경"
            onClick={() =>
              updateSettings({
                theme: settings.theme === "dark" ? "light" : "dark",
              })
            }
          >
            {settings.theme === "dark" ? <Sun size={18} /> : <Moon size={17} />}
          </IconButton>
          <IconButton title="환경 설정" onClick={() => setSettingsOpen(true)}>
            <Settings2 size={19} />
          </IconButton>
        </div>
      </header>
      <div className="workspace">
        {sidebar && (
          <aside className="sidebar">
            <div className="sidebar-header">
              <span>워크스페이스</span>
              <IconButton
                title="사이드바 접기"
                onClick={() => setSidebar(false)}
              >
                <PanelLeftClose size={17} />
              </IconButton>
            </div>
            <div className="sidebar-nav">
              <button
                className={section === "library" ? "active" : ""}
                onClick={() => setSection("library")}
              >
                <Library size={17} />
                보관함
              </button>
              <button
                className={section === "outline" ? "active" : ""}
                onClick={() => setSection("outline")}
              >
                <ListTree size={17} />
                목차
              </button>
              <button
                className={section === "pages" ? "active" : ""}
                onClick={() => setSection("pages")}
              >
                <FileText size={17} />
                페이지
              </button>
              <button
                className={section === "notes" ? "active" : ""}
                onClick={() => setSection("notes")}
              >
                <NotebookPen size={17} />
                메모
              </button>
            </div>
            {section === "library" ? (
              <>
                <div className="search-box">
                  <Search size={15} />
                  <input
                    placeholder="논문 검색"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <div className="section-heading">
                  <span>
                    내 논문 <small>{papers.length}</small>
                  </span>
                  <IconButton
                    title="논문 추가"
                    onClick={() => void importPapers()}
                  >
                    <Plus size={16} />
                  </IconButton>
                </div>
                <div className="library-items">
                  {filter.filter((p) => !p.folder).map(paperRow)}
                  {folders.map((folder) => (
                    <div className="folder-group" key={folder}>
                      <div className="folder-title">
                        <ChevronDown size={14} />
                        <Folder size={15} />
                        {folder}
                      </div>
                      {filter.filter((p) => p.folder === folder).map(paperRow)}
                    </div>
                  ))}
                  {!filter.length && (
                    <div className="sidebar-empty">
                      {papers.length
                        ? "검색 결과가 없습니다."
                        : "PDF를 추가하면 여기에 표시됩니다."}
                    </div>
                  )}
                </div>
              </>
            ) : section === "outline" ? (
              <div className="outline-list">
                {outline.length ? (
                  outline.map((item, i) => (
                    <button key={i} onClick={() => goPage(item.page)}>
                      <span>{item.title}</span>
                      <small>{item.page}</small>
                    </button>
                  ))
                ) : (
                  <p className="sidebar-empty">
                    {paper
                      ? "이 PDF에 내장 목차가 없습니다."
                      : "논문을 먼저 열어 주세요."}
                  </p>
                )}
              </div>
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
                            setNotes((old) => old.filter((x) => x.id !== n.id)),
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
            <div className="sidebar-footer">
              <span className="local-dot" /> 로컬 라이브러리
            </div>
          </aside>
        )}
        <main className="reader">
          {!paper || !doc ? (
            <div className="empty-reader">
              {!sidebar && (
                <div className="floating-sidebar">
                  <IconButton
                    title="사이드바 열기"
                    onClick={() => setSidebar(true)}
                  >
                    <PanelLeftOpen size={20} />
                  </IconButton>
                </div>
              )}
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
              <small>또는 PDF를 이 창으로 드래그 앤 드롭</small>
            </div>
          ) : (
            <>
              <div className="reader-toolbar">
                {!sidebar && (
                  <IconButton
                    title="사이드바 열기"
                    onClick={() => setSidebar(true)}
                  >
                    <PanelLeftOpen size={18} />
                  </IconButton>
                )}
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
                <div className="toolbar-divider" />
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
                  onClick={() => setAreaMode((v) => !v)}
                >
                  <ScanLine size={18} />
                  <span>영역 질문</span>
                </button>
                <div className="toolbar-spacer" />
                <button
                  className={`toolbar-text ${settings.autoTranslate ? "pressed" : ""}`}
                  title="자동 번역"
                  onClick={() =>
                    updateSettings({ autoTranslate: !settings.autoTranslate })
                  }
                >
                  <Languages size={18} />
                  <span>자동 번역</span>
                </button>
                <IconButton
                  title="문장 동기화"
                  active={settings.sync}
                  onClick={() => updateSettings({ sync: !settings.sync })}
                >
                  <Link2 size={19} />
                </IconButton>
                <button
                  className={`chat-toggle ${chatOpen ? "pressed" : ""}`}
                  onClick={() => setChatOpen((v) => !v)}
                >
                  <MessageSquare size={17} /> AI 질문
                </button>
              </div>
              <div className="reading-area">
                <div className="split" ref={split}>
                  <section
                    className="original-panel"
                    style={{ width: `${leftPercent}%` }}
                  >
                    <div className="panel-header">
                      <span>
                        <FileText size={16} /> 원문
                      </span>
                      <small>PDF · {page}페이지</small>
                    </div>
                    <PdfView
                      key={paper.id}
                      doc={doc}
                      page={page}
                      scale={zoom}
                      data={pageData}
                      hover={settings.sync ? hover : ""}
                      notes={notes}
                      areaMode={areaMode}
                      onHover={(id) => {
                        if (settings.sync) setHover(id);
                      }}
                      onSelect={(text, sentence) => {
                        setSelected({ text, sentence });
                        if (settings.sync && sentence) {
                          setHover(sentence.id);
                          document
                            .getElementById(`s-${sentence.id}`)
                            ?.scrollIntoView({
                              block: "nearest",
                              behavior: "smooth",
                            });
                        }
                      }}
                      onImage={selectImage}
                      onError={setError}
                      onScroll={() => syncScroll("original")}
                    />
                  </section>
                  <div
                    className="split-handle"
                    title="패널 크기 조절"
                    onPointerDown={startResize}
                    onPointerMove={resize}
                  />
                  <section
                    className="translation-panel"
                    style={{ width: `${100 - leftPercent}%` }}
                  >
                    <div className="panel-header">
                      <span>
                        <Languages size={16} /> 한국어 번역
                      </span>
                      <div className="translation-status">
                        {translating === page ? (
                          <>
                            <Loader2 className="spin" size={14} />
                            번역 중
                          </>
                        ) : currentTranslation.length ? (
                          <>
                            <Check size={14} />{" "}
                            {settings.provider === "mock" ? "데모" : "완료"}
                          </>
                        ) : (
                          <button onClick={() => void translateNow()}>
                            번역 시작
                          </button>
                        )}
                      </div>
                    </div>
                    <div
                      className="translation-scroll"
                      ref={translationPanel}
                      onScroll={() => syncScroll("translation")}
                    >
                      <div className="translated-paper">
                        <div className="translated-top">
                          <span>PAGE {String(page).padStart(2, "0")}</span>
                          <span>한국어</span>
                        </div>
                        {translationError && (
                          <div className="translation-notice">
                            <CircleAlert size={19} />
                            <div>
                              {translationError}
                              <button onClick={() => void translateNow()}>
                                <RotateCcw size={14} /> 다시 시도
                              </button>
                            </div>
                          </div>
                        )}
                        {!pageData ? (
                          <div className="translation-placeholder">
                            <Loader2 className="spin" size={22} /> 문장을
                            추출하는 중
                          </div>
                        ) : !pageData.sentences.length ? (
                          <div className="translation-placeholder">
                            추출 가능한 텍스트가 없습니다. 영역 질문으로 이미지
                            분석을 이용할 수 있습니다.
                          </div>
                        ) : (
                          <>
                            {pageData.sentences.map((sentence, i) => {
                              const translated = translationMap.get(
                                sentence.id,
                              );
                              return (
                                <React.Fragment key={sentence.id}>
                                  {i === 0 ||
                                  pageData.sentences[i - 1].paragraphId !==
                                    sentence.paragraphId ? (
                                    <div className="paragraph-gap" />
                                  ) : null}
                                  <span
                                    id={`s-${sentence.id}`}
                                    className={`translated-sentence ${hover === sentence.id ? "hovered" : ""} ${!translated ? "pending" : ""}`}
                                    onMouseEnter={() =>
                                      settings.sync && setHover(sentence.id)
                                    }
                                    onMouseLeave={() =>
                                      settings.sync && setHover("")
                                    }
                                    onClick={() => {
                                      setHover(sentence.id);
                                      if (settings.sync)
                                        requestAnimationFrame(() =>
                                          document
                                            .querySelector(
                                              ".pdf-highlight.active",
                                            )
                                            ?.scrollIntoView({
                                              block: "nearest",
                                              behavior: "smooth",
                                            }),
                                        );
                                      setSelected({
                                        text: sentence.originalText,
                                        sentence,
                                      });
                                    }}
                                  >
                                    {translated ||
                                      (settings.autoTranslate
                                        ? ""
                                        : sentence.originalText)}
                                    {!translated && settings.autoTranslate && (
                                      <span
                                        className="skeleton-line"
                                        style={{
                                          width: `${Math.min(94, Math.max(35, sentence.originalText.length * 0.9))}%`,
                                        }}
                                      />
                                    )}{" "}
                                  </span>
                                </React.Fragment>
                              );
                            })}
                          </>
                        )}
                      </div>
                    </div>
                  </section>
                </div>
                {chatOpen && (
                  <aside className="chat-panel">
                    <div className="panel-header">
                      <span>
                        <MessageSquare size={17} /> AI 연구 도우미
                      </span>
                      <IconButton
                        title="AI 패널 닫기"
                        onClick={() => setChatOpen(false)}
                      >
                        <X size={18} />
                      </IconButton>
                    </div>
                    <div className="chat-messages">
                      {messages.length ? (
                        messages.map((m, i) => (
                          <div key={i} className={`message ${m.role}`}>
                            <div className="message-role">
                              {m.role === "user" ? "나" : "Folio AI"}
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
                            문장이나 그림을 선택하면 문맥에 맞는 설명을 요청할
                            수 있습니다.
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
                          <button onClick={() => setImage(undefined)}>
                            <X size={14} />
                          </button>
                        </div>
                      )}
                      <textarea
                        aria-label="AI 질문"
                        placeholder="논문에 대해 질문하세요…"
                        rows={3}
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
                            disabled={!question.trim()}
                            onClick={() => void sendQuestion()}
                          >
                            <ArrowUp size={19} />
                          </button>
                        )}
                      </div>
                    </div>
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
      <footer className="statusbar">
        <span>
          <span className="local-dot" /> {paper ? paper.title : "Folio"}{" "}
        </span>
        <span>
          {paper && doc
            ? `${page} / ${doc.numPages} 페이지 · ${Object.keys(pages).length}페이지 분석됨`
            : "논문을 열어 시작하세요"}
        </span>
        <span>
          {translating ? `${translating}페이지 번역 중` : "로컬 저장"}{" "}
        </span>
      </footer>
      {editor && (
        <div className="modal-backdrop" onClick={() => setEditor(null)}>
          <section
            className="settings-modal compact-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <h2>{editor.kind === "folder" ? "논문 폴더 이동" : "새 메모"}</h2>
              <IconButton title="닫기" onClick={() => setEditor(null)}>
                <X size={19} />
              </IconButton>
            </header>
            <div className="settings-content">
              <label>
                {editor.kind === "folder"
                  ? "폴더 이름 (빈 이름은 보관함)"
                  : "메모 내용"}
                <textarea
                  autoFocus
                  rows={editor.kind === "folder" ? 1 : 4}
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
                  if (editor.kind === "folder" && editor.paper)
                    void api
                      .updatePaper(editor.paper.id, {
                        folder: editor.text.trim(),
                      })
                      .then(refreshLibrary)
                      .catch(report);
                  else if (editor.text.trim())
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
      {settingsOpen && (
        <SettingsDialog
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
          <h2>PDF를 여기에 놓으세요</h2>
        </div>
      )}
    </div>
  );
}
