import { DatabaseSync } from "node:sqlite";
import { app } from "electron";
import { createHash } from "node:crypto";
import { readFile, mkdir, copyFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type {
  Paper,
  PageData,
  Note,
  Message,
  Settings,
  Translation,
} from "../shared/types";
import { defaultSettings } from "../shared/types";

let db: DatabaseSync;
export function openDatabase() {
  db = new DatabaseSync(join(app.getPath("userData"), "folio.sqlite"));
  db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS papers (id TEXT PRIMARY KEY, title TEXT NOT NULL, path TEXT NOT NULL, folder TEXT NOT NULL DEFAULT '', pages INTEGER NOT NULL DEFAULT 0, lastPage INTEGER NOT NULL DEFAULT 1, updatedAt INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS pages (documentId TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS translations (key TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, documentId TEXT NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS messages (documentId TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, data TEXT NOT NULL);`);
}
export const listPapers = (): Paper[] =>
  db
    .prepare("SELECT * FROM papers ORDER BY updatedAt DESC")
    .all() as unknown as Paper[];
export function getPaper(id: string): Paper {
  const paper = db
    .prepare("SELECT * FROM papers WHERE id=?")
    .get(id) as unknown as Paper | undefined;
  if (!paper) throw new Error("논문을 찾을 수 없습니다.");
  return paper;
}
export async function importPaper(path: string): Promise<Paper> {
  const bytes = await readFile(path);
  if (!bytes.subarray(0, 1024).includes(Buffer.from("%PDF-")))
    throw new Error("PDF 파일만 열 수 있습니다.");
  const id = createHash("sha256").update(bytes).digest("hex");
  const existing = db
    .prepare("SELECT * FROM papers WHERE id=?")
    .get(id) as unknown as Paper | undefined;
  if (existing) return existing;
  const dir = join(app.getPath("userData"), "library");
  await mkdir(dir, { recursive: true });
  const local = join(dir, `${id}.pdf`);
  await copyFile(path, local);
  const paper: Paper = {
    id,
    title: basename(path).replace(/\.pdf$/i, ""),
    path: local,
    folder: "",
    pages: 0,
    lastPage: 1,
    updatedAt: Date.now(),
  };
  db.prepare("INSERT INTO papers VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    paper.id,
    paper.title,
    paper.path,
    paper.folder,
    paper.pages,
    paper.lastPage,
    paper.updatedAt,
  );
  return paper;
}
export function updatePaper(
  id: string,
  patch: Partial<Pick<Paper, "title" | "folder" | "pages" | "lastPage">>,
) {
  const paper = { ...getPaper(id), ...patch };
  db.prepare(
    "UPDATE papers SET title=?, folder=?, pages=?, lastPage=?, updatedAt=? WHERE id=?",
  ).run(paper.title, paper.folder, paper.pages, paper.lastPage, Date.now(), id);
}
function readJSON<T>(sql: string, key: string, fallback: T): T {
  const row = db.prepare(sql).get(key);
  return row ? (JSON.parse(String(row.data)) as T) : fallback;
}
export const savePages = (id: string, data: PageData[]) => {
  db.prepare("INSERT OR REPLACE INTO pages VALUES (?, ?)").run(
    id,
    JSON.stringify(data),
  );
};
export const loadPages = (id: string) =>
  readJSON<PageData[]>("SELECT data FROM pages WHERE documentId=?", id, []);
export const loadTranslation = (key: string) =>
  readJSON<Translation[] | null>(
    "SELECT data FROM translations WHERE key=?",
    key,
    null,
  );
export const saveTranslation = (key: string, data: Translation[]) => {
  db.prepare("INSERT OR REPLACE INTO translations VALUES (?,?)").run(
    key,
    JSON.stringify(data),
  );
};
export const listNotes = (id: string): Note[] =>
  db
    .prepare("SELECT data FROM notes WHERE documentId=?")
    .all(id)
    .map((row) => JSON.parse(String(row.data)));
export const saveNote = (note: Note) => {
  db.prepare("INSERT OR REPLACE INTO notes VALUES (?,?,?)").run(
    note.id,
    note.documentId,
    JSON.stringify(note),
  );
};
export const removeNote = (id: string) => {
  db.prepare("DELETE FROM notes WHERE id=?").run(id);
};
export const loadMessages = (id: string) =>
  readJSON<Message[]>("SELECT data FROM messages WHERE documentId=?", id, []);
export const saveMessages = (id: string, data: Message[]) => {
  db.prepare("INSERT OR REPLACE INTO messages VALUES (?,?)").run(
    id,
    JSON.stringify(data),
  );
};
export const getSettings = () => ({
  ...defaultSettings,
  ...readJSON<Partial<Settings>>(
    "SELECT data FROM settings WHERE key=?",
    "settings",
    {},
  ),
});
export const saveSettings = (settings: Settings) => {
  db.prepare("INSERT OR REPLACE INTO settings VALUES (?,?)").run(
    "settings",
    JSON.stringify(settings),
  );
};
