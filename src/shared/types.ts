export type Box = [number, number, number, number];
export interface Region {
  page: number;
  boxes: Box[];
}
export interface Sentence {
  id: string;
  documentId: string;
  paragraphId: string;
  originalText: string;
  regions: Region[];
  kind?: ContentKind;
  confidence?: "high" | "uncertain";
  sourceBox?: Box;
  alignment?: "exact" | "anchors" | "block" | "unavailable";
  visualRegionId?: string;
  sourceImage?: string;
  imageBox?: Box;
  imageSize?: [number, number];
}
export interface VisualRegion {
  id: string;
  kind: "table" | "figure" | "equation" | "scan";
  box: Box;
  text: string;
}
export interface VisualInput { region: VisualRegion; image: string }
export interface VisualResult { regionId: string; sentences: Sentence[]; translations: Translation[] }
export interface VisualRequest extends TranslateRequest { visuals: VisualInput[] }
export type ContentKind = "heading" | "paragraph" | "dialogue" | "caption" | "table" | "equation" | "reference" | "code" | "figure" | "metadata";
export const PAGE_LAYOUT_VERSION = 1;
export interface TermRule {
  source: string;
  korean: string;
  mode: "translate" | "bilingual" | "preserve";
}
export interface TranslationGuide {
  summary: string;
  terms: TermRule[];
  preserve: string[];
}
export interface PageTranslationTiming {
  startedAt: number;
  totalMs: number;
  bodyMs?: number;
  bodyCached: boolean;
  status: "completed" | "partial" | "failed";
  provider: Provider;
  model: string;
}
export interface PageData {
  page: number;
  sentences: Sentence[];
  text: string;
  extractionVersion?: number;
  layoutVersion?: number;
  sentenceVersion?: number;
  alignmentVersion?: number;
  sourceImage?: string;
  sourceSize?: [number, number];
  sourceOrigin?: [number, number];
  visualVersion?: number;
  visualRegions?: VisualRegion[];
  completedVisualRegions?: string[];
  translationTiming?: PageTranslationTiming;
}
export const PAGE_EXTRACTION_VERSION = 3;
export interface Paper {
  id: string;
  title: string;
  path: string;
  folder: string;
  pages: number;
  lastPage: number;
  updatedAt: number;
  saved: boolean;
}
export interface Translation {
  id: string;
  text: string;
}
export interface Note {
  id: string;
  documentId: string;
  sentenceId?: string;
  page: number;
  text: string;
  color: string;
  kind: "highlight" | "note";
}
export interface Message {
  role: "user" | "assistant";
  content: string;
  page?: number;
  image?: string;
}
export interface ChatSession {
  id: string;
  documentId: string;
  title: string;
  updatedAt: number;
}
export type Provider = "mock" | "openai" | "chatgpt";
export interface Settings {
  provider: Provider;
  model: string;
  chatModel?: string;
  autoTranslate: boolean;
  translationConcurrency?: number;
  sync: boolean;
  mode: "current" | "smart" | "all";
  theme: "light" | "dark";
  glossary: string;
  sidebarWidth?: number;
  chatWidth?: number;
  openTabs?: string[];
  activePaperId?: string | null;
}
export interface AuthAccount {
  id: string;
  label: string;
  connected: boolean;
}
export interface AuthStatus {
  apiKey: boolean;
  accounts: AuthAccount[];
  activeAccount?: string;
}
export interface TranslateRequest {
  requestId: string;
  paper: Paper;
  page: PageData;
  previous: string;
  next: string;
  abstract: string;
  settings: Settings;
  force?: boolean;
  pageImage?: string;
  pageSize?: [number, number];
}
export interface ChatRequest {
  requestId: string;
  paper: Paper;
  messages: Message[];
  context: string;
  page?: number;
  image?: string;
  file?: boolean;
  settings: Settings;
}
export interface StreamEvent {
  requestId: string;
  delta?: string;
  error?: string;
  done?: boolean;
}
export interface TranslationEvent {
  requestId: string;
  sentence?: Translation;
  page?: PageData;
  phase?: "image" | "guide" | "layout" | "translation";
  visualResult?: VisualResult;
  bodyCached?: boolean;
}
export const defaultSettings: Settings = {
  provider: "mock",
  model: "",
  chatModel: "",
  autoTranslate: false,
  translationConcurrency: 3,
  sync: true,
  mode: "smart",
  theme: "light",
  glossary: "",
};
export interface UpdateState {
  status: "disabled" | "idle" | "checking" | "up-to-date" | "downloading" | "ready" | "error";
  currentVersion: string;
  version?: string;
  percent?: number;
}
export interface FolioAPI {
  getUpdateState(): Promise<UpdateState>;
  checkForUpdates(): Promise<UpdateState>;
  installUpdate(): Promise<void>;
  onUpdateState(fn: (state: UpdateState) => void): () => void;
  pickPdf(folder?: string, saved?: boolean): Promise<Paper[]>;
  importPaths(
    paths: string[],
    folder?: string,
    saved?: boolean,
  ): Promise<Paper[]>;
  filePath(file: File): string;
  listPapers(): Promise<Paper[]>;
  listFolders(): Promise<string[]>;
  createFolder(parent: string, name: string): Promise<string>;
  changeFolder(folder: string, parent: string, name: string): Promise<string>;
  removeFolder(folder: string): Promise<void>;
  removePaper(id: string): Promise<void>;
  readPdf(id: string): Promise<Uint8Array>;
  updatePaper(
    id: string,
    patch: Partial<
      Pick<Paper, "title" | "folder" | "pages" | "lastPage" | "saved">
    >,
  ): Promise<void>;
  savePages(documentId: string, pages: PageData[]): Promise<void>;
  savePageTiming(documentId: string, page: number, timing: PageTranslationTiming): Promise<void>;
  loadPages(documentId: string): Promise<PageData[]>;
  getTranslationGuide(documentId: string, glossary: string): Promise<TranslationGuide | null>;
  translate(request: TranslateRequest): Promise<Translation[]>;
  translateVisuals(request: VisualRequest): Promise<{ results: VisualResult[]; warnings: string[] }>;
  cachedTranslations(
    documentId: string,
    settings: Settings,
  ): Promise<Record<number, Translation[]>>;
  chat(request: ChatRequest): Promise<void>;
  cancel(requestId: string): Promise<void>;
  onStream(fn: (event: StreamEvent) => void): () => void;
  onTranslation(fn: (event: TranslationEvent) => void): () => void;
  listNotes(documentId: string): Promise<Note[]>;
  saveNote(note: Note): Promise<void>;
  removeNote(id: string): Promise<void>;
  listChatSessions(documentId: string): Promise<ChatSession[]>;
  createChatSession(documentId: string): Promise<ChatSession>;
  loadMessages(documentId: string, sessionId?: string): Promise<Message[]>;
  saveMessages(
    documentId: string,
    messages: Message[],
    sessionId?: string,
  ): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  getAuth(): Promise<AuthStatus>;
  saveApiKey(key: string): Promise<void>;
  signIn(accountId?: string): Promise<AuthStatus>;
  signOut(accountId: string): Promise<AuthStatus>;
  selectAccount(accountId: string): Promise<AuthStatus>;
  listModels(provider: Provider): Promise<{ id: string; label: string }[]>;
}
