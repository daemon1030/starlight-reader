import { test, expect, _electron as electron } from "@playwright/test";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("shows update settings and a restart banner when a download completes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "starlight-updates-"));
  const application = await electron.launch({ args: ["."], env: { ...process.env, FOLIO_TEST_DATA: dir } });
  try {
    const screen = await application.firstWindow();
    await screen.getByRole("button", { name: "환경 설정", exact: true }).click();
    const settings = screen.locator(".app-updates");
    await expect(settings).toContainText("자동 업데이트는 설치된 Windows·macOS 앱에서 사용할 수 있습니다.");
    await expect(settings.getByRole("button", { name: "업데이트 확인", exact: true })).toBeDisabled();
    await expect(screen.locator(".update-banner")).toHaveCount(0);
    // Exercise the actual preload subscription without downloading or installing anything.
    await application.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].webContents.send("update-state", {
        status: "downloading", currentVersion: "0.1.0", version: "0.2.0", percent: 42,
      });
    });
    await expect(settings).toContainText("0.2.0 다운로드 중 · 42%");
    await expect(screen.locator(".update-banner")).toHaveCount(0);
    await application.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].webContents.send("update-state", {
        status: "ready", currentVersion: "0.1.0", version: "0.2.0", percent: 100,
      });
    });
    await expect(settings.getByRole("button", { name: "재시작하고 업데이트" })).toBeEnabled();
    await expect(screen.locator(".update-banner")).toContainText("0.2.0 업데이트 준비 완료");
    await screen.getByRole("button", { name: "완료", exact: true }).click();
    await expect(screen.locator(".update-banner").getByRole("button", { name: "재시작하고 업데이트" })).toBeVisible();
  } finally {
    await application.close();
  }
});
