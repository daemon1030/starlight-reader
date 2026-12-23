import { DatabaseSync } from "node:sqlite";
import { app } from "electron";
import { createHash, randomUUID } from "node:crypto";
import { unlinkSync } from "node:fs";
import { readFile, mkdir, copyFile, lstat, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import type {
  Paper,
  PageData,
  Note,
  Message,
  ChatSession,
  Settings,
  Translation,
  TranslationGuide,
  VisualResult,
  PageTranslationTiming,
} from "../shared/types";
import { defaultSettings, PAGE_LAYOUT_VERSION } from "../shared/types";
import { layoutKey, guideKey, visualKey } from "./content-key";
import { mergeVisualResult } from "../shared/visual-page";

let db: DatabaseSync;
export function openDatabase() {
  db = new DatabaseSync(join(app.getPath("userData"), "folio.sqlite"));
  db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS papers (id TEXT PRIMARY KEY, title TEXT NOT NULL, path TEXT NOT NULL, folder TEXT NOT NULL DEFAULT '', pages INTEGER NOT NULL DEFAULT 0, lastPage INTEGER NOT NULL DEFAULT 1, updatedAt INTEGER NOT NULL, saved INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS pages (documentId TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS translations (key TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS applied_translations (sourceKey TEXT PRIMARY KEY, translationKey TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS translation_guides (key TEXT PRIMARY KEY, documentId TEXT NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS page_layouts (documentId TEXT NOT NULL, page INTEGER NOT NULL, rawKey TEXT NOT NULL, data TEXT NOT NULL, applied INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(documentId,page));
  CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, documentId TEXT NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS messages (documentId TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS chat_sessions (id TEXT PRIMARY KEY, documentId TEXT NOT NULL, title TEXT NOT NULL, updatedAt INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS chat_sessions_document ON chat_sessions(documentId, updatedAt);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS translation_timings (documentId TEXT NOT NULL, page INTEGER NOT NULL, startedAt INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(documentId,page));
  CREATE TABLE IF NOT EXISTS folders (path TEXT PRIMARY KEY);`);
  if (
    !db
      .prepare("PRAGMA table_info(papers)")
      .all()
      .some((column) => column.name === "saved")
  )
    db.exec("ALTER TABLE papers ADD COLUMN saved INTEGER NOT NULL DEFAULT 1");
  db.exec(`INSERT OR IGNORE INTO chat_sessions (id, documentId, title, updatedAt, data)
    SELECT 'legacy:' || m.documentId, m.documentId, COALESCE(NULLIF(TRIM(SUBSTR(json_extract(m.data, '$[0].content'), 1, 64)), ''), '이전 대화'), p.updatedAt, m.data
    FROM messages m JOIN papers p ON p.id = m.documentId
    WHERE json_valid(m.data) AND json_array_length(m.data) > 0;`);
  for (const paper of listPapers()) {
    if (paper.folder) {
      const path = paper.folder.split("/").filter(Boolean).join("/");
      ensureFolder(path);
      if (path !== paper.folder)
        db.prepare("UPDATE papers SET folder=? WHERE id=?").run(path, paper.id);
    }
  }
}
type PaperRow = Omit<Paper, "saved"> & { saved: number };
const readPaper = (row: PaperRow): Paper => ({
  ...row,
  saved: Boolean(row.saved),
});
export const listPapers = (): Paper[] =>
  db
    .prepare("SELECT * FROM papers ORDER BY updatedAt DESC")
    .all()
    .map((row) => readPaper(row as unknown as PaperRow));
export function getPaper(id: string): Paper {
  const paper = db
    .prepare("SELECT * FROM papers WHERE id=?")
    .get(id) as unknown as PaperRow | undefined;
  if (!paper) throw new Error("논문을 찾을 수 없습니다.");
  return readPaper(paper);
}
export function listFolders(): string[] {
  return db
    .prepare("SELECT path FROM folders ORDER BY path COLLATE NOCASE")
    .all()
    .map((row) => String(row.path));
}
function ensureFolder(path: string) {
  const parts = path.split("/").filter(Boolean);
  for (let i = 1; i <= parts.length; i++) {
    db.prepare("INSERT OR IGNORE INTO folders VALUES (?)").run(
      parts.slice(0, i).join("/"),
    );
  }
}
function isFolder(path: string) {
  return (
    !path ||
    Boolean(db.prepare("SELECT path FROM folders WHERE path=?").get(path))
  );
}
function folderPath(parent: string, name: string) {
  const trimmed = name.trim();
  if (
    !trimmed ||
    trimmed === "." ||
    trimmed === ".." ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    /\p{Cc}/u.test(trimmed)
  )
    throw new Error("올바른 폴더 이름을 입력하세요.");
  if (!isFolder(parent)) throw new Error("상위 폴더를 찾을 수 없습니다.");
  return parent ? `${parent}/${trimmed}` : trimmed;
}
export function createFolder(parent: string, name: string) {
  const path = folderPath(parent, name);
  if (isFolder(path)) throw new Error("같은 이름의 폴더가 이미 있습니다.");
  db.prepare("INSERT INTO folders VALUES (?)").run(path);
  return path;
}
function inFolder(path: string, folder: string) {
  return path === folder || path.startsWith(`${folder}/`);
}
export function changeFolder(folder: string, parent: string, name: string) {
  if (!folder || !isFolder(folder)) throw new Error("폴더를 찾을 수 없습니다.");
  if (inFolder(parent, folder))
    throw new Error("폴더를 자신의 하위 폴더로 이동할 수 없습니다.");
  const next = folderPath(parent, name);
  if (next === folder) return folder;
  if (isFolder(next)) throw new Error("같은 이름의 폴더가 이미 있습니다.");
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const path of listFolders().filter((path) => inFolder(path, folder))) {
      db.prepare("UPDATE folders SET path=? WHERE path=?").run(
        next + path.slice(folder.length),
        path,
      );
    }
    for (const paper of listPapers().filter((p) =>
      inFolder(p.folder, folder),
    )) {
      db.prepare("UPDATE papers SET folder=? WHERE id=?").run(
        next + paper.folder.slice(folder.length),
        paper.id,
      );
    }
    db.exec("COMMIT");
    return next;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function removeFolder(folder: string) {
  if (!folder || !isFolder(folder)) throw new Error("폴더를 찾을 수 없습니다.");
  const parent = folder.includes("/")
    ? folder.slice(0, folder.lastIndexOf("/"))
    : "";
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const paper of listPapers().filter((p) =>
      inFolder(p.folder, folder),
    )) {
      db.prepare("UPDATE papers SET folder=? WHERE id=?").run(parent, paper.id);
    }
    for (const path of listFolders().filter((path) => inFolder(path, folder)))
      db.prepare("DELETE FROM folders WHERE path=?").run(path);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export async function importPaths(
  paths: string[],
  folder = "",
  saved = true,
): Promise<Paper[]> {
  if (!isFolder(folder)) throw new Error("대상 폴더를 찾을 수 없습니다.");
  const imported: Paper[] = [];
  async function visit(path: string, parent: string, saveToLibrary: boolean) {
    const stat = await lstat(path);
    if (stat.isDirectory()) {
      const target = folderPath(parent, basename(path));
      ensureFolder(target);
      for (const entry of await readdir(path))
        await visit(join(path, entry), target, true);
    } else if (stat.isFile() && /\.pdf$/i.test(path))
      imported.push(await importPaper(path, parent, saveToLibrary));
  }
  for (const path of paths) await visit(path, folder, saved);
  return imported;
}
export async function importPaper(
  path: string,
  folder?: string,
  saved = true,
): Promise<Paper> {
  const bytes = await readFile(path);
  if (!bytes.subarray(0, 1024).includes(Buffer.from("%PDF-")))
    throw new Error("PDF 파일만 열 수 있습니다.");
  const id = createHash("sha256").update(bytes).digest("hex");
  const existing = db
    .prepare("SELECT * FROM papers WHERE id=?")
    .get(id) as unknown as PaperRow | undefined;
  if (folder !== undefined && !isFolder(folder))
    throw new Error("대상 폴더를 찾을 수 없습니다.");
  if (existing) {
    if (
      saved &&
      (!existing.saved || (folder !== undefined && folder !== existing.folder))
    ) {
      updatePaper(id, { folder: folder ?? existing.folder, saved: true });
      return getPaper(id);
    }
    return readPaper(existing);
  }
  const dir = join(app.getPath("userData"), "library");
  await mkdir(dir, { recursive: true });
  const local = join(dir, `${id}.pdf`);
  await copyFile(path, local);
  const paper: Paper = {
    id,
    title: basename(path).replace(/\.pdf$/i, ""),
    path: local,
    folder: folder ?? "",
    pages: 0,
    lastPage: 1,
    updatedAt: Date.now(),
    saved,
  };
  db.prepare(
    "INSERT INTO papers (id, title, path, folder, pages, lastPage, updatedAt, saved) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    paper.id,
    paper.title,
    paper.path,
    paper.folder,
    paper.pages,
    paper.lastPage,
    paper.updatedAt,
    Number(paper.saved),
  );
  return paper;
}
export function updatePaper(
  id: string,
  patch: Partial<
    Pick<Paper, "title" | "folder" | "pages" | "lastPage" | "saved">
  >,
) {
  const paper = { ...getPaper(id), ...patch };
  if (patch.folder !== undefined && !isFolder(patch.folder))
    throw new Error("대상 폴더를 찾을 수 없습니다.");
  if (!paper.title.trim()) throw new Error("논문 이름을 입력하세요.");
  db.prepare(
    "UPDATE papers SET title=?, folder=?, pages=?, lastPage=?, updatedAt=?, saved=? WHERE id=?",
  ).run(
    paper.title,
    paper.folder,
    paper.pages,
    paper.lastPage,
    Date.now(),
    Number(paper.saved),
    id,
  );
}
export function removePaper(id: string) {
  const paper = getPaper(id);
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM papers WHERE id=?").run(id);
    db.prepare("DELETE FROM pages WHERE documentId=?").run(id);
    db.prepare("DELETE FROM translation_guides WHERE documentId=?").run(id);
    db.prepare("DELETE FROM page_layouts WHERE documentId=?").run(id);
    db.prepare("DELETE FROM translation_timings WHERE documentId=?").run(id);
    db.prepare("DELETE FROM notes WHERE documentId=?").run(id);
    db.prepare("DELETE FROM messages WHERE documentId=?").run(id);
    db.prepare("DELETE FROM chat_sessions WHERE documentId=?").run(id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  const local = join(app.getPath("userData"), "library", `${id}.pdf`);
  if (paper.path === local) {
    try {
      unlinkSync(local);
    } catch {
      /* Library metadata is already removed. */
    }
  }
}
function readJSON<T>(sql: string, key: string, fallback: T): T {
  const row = db.prepare(sql).get(key);
  return row ? (JSON.parse(String(row.data)) as T) : fallback;
}
export const savePages = (id: string, data: PageData[]) => {
  if (!db.prepare("SELECT id FROM papers WHERE id=?").get(id)) return;
  db.prepare("INSERT OR REPLACE INTO pages VALUES (?, ?)").run(
    id,
    JSON.stringify(data),
  );
};
export const loadPages = (id: string) => {
  const pages = readJSON<PageData[]>("SELECT data FROM pages WHERE documentId=?", id, []);
  return pages.map((page) => {
    const layout = loadPageLayout(id, page.page);
    let result = layout?.applied && layout.page.layoutVersion === PAGE_LAYOUT_VERSION &&
      (page.layoutVersion === PAGE_LAYOUT_VERSION || layout.rawKey === layoutKey(id, page))
      ? layout.page : page;
    for (const region of result.visualRegions ?? []) {
      const visual = loadVisualResult(visualKey(id,result.page,region));
      if (visual) result=mergeVisualResult(result,visual);
    }
    const timing=db.prepare("SELECT data FROM translation_timings WHERE documentId=? AND page=?").get(id,page.page);
    return timing?{...result,translationTiming:JSON.parse(String(timing.data)) as PageTranslationTiming}:result;
  });
};
export function savePageTiming(documentId: string, page: number, timing: PageTranslationTiming) {
  if (!Number.isInteger(page) || page < 1 || !timing ||
      !Number.isSafeInteger(timing.startedAt) || timing.startedAt < 0 ||
      !Number.isFinite(timing.totalMs) || timing.totalMs < 0 ||
      (timing.bodyMs !== undefined && (!Number.isFinite(timing.bodyMs) || timing.bodyMs < 0 || timing.bodyMs > timing.totalMs)) ||
      typeof timing.bodyCached !== "boolean" || !["completed","partial","failed"].includes(timing.status) ||
      !["mock","openai","chatgpt"].includes(timing.provider) || typeof timing.model !== "string") {
    throw new Error("페이지 처리 시간 정보가 올바르지 않습니다.");
  }
  if (!db.prepare("SELECT id FROM papers WHERE id=?").get(documentId)) return;
  db.prepare(`INSERT INTO translation_timings VALUES (?,?,?,?)
    ON CONFLICT(documentId,page) DO UPDATE SET startedAt=excluded.startedAt,data=excluded.data
    WHERE excluded.startedAt>=translation_timings.startedAt`).run(documentId,page,timing.startedAt,JSON.stringify(timing));
}
export function loadPageLayout(documentId: string, page: number) {
  const row = db.prepare("SELECT rawKey,data,applied FROM page_layouts WHERE documentId=? AND page=?").get(documentId, page);
  return row ? { rawKey: String(row.rawKey), page: JSON.parse(String(row.data)) as PageData, applied: Boolean(row.applied) } : null;
}
export function savePageLayout(documentId: string, rawKey: string, page: PageData) {
  db.prepare("INSERT OR REPLACE INTO page_layouts VALUES (?,?,?,?,0)").run(documentId, page.page, rawKey, JSON.stringify(page));
}
export function loadTranslationGuide(documentId: string, glossary: string): TranslationGuide | null {
  return readJSON<TranslationGuide | null>("SELECT data FROM translation_guides WHERE key=?", guideKey(documentId, glossary), null);
}
export function saveTranslationGuide(documentId: string, glossary: string, guide: TranslationGuide) {
  db.prepare("INSERT OR REPLACE INTO translation_guides VALUES (?,?,?)").run(guideKey(documentId, glossary), documentId, JSON.stringify(guide));
}
export const loadTranslation = (key: string) =>
  readJSON<Translation[] | null>(
    "SELECT data FROM translations WHERE key=?",
    key,
    null,
  );
export const loadVisualResult = (key: string) => readJSON<VisualResult | null>("SELECT data FROM translations WHERE key=?",key,null);
export function saveVisualResult(key: string, result: VisualResult) {
  db.prepare("INSERT OR REPLACE INTO translations VALUES (?,?)").run(key,JSON.stringify(result));
}
export const loadAppliedTranslation = (sourceKey: string) =>
  readJSON<Translation[] | null>(
    "SELECT t.data FROM applied_translations a JOIN translations t ON t.key=a.translationKey WHERE a.sourceKey=?",
    sourceKey,
    null,
  );
export const saveAppliedTranslation = (sourceKey: string, translationKey: string) => {
  db.prepare("INSERT OR REPLACE INTO applied_translations VALUES (?,?)").run(sourceKey, translationKey);
};
export const saveTranslation = (key: string, data: Translation[], sourceKey?: string, layout?: { documentId: string; page: number; data?: PageData }) => {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("INSERT OR REPLACE INTO translations VALUES (?,?)").run(key, JSON.stringify(data));
    if (sourceKey) saveAppliedTranslation(sourceKey, key);
    if (layout?.data) db.prepare("UPDATE page_layouts SET data=?,applied=1 WHERE documentId=? AND page=?").run(JSON.stringify(layout.data), layout.documentId, layout.page);
    else if (layout) db.prepare("UPDATE page_layouts SET applied=1 WHERE documentId=? AND page=?").run(layout.documentId, layout.page);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
};
export const listNotes = (id: string): Note[] =>
  db
    .prepare("SELECT data FROM notes WHERE documentId=?")
    .all(id)
    .map((row) => JSON.parse(String(row.data)));
export const saveNote = (note: Note) => {
  if (!db.prepare("SELECT id FROM papers WHERE id=?").get(note.documentId))
    return;
  db.prepare("INSERT OR REPLACE INTO notes VALUES (?,?,?)").run(
    note.id,
    note.documentId,
    JSON.stringify(note),
  );
};
export const removeNote = (id: string) => {
  db.prepare("DELETE FROM notes WHERE id=?").run(id);
};
export function listChatSessions(documentId: string): ChatSession[] {
  return db
    .prepare(
      "SELECT id, documentId, title, updatedAt FROM chat_sessions WHERE documentId=? ORDER BY updatedAt DESC, rowid DESC",
    )
    .all(documentId) as unknown as ChatSession[];
}
export function createChatSession(documentId: string): ChatSession {
  getPaper(documentId);
  const session: ChatSession = {
    id: randomUUID(),
    documentId,
    title: "새 대화",
    updatedAt: Date.now(),
  };
  db.prepare(
    "INSERT INTO chat_sessions (id, documentId, title, updatedAt, data) VALUES (?, ?, ?, ?, ?)",
  ).run(session.id, documentId, session.title, session.updatedAt, "[]");
  return session;
}
export function loadMessages(
  documentId: string,
  sessionId?: string,
): Message[] {
  const id = sessionId ?? listChatSessions(documentId)[0]?.id;
  if (!id) return [];
  const row = db
    .prepare("SELECT data FROM chat_sessions WHERE documentId=? AND id=?")
    .get(documentId, id);
  return row ? (JSON.parse(String(row.data)) as Message[]) : [];
}
export function saveMessages(
  documentId: string,
  data: Message[],
  sessionId?: string,
) {
  if (!db.prepare("SELECT id FROM papers WHERE id=?").get(documentId)) return;
  const id =
    sessionId ??
    listChatSessions(documentId)[0]?.id ??
    createChatSession(documentId).id;
  const title =
    data
      .find((message) => message.role === "user")
      ?.content.trim()
      .split(/\s+/)
      .join(" ")
      .slice(0, 64) || "새 대화";
  db.prepare(
    "UPDATE chat_sessions SET title=?, updatedAt=?, data=? WHERE documentId=? AND id=?",
  ).run(title, Date.now(), JSON.stringify(data), documentId, id);
}
export const getSettings = () => {
  const saved = readJSON<Partial<Settings>>(
    "SELECT data FROM settings WHERE key=?",
    "settings",
    {},
  );
  return {
    ...defaultSettings,
    ...saved,
    chatModel: saved.chatModel ?? saved.model ?? defaultSettings.chatModel,
  };
};
export const saveSettings = (settings: Settings) => {
  db.prepare("INSERT OR REPLACE INTO settings VALUES (?,?)").run(
    "settings",
    JSON.stringify(settings),
  );
};
