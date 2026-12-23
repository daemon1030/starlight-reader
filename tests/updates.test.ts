import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  app: { isPackaged: true, getVersion: () => "0.1.0", once: vi.fn() },
  dialog: { showMessageBox: vi.fn() },
}));
vi.mock("electron-updater", async () => {
  const { EventEmitter } = await import("node:events");
  return { autoUpdater: Object.assign(new EventEmitter(), {
    checkForUpdates: vi.fn(), quitAndInstall: vi.fn(),
    autoDownload: false, autoInstallOnAppQuit: true,
    allowPrerelease: true, allowDowngrade: true,
  }) };
});
import { app, dialog, type BrowserWindow } from "electron";
import { autoUpdater } from "electron-updater";
import { setupUpdates } from "../src/main/updates";

describe("release updates", () => {
  const updater = autoUpdater as typeof autoUpdater & EventEmitter;
  const send = vi.fn();
  const window = { isDestroyed: () => false, webContents: { send } } as unknown as BrowserWindow;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    updater.removeAllListeners();
    Object.assign(app, { isPackaged: true });
    vi.mocked(autoUpdater.checkForUpdates).mockResolvedValue(null);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

  it("never checks or installs in development", async () => {
    Object.assign(app, { isPackaged: false });
    const updates = setupUpdates(() => window);
    await updates.check();
    await updates.install();
    await vi.advanceTimersByTimeAsync(7 * 60 * 60 * 1000);
    expect(updates.getState().status).toBe("disabled");
    expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
  });

  it("checks at startup and periodically, but not during downloads or when ready", async () => {
    const updates = setupUpdates(() => window);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(6 * 60 * 60 * 1000);
    expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2);
    updater.emit("update-available", { version: "0.2.0" });
    await updates.check();
    updater.emit("download-progress", { percent: 45.6 });
    expect(updates.getState()).toMatchObject({ status: "downloading", percent: 46 });
    updater.emit("update-downloaded", { version: "0.2.0" });
    await updates.check();
    expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith("update-state", expect.objectContaining({ status: "ready", version: "0.2.0" }));
    expect(autoUpdater.autoInstallOnAppQuit).toBe(false);
    expect(autoUpdater.autoDownload).toBe(true);
    expect(autoUpdater.allowPrerelease).toBe(false);
    expect(autoUpdater.allowDowngrade).toBe(false);
  });

  it("requires a downloaded update and confirmation before restarting", async () => {
    const updates = setupUpdates(() => window);
    await updates.install();
    expect(dialog.showMessageBox).not.toHaveBeenCalled();
    updater.emit("update-downloaded", { version: "0.2.0" });
    vi.mocked(dialog.showMessageBox).mockResolvedValue({ response: 0, checkboxChecked: false });
    await updates.install();
    expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
    vi.mocked(dialog.showMessageBox).mockResolvedValue({ response: 1, checkboxChecked: false });
    await updates.install();
    expect(autoUpdater.quitAndInstall).toHaveBeenCalledWith(false, true);
  });

  it("recovers from network failure and prevents overlapping checks", async () => {
    const updates = setupUpdates(() => window);
    vi.mocked(autoUpdater.checkForUpdates).mockRejectedValueOnce(new Error("offline"));
    await expect(updates.check()).resolves.toMatchObject({ status: "error" });
    let finish!: (value: null) => void;
    vi.mocked(autoUpdater.checkForUpdates).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = updates.check();
    await updates.check();
    expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2);
    updater.emit("update-not-available");
    finish(null);
    await pending;
    expect(updates.getState().status).toBe("up-to-date");
  });

  it("handles a download that rejects after the version check resolves", async () => {
    const updates = setupUpdates(() => window);
    let reject!: (error: Error) => void;
    const downloadPromise = new Promise<string[]>((_resolve, fail) => { reject = fail; });
    const updateInfo = { version: "0.2.0", files: [], releaseDate: "2026-12-23", path: "setup.exe", sha512: "test" };
    vi.mocked(autoUpdater.checkForUpdates).mockResolvedValueOnce({
      isUpdateAvailable: true,
      updateInfo,
      versionInfo: updateInfo,
      downloadPromise,
    });
    await updates.check();
    reject(new Error("download interrupted"));
    await Promise.resolve();
    expect(updates.getState().status).toBe("error");
    expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
  });
});
