import { app, BrowserWindow, dialog, ipcMain, safeStorage } from "electron";
import { join } from "node:path";
import { mkdir, readFile } from "node:fs/promises";
import * as db from "./database";
import * as auth from "./auth";
import * as ai from "./providers";
import { setupUpdates } from "./updates";
import type {
  ChatRequest,
  Note,
  PageData,
  Paper,
  Settings,
  TranslateRequest,
  Message,
  Provider,
  VisualRequest,
} from "../shared/types";
let window: BrowserWindow | null = null;
const dev = !app.isPackaged;
app.setPath(
  "userData",
  process.env.FOLIO_TEST_DATA ||
    join(app.getPath("appData"), dev ? "Folio Dev" : "Folio"),
);
// Keep the existing macOS Keychain identity until Electron initializes it.
app.setName(dev ? "Folio Dev" : "Folio");
const appIcon = dev
  ? join(
      app.getAppPath(),
      "src",
      "renderer",
      "src",
      "assets",
      "starlight-app.png",
    )
  : join(process.resourcesPath, "starlight.png");
function createWindow() {
  window = new BrowserWindow({
    width: 1420,
    height: 920,
    minWidth: 820,
    minHeight: 600,
    icon: appIcon,
    backgroundColor: "#f6f5f2",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 18, y: 18 },
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (e) => e.preventDefault());
  if (dev && process.env.ELECTRON_RENDERER_URL)
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void window.loadFile(join(__dirname, "../renderer/index.html"));
  window.on("closed", () => {
    window = null;
  });
}
function register<T extends unknown[]>(
  channel: string,
  fn: (...args: T) => unknown,
) {
  ipcMain.handle(channel, (e, ...args) => {
    if (
      e.sender !== window?.webContents ||
      e.senderFrame !== e.sender.mainFrame
    )
      throw new Error("Invalid sender");
    return fn(...(args as T));
  });
}
app.whenReady().then(async () => {
  if (process.platform === "darwin") {
    try {
      if (safeStorage.isEncryptionAvailable()) {
        // Initialize the legacy encryption key before applying the new display name.
        safeStorage.encryptString("StarLight");
      }
    } catch {
      // The application can still open when the OS Keychain is unavailable.
    }
  }
  app.setName(dev ? "StarLight Dev" : "StarLight");
  if (process.platform === "darwin") app.dock?.setIcon(appIcon);
  await mkdir(app.getPath("userData"), { recursive: true });
  db.openDatabase();
  createWindow();
  const updates = setupUpdates(() => window);
  register("getUpdateState", updates.getState);
  register("checkForUpdates", updates.check);
  register("installUpdate", updates.install);
  register("pickPdf", async (folder: string = "", saved: boolean = true) => {
    const result = await dialog.showOpenDialog(window!, {
      filters: [{ name: "PDF", extensions: ["pdf"] }],
      properties: ["openFile", "multiSelections"],
    });
    return result.canceled
      ? []
      : db.importPaths(result.filePaths, folder, saved);
  });
  register(
    "importPaths",
    (paths: string[], folder: string = "", saved: boolean = true) =>
      db.importPaths(paths, folder, saved),
  );
  register("listPapers", db.listPapers);
  register("listFolders", db.listFolders);
  register("createFolder", db.createFolder);
  register("changeFolder", db.changeFolder);
  register("removeFolder", db.removeFolder);
  register("removePaper", db.removePaper);
  register(
    "readPdf",
    async (id: string) => new Uint8Array(await readFile(db.getPaper(id).path)),
  );
  register(
    "updatePaper",
    (
      id: string,
      patch: Partial<
        Pick<Paper, "title" | "folder" | "pages" | "lastPage" | "saved">
      >,
    ) => db.updatePaper(id, patch),
  );
  register("savePages", (id: string, pages: PageData[]) =>
    db.savePages(id, pages),
  );
  register("loadPages", db.loadPages);
  register("savePageTiming", db.savePageTiming);
  register("translate", (req: TranslateRequest) =>
    ai.translate(req, (sentence) =>
      window?.webContents.send("translation", { requestId: req.requestId, sentence }),
      (event) => window?.webContents.send("translation", { requestId: req.requestId, ...event }),
    ),
  );
  register("cachedTranslations", ai.cachedTranslations);
  register("translateVisuals", (req: VisualRequest) => ai.translateVisuals(req, result =>
    window?.webContents.send("translation", {requestId:req.requestId,visualResult:result}),
  ));
  register("getTranslationGuide", db.loadTranslationGuide);
  register("chat", async (req: ChatRequest) => {
    try {
      await ai.chat(req, (delta) =>
        window?.webContents.send("stream", { requestId: req.requestId, delta }),
      );
      window?.webContents.send("stream", {
        requestId: req.requestId,
        done: true,
      });
    } catch (e) {
      window?.webContents.send("stream", {
        requestId: req.requestId,
        error: e instanceof Error ? e.message : String(e),
      });
      throw e;
    }
  });
  register("cancel", ai.cancel);
  register("listNotes", db.listNotes);
  register("saveNote", (note: Note) => db.saveNote(note));
  register("removeNote", db.removeNote);
  register("listChatSessions", db.listChatSessions);
  register("createChatSession", db.createChatSession);
  register("loadMessages", db.loadMessages);
  register(
    "saveMessages",
    (id: string, messages: Message[], sessionId?: string) =>
      db.saveMessages(id, messages, sessionId),
  );
  register("getSettings", db.getSettings);
  register("saveSettings", (settings: Settings) => db.saveSettings(settings));
  register("getAuth", auth.status);
  register("saveApiKey", auth.saveApiKey);
  register("signIn", auth.signIn);
  register("signOut", auth.signOut);
  register("selectAccount", auth.selectAccount);
  register("listModels", (provider: Provider) => ai.listModels(provider));
  app.on("activate", () => {
    if (!window) createWindow();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
