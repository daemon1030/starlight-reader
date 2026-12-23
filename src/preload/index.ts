import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { FolioAPI, StreamEvent, TranslationEvent, UpdateState } from "../shared/types";
const api: FolioAPI = {
  getUpdateState: () => ipcRenderer.invoke("getUpdateState"),
  checkForUpdates: () => ipcRenderer.invoke("checkForUpdates"),
  installUpdate: () => ipcRenderer.invoke("installUpdate"),
  onUpdateState: (fn) => {
    const listener = (_e: Electron.IpcRendererEvent, state: UpdateState) => fn(state);
    ipcRenderer.on("update-state", listener);
    return () => ipcRenderer.removeListener("update-state", listener);
  },
  pickPdf: (folder, saved) => ipcRenderer.invoke("pickPdf", folder, saved),
  importPaths: (paths, folder, saved) =>
    ipcRenderer.invoke("importPaths", paths, folder, saved),
  filePath: (file) => webUtils.getPathForFile(file),
  listPapers: () => ipcRenderer.invoke("listPapers"),
  listFolders: () => ipcRenderer.invoke("listFolders"),
  createFolder: (parent, name) =>
    ipcRenderer.invoke("createFolder", parent, name),
  changeFolder: (folder, parent, name) =>
    ipcRenderer.invoke("changeFolder", folder, parent, name),
  removeFolder: (folder) => ipcRenderer.invoke("removeFolder", folder),
  removePaper: (id) => ipcRenderer.invoke("removePaper", id),
  readPdf: (id) => ipcRenderer.invoke("readPdf", id),
  updatePaper: (id, patch) => ipcRenderer.invoke("updatePaper", id, patch),
  savePages: (id, pages) => ipcRenderer.invoke("savePages", id, pages),
  savePageTiming: (id, page, timing) => ipcRenderer.invoke("savePageTiming",id,page,timing),
  loadPages: (id) => ipcRenderer.invoke("loadPages", id),
  getTranslationGuide: (id, glossary) => ipcRenderer.invoke("getTranslationGuide", id, glossary),
  translate: (req) => ipcRenderer.invoke("translate", req),
  translateVisuals: (req) => ipcRenderer.invoke("translateVisuals",req),
  cachedTranslations: (documentId, settings) =>
    ipcRenderer.invoke("cachedTranslations", documentId, settings),
  chat: (req) => ipcRenderer.invoke("chat", req),
  cancel: (id) => ipcRenderer.invoke("cancel", id),
  onStream: (fn) => {
    const listener = (_e: Electron.IpcRendererEvent, event: StreamEvent) =>
      fn(event);
    ipcRenderer.on("stream", listener);
    return () => ipcRenderer.removeListener("stream", listener);
  },
  onTranslation: (fn) => {
    const listener = (_e: Electron.IpcRendererEvent, event: TranslationEvent) => fn(event);
    ipcRenderer.on("translation", listener);
    return () => ipcRenderer.removeListener("translation", listener);
  },
  listNotes: (id) => ipcRenderer.invoke("listNotes", id),
  saveNote: (note) => ipcRenderer.invoke("saveNote", note),
  removeNote: (id) => ipcRenderer.invoke("removeNote", id),
  listChatSessions: (id) => ipcRenderer.invoke("listChatSessions", id),
  createChatSession: (id) => ipcRenderer.invoke("createChatSession", id),
  loadMessages: (id, sessionId) =>
    ipcRenderer.invoke("loadMessages", id, sessionId),
  saveMessages: (id, messages, sessionId) =>
    ipcRenderer.invoke("saveMessages", id, messages, sessionId),
  getSettings: () => ipcRenderer.invoke("getSettings"),
  saveSettings: (settings) => ipcRenderer.invoke("saveSettings", settings),
  getAuth: () => ipcRenderer.invoke("getAuth"),
  saveApiKey: (key) => ipcRenderer.invoke("saveApiKey", key),
  signIn: (id) => ipcRenderer.invoke("signIn", id),
  signOut: (id) => ipcRenderer.invoke("signOut", id),
  selectAccount: (id) => ipcRenderer.invoke("selectAccount", id),
  listModels: (provider) => ipcRenderer.invoke("listModels", provider),
};
contextBridge.exposeInMainWorld("folio", api);
