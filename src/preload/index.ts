import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { FolioAPI, StreamEvent } from "../shared/types";
const api: FolioAPI = {
  pickPdf: () => ipcRenderer.invoke("pickPdf"),
  importPaths: (paths) => ipcRenderer.invoke("importPaths", paths),
  filePath: (file) => webUtils.getPathForFile(file),
  listPapers: () => ipcRenderer.invoke("listPapers"),
  readPdf: (id) => ipcRenderer.invoke("readPdf", id),
  updatePaper: (id, patch) => ipcRenderer.invoke("updatePaper", id, patch),
  savePages: (id, pages) => ipcRenderer.invoke("savePages", id, pages),
  loadPages: (id) => ipcRenderer.invoke("loadPages", id),
  translate: (req) => ipcRenderer.invoke("translate", req),
  chat: (req) => ipcRenderer.invoke("chat", req),
  cancel: (id) => ipcRenderer.invoke("cancel", id),
  onStream: (fn) => {
    const listener = (_e: Electron.IpcRendererEvent, event: StreamEvent) =>
      fn(event);
    ipcRenderer.on("stream", listener);
    return () => ipcRenderer.removeListener("stream", listener);
  },
  listNotes: (id) => ipcRenderer.invoke("listNotes", id),
  saveNote: (note) => ipcRenderer.invoke("saveNote", note),
  removeNote: (id) => ipcRenderer.invoke("removeNote", id),
  loadMessages: (id) => ipcRenderer.invoke("loadMessages", id),
  saveMessages: (id, messages) =>
    ipcRenderer.invoke("saveMessages", id, messages),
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
