import { app, dialog, type BrowserWindow } from "electron";
import { autoUpdater } from "electron-updater";
import type { UpdateState } from "../shared/types";

const interval = 6 * 60 * 60 * 1000;

export function setupUpdates(getWindow: () => BrowserWindow | null) {
  const enabled = app.isPackaged && ["win32", "darwin"].includes(process.platform);
  let state: UpdateState = {
    status: enabled ? "idle" : "disabled",
    currentVersion: app.getVersion(),
  };
  let checking = false;
  let installing = false;
  const setState = (patch: Partial<UpdateState>) => {
    state = { ...state, ...patch };
    const window = getWindow();
    if (window && !window.isDestroyed()) window.webContents.send("update-state", state);
  };
  const fail = (error: unknown) => {
    console.error("App update failed:", error);
    setState({ status: "error", percent: undefined });
  };

  if (enabled) {
    autoUpdater.autoDownload = true;
    // Only install after the user explicitly chooses to restart.
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;
    autoUpdater.on("checking-for-update", () =>
      setState({ status: "checking", version: undefined, percent: undefined }));
    autoUpdater.on("update-available", (info) =>
      setState({ status: "downloading", version: info.version, percent: 0 }));
    autoUpdater.on("update-not-available", () => setState({ status: "up-to-date" }));
    autoUpdater.on("download-progress", (progress) =>
      setState({ status: "downloading", percent: Math.round(progress.percent) }));
    autoUpdater.on("update-downloaded", (info) =>
      setState({ status: "ready", version: info.version, percent: 100 }));
    autoUpdater.on("error", fail);
  }

  async function check() {
    if (!enabled || checking || ["downloading", "ready"].includes(state.status)) return state;
    checking = true;
    try {
      const result = await autoUpdater.checkForUpdates();
      // checkForUpdates resolves before the automatic download finishes.
      void result?.downloadPromise?.catch(fail);
    } catch (error) {
      fail(error);
    } finally {
      checking = false;
    }
    return state;
  }

  async function install() {
    if (!enabled || state.status !== "ready" || installing) return;
    const window = getWindow();
    if (!window || window.isDestroyed()) return;
    installing = true;
    try {
      const result = await dialog.showMessageBox(window, {
        type: "question",
        title: "StarLight 업데이트",
        message: `StarLight ${state.version} 업데이트를 적용할까요?`,
        detail: "앱이 종료되고 다시 실행됩니다. 진행 중인 번역과 AI 답변은 중단되므로 작업을 마친 뒤 재시작하세요.",
        buttons: ["나중에", "재시작하고 업데이트"],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (result.response === 1) autoUpdater.quitAndInstall(false, true);
    } catch (error) {
      fail(error);
    } finally {
      installing = false;
    }
  }

  if (enabled) {
    // Give the first window time to load. Reopening a macOS window reads current state via IPC.
    const startup = setTimeout(() => void check(), 10_000);
    const periodic = setInterval(() => void check(), interval);
    startup.unref();
    periodic.unref();
    app.once("before-quit", () => {
      clearTimeout(startup);
      clearInterval(periodic);
    });
  }
  return { getState: () => state, check, install };
}
