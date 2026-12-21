import { test, expect, _electron as electron } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID, createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
function makePdf(title = "A Research Paper") {
  const lines = Array.from(
    { length: 26 },
    (_, i) =>
      `0 -18 Td (Experiment ${i + 1} compares the new model with a baseline under controlled conditions.) Tj`,
  ).join(" ");
  const content = `BT /F1 18 Tf 60 740 Td (${title}) Tj 0 -30 Td /F1 12 Tf (This study examines a novel technique. The results are significant.) Tj 0 -18 Td (We analyze the results in Fig. 1. More work is needed.) Tj ${lines} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => String(n).padStart(10, "0") + " 00000 n \n")
    .join(
      "",
    )}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}
test("opens a PDF, renders mapped demo translation, chats and saves reading position", async () => {
  const dir = join(tmpdir(), `folio-test-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  const fixture = process.env.FOLIO_REAL_PDF || join(dir, "research.pdf");
  if (!process.env.FOLIO_REAL_PDF) await writeFile(fixture, makePdf());
  const application = await electron.launch({
    args: ["."],
    env: { ...process.env, FOLIO_TEST_DATA: dir },
  });
  try {
    const screen = await application.firstWindow();
    screen.on("console", (msg) => {
      if (msg.type() === "error") console.log(msg.text());
    });
    await expect(
      screen.getByRole("button", { name: "PDF 열기", exact: true }).last(),
    ).toBeVisible();
    await screen.evaluate(async (f) => {
      const settings = await window.folio.getSettings();
      await window.folio.saveSettings({ ...settings, autoTranslate: true });
      await window.folio.importPaths([f]);
    }, fixture);
    await screen.reload();
    await expect(
      screen.getByRole("button", { name: "새 논문 열기" }),
    ).toBeVisible();
    await expect(
      screen.locator(".topbar").getByText("개발용 데모"),
    ).toHaveCount(0);
    if (process.platform === "darwin") {
      await expect(screen.locator(".window-chrome")).toBeVisible();
      const chrome = await screen.locator(".window-chrome").boundingBox();
      const brand = await screen.locator(".brand").boundingBox();
      expect(brand!.y).toBeGreaterThanOrEqual(chrome!.y + chrome!.height);
    }
    const pinnedMenu = screen.getByRole("navigation", {
      name: "사이드바 메뉴",
    });
    await expect(pinnedMenu).toBeVisible();
    await expect(screen.locator(".tab.current")).toHaveCSS(
      "background-color",
      "rgb(243, 244, 245)",
    );
    await expect(screen.locator(".folio-sidebar .brand strong")).toHaveText(
      "StarLight",
    );
    await expect(screen.getByPlaceholder("논문 및 폴더 검색")).toBeHidden();
    await pinnedMenu
      .getByRole("button", { name: "라이브러리", exact: true })
      .click();
    await expect(screen.locator(".paper-list-row")).toHaveCount(1);
    await screen.locator(".paper-list-row > button").first().click();
    await expect(
      screen.locator('.pdf-page-slot[data-page="1"] .paper-canvas canvas'),
    ).toBeVisible();
    await expect(screen.locator(".translated-sentence").first()).toContainText(
      "[데모]",
      { timeout: 45000 },
    );
    await expect(
      screen.locator(".paper-canvas .textLayer span").first(),
    ).toBeVisible();
    await screen.getByRole("button", { name: "사이드바 접기" }).click();
    const rail = screen.getByRole("navigation", { name: "접힌 사이드바" });
    const flyout = screen.locator(".sidebar-flyout");
    await expect(rail).toBeVisible();
    await expect(rail.locator(".brand strong")).toBeHidden();
    await expect(flyout).toBeHidden();
    await screen.screenshot({ path: "test-results/sidebar-collapsed.png" });
    const readerWidth = await screen
      .locator(".reader")
      .evaluate((el) => el.clientWidth);
    await rail.getByRole("button", { name: "라이브러리", exact: true }).hover();
    await expect(rail).toHaveClass(/labels-visible/);
    await expect(rail.locator(".brand strong")).toBeVisible();
    for (const label of ["라이브러리", "페이지", "메모"])
      await expect(rail.getByText(label, { exact: true })).toBeVisible();
    await expect(flyout).toBeHidden();
    await expect(rail).toHaveCSS("width", "166px");
    await expect(
      rail.getByRole("separator", { name: "사이드바 너비 조절" }),
    ).toHaveCount(0);
    await screen.screenshot({ path: "test-results/sidebar-labels.png" });
    await rail.getByRole("button", { name: "라이브러리", exact: true }).click();
    await expect(flyout).toBeVisible();
    await expect(flyout.getByPlaceholder("논문 및 폴더 검색")).toBeVisible();
    await expect(flyout).toHaveCSS("opacity", "1");
    await expect(
      flyout.getByRole("separator", { name: "사이드바 너비 조절" }),
    ).toHaveCount(0);
    await screen.screenshot({ path: "test-results/sidebar-hover.png" });
    await flyout.getByPlaceholder("논문 및 폴더 검색").hover();
    await expect(flyout).toBeVisible();
    await expect
      .poll(() => screen.locator(".reader").evaluate((el) => el.clientWidth))
      .toBe(readerWidth);
    await flyout.getByRole("button", { name: "새 폴더", exact: true }).click();
    await expect(
      screen.getByRole("textbox", { name: "폴더 이름", exact: true }),
    ).toBeVisible();
    await screen
      .getByRole("textbox", { name: "폴더 이름", exact: true })
      .fill("Temporary");
    await screen.getByRole("button", { name: "취소", exact: true }).click();
    await rail.getByRole("button", { name: "페이지", exact: true }).hover();
    await expect(flyout.getByPlaceholder("논문 및 폴더 검색")).toBeVisible();
    await rail.getByRole("button", { name: "페이지", exact: true }).click();
    await expect(flyout.locator(".page-preview").first()).toBeVisible();
    await flyout
      .getByRole("button", { name: "사이드바 메뉴로 돌아가기" })
      .click();
    await expect(rail).toHaveClass(/labels-visible/);
    await expect(flyout).toBeHidden();
    await rail.getByRole("button", { name: "메모", exact: true }).click();
    await expect(flyout.getByRole("button", { name: "새 메모" })).toBeVisible();
    await screen.locator(".reader-toolbar").hover();
    await expect(flyout).toBeHidden();
    await rail.getByRole("button", { name: "라이브러리", exact: true }).hover();
    await expect(flyout).toBeHidden();
    await rail.getByRole("button", { name: "라이브러리", exact: true }).click();
    await flyout.getByRole("button", { name: "사이드바 고정" }).click();
    await expect(rail).toHaveCount(0);
    await expect(
      screen.getByRole("navigation", { name: "사이드바 메뉴" }),
    ).toBeVisible();
    await expect(screen.getByPlaceholder("논문 및 폴더 검색")).toBeHidden();
    await expect(
      screen.getByRole("button", { name: "사이드바 접기" }),
    ).toBeVisible();
    const pinnedHandle = screen.getByRole("separator", {
      name: "사이드바 너비 조절",
    });
    const pinnedHandleBox = (await pinnedHandle.boundingBox())!;
    await screen.mouse.move(pinnedHandleBox.x + 3, pinnedHandleBox.y + 120);
    await screen.mouse.down();
    await screen.mouse.move(pinnedHandleBox.x + 45, pinnedHandleBox.y + 120, {
      steps: 5,
    });
    await screen.mouse.up();
    await expect
      .poll(async () =>
        Math.abs(
          (await screen.locator(".folio-sidebar").boundingBox())!.width - 280,
        ),
      )
      .toBeLessThan(3);
    const expandedHandleBox = (await pinnedHandle.boundingBox())!;
    await screen.mouse.move(expandedHandleBox.x + 3, expandedHandleBox.y + 120);
    await screen.mouse.down();
    await screen.mouse.move(
      expandedHandleBox.x - 39,
      expandedHandleBox.y + 120,
      { steps: 5 },
    );
    await screen.mouse.up();
    await expect
      .poll(async () =>
        Math.abs(
          (await screen.locator(".folio-sidebar").boundingBox())!.width - 238,
        ),
      )
      .toBeLessThan(3);
    await expect(
      screen
        .locator(".toolbar-center")
        .getByRole("button", { name: "확대", exact: true }),
    ).toBeVisible();
    await expect(
      screen
        .locator(".toolbar-center")
        .getByRole("button", { name: "영역 질문" }),
    ).toBeVisible();
    const pageCount = await screen.locator(".pdf-page-slot").count();
    expect(pageCount).toBeGreaterThanOrEqual(2);
    await expect(screen.locator(".translated-paper")).toHaveCount(pageCount);
    await expect(screen.locator(".translated-paper").nth(1)).toBeAttached();
    const toolbarBox = await screen.locator(".reader-toolbar").boundingBox();
    const pageControlsBox = await screen
      .locator(".toolbar-center")
      .boundingBox();
    expect(
      Math.abs(
        toolbarBox!.x +
          toolbarBox!.width / 2 -
          pageControlsBox!.x -
          pageControlsBox!.width / 2,
      ),
    ).toBeLessThan(3);
    const firstCard = screen.locator('.reader-page-card[data-page="1"]');
    const firstRight = firstCard.locator(".translation-scroll");
    const outer = screen.locator(".pdf-scroll");
    // Each translation scroll surface is nested inside the same-height PDF card.
    const source = await firstCard.locator(".pdf-page-slot").boundingBox();
    const translated = await firstCard
      .locator(".page-translation-pane")
      .boundingBox();
    expect(Math.abs(source!.y - translated!.y)).toBeLessThan(2);
    expect(Math.abs(source!.height - translated!.height)).toBeLessThan(2);
    await expect
      .poll(() =>
        firstRight.evaluate((el) => el.scrollHeight - el.clientHeight),
      )
      .toBeGreaterThan(0);
    const rightBox = await firstRight.boundingBox();
    await screen.mouse.move(
      rightBox!.x + rightBox!.width / 2,
      rightBox!.y + Math.min(180, rightBox!.height / 3),
    );
    const outerTop = await outer.evaluate((el) => el.scrollTop);
    await screen.mouse.wheel(0, 150);
    await expect
      .poll(() => firstRight.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
    await expect
      .poll(() => outer.evaluate((el) => el.scrollTop))
      .toBe(outerTop);
    const innerOffset = await firstRight.evaluate((el) => el.scrollTop);
    const cardTop = await firstCard.evaluate(
      (el) => el.getBoundingClientRect().top,
    );
    await outer.evaluate((el) => {
      el.scrollTop = 160;
    });
    await expect
      .poll(() => firstCard.evaluate((el) => el.getBoundingClientRect().top))
      .toBeLessThan(cardTop);
    await expect
      .poll(() => firstRight.evaluate((el) => el.scrollTop))
      .toBe(innerOffset);
    await outer.evaluate((el) => {
      const next = el.querySelector('.reader-page-card[data-page="2"]')!;
      el.scrollTop +=
        next.getBoundingClientRect().top - el.getBoundingClientRect().top;
    });
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await outer.evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("1");
    await expect
      .poll(() => firstRight.evaluate((el) => el.scrollTop))
      .toBe(innerOffset);
    await firstRight.evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect.poll(() => firstRight.evaluate((el) => el.scrollTop)).toBe(0);
    await screen.screenshot({ path: "test-results/reader.png" });
    const firstSentence = screen.locator(".translated-sentence").first();
    await expect
      .poll(async () => {
        await screen.mouse.move(900, 120);
        const rect = await firstSentence.evaluate((element) => {
          const line = element.getClientRects()[0];
          return {
            x: line.x + Math.min(8, line.width / 2),
            y: line.y + line.height / 2,
          };
        });
        await screen.mouse.move(rect.x, rect.y);
        return screen.locator(".pdf-highlight.active").count();
      })
      .toBeGreaterThan(0);
    await firstSentence.click({ position: { x: 8, y: 8 } });
    await screen.getByRole("button", { name: "표시", exact: true }).click();
    await expect(screen.locator(".pdf-highlight").first()).toBeVisible();
    await screen.getByRole("button", { name: "페이지", exact: true }).click();
    await expect(screen.locator(".page-preview").first()).toBeVisible();
    await screen.locator(".page-preview").nth(1).click();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await screen.locator(".page-preview").first().click();
    await screen
      .getByRole("button", { name: "사이드바 메뉴로 돌아가기" })
      .click();
    await screen
      .getByRole("button", { name: "라이브러리", exact: true })
      .click();
    await expect(
      screen.getByRole("button", { name: "목차", exact: true }),
    ).toHaveCount(0);
    await screen.getByRole("button", { name: "새 폴더", exact: true }).click();
    await screen
      .getByRole("textbox", { name: "폴더 이름", exact: true })
      .fill("Research");
    await screen.getByRole("button", { name: "저장", exact: true }).click();
    await expect(
      screen.getByRole("button", { name: "Research", exact: true }),
    ).toBeVisible();
    await screen.getByRole("button", { name: "새 폴더", exact: true }).click();
    await screen
      .getByRole("textbox", { name: "폴더 이름", exact: true })
      .fill("Methods");
    await screen.getByRole("button", { name: "저장", exact: true }).click();
    await expect(
      screen.getByRole("button", { name: "Methods", exact: true }),
    ).toBeVisible();
    await screen.getByRole("button", { name: /^논문 관리 / }).click();
    await screen
      .getByRole("button", { name: "폴더 이동", exact: true })
      .click();
    await screen.getByLabel("이동할 폴더").selectOption("Research/Methods");
    await screen.getByRole("button", { name: "이동", exact: true }).click();
    await expect
      .poll(() =>
        screen.evaluate(
          async () => (await window.folio.listPapers())[0].folder,
        ),
      )
      .toBe("Research/Methods");
    await screen
      .locator(".paper-list-row")
      .dragTo(screen.locator(".library-root"));
    await expect
      .poll(() =>
        screen.evaluate(
          async () => (await window.folio.listPapers())[0].folder,
        ),
      )
      .toBe("");
    await screen
      .locator(".paper-list-row")
      .dragTo(
        screen.locator(".library-folder-row").filter({ hasText: "Methods" }),
      );
    await expect
      .poll(() =>
        screen.evaluate(
          async () => (await window.folio.listPapers())[0].folder,
        ),
      )
      .toBe("Research/Methods");
    await screen
      .getByRole("button", { name: "폴더 관리 Methods", exact: true })
      .click();
    await screen
      .getByRole("button", { name: "이름 변경", exact: true })
      .click();
    await screen
      .getByRole("textbox", { name: "폴더 이름", exact: true })
      .fill("Analysis");
    await screen.getByRole("button", { name: "저장", exact: true }).click();
    await expect
      .poll(() =>
        screen.evaluate(
          async () => (await window.folio.listPapers())[0].folder,
        ),
      )
      .toBe("Research/Analysis");
    await screen.getByRole("button", { name: "영역 질문" }).click();
    await expect(screen.getByRole("button", { name: "영역 질문" })).toHaveCSS(
      "background-color",
      "rgb(243, 244, 245)",
    );
    const canvasBox = await screen
      .locator('.pdf-page-slot[data-page="1"] .paper-canvas')
      .boundingBox();
    if (!canvasBox) throw new Error("No canvas");
    await screen.mouse.move(canvasBox.x + 45, canvasBox.y + 45);
    await screen.mouse.down();
    await screen.mouse.move(canvasBox.x + 125, canvasBox.y + 100, { steps: 4 });
    await screen.mouse.up();
    await expect(screen.locator(".attachment img")).toBeVisible();
    await screen.locator(".attachment button").click();
    await screen.getByRole("button", { name: "AI 패널 닫기" }).click();
    await screen.getByRole("button", { name: "다음 페이지" }).click();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await screen.getByRole("button", { name: "AI 질문", exact: true }).click();
    await expect(
      screen.getByRole("button", { name: "AI 질문", exact: true }),
    ).toHaveCSS("background-color", "rgb(243, 244, 245)");
    await screen
      .getByLabel("AI 질문", { exact: true })
      .fill("연구 결과를 설명해 주세요.");
    await screen.getByRole("button", { name: "질문 전송" }).click();
    await expect(screen.locator(".message.assistant")).toContainText(
      "개발용 답변",
      { timeout: 10000 },
    );
    await expect(screen.locator(".message.assistant")).toContainText(
      "근거 위치",
      { timeout: 10000 },
    );
    await expect(screen.locator(".message.user")).toContainText("p. 2");
    await screen.screenshot({ path: "test-results/chat.png" });
    await expect
      .poll(async () =>
        screen.evaluate(async () => {
          const rows = await window.folio.listPapers();
          return (await window.folio.loadMessages(rows[0].id)).length;
        }),
      )
      .toBe(2);
    await screen.reload();
    await screen
      .getByRole("button", { name: "라이브러리", exact: true })
      .click();
    await expect(
      screen.getByRole("button", { name: "Analysis", exact: true }),
    ).toBeVisible();
    await screen.locator(".paper-list-row > button").first().click();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await screen.getByRole("button", { name: "AI 질문", exact: true }).click();
    await expect(screen.locator(".message.assistant")).toContainText(
      "개발용 답변",
    );
    await screen
      .getByRole("button", { name: "폴더 관리 Analysis", exact: true })
      .click();
    await screen
      .getByRole("button", { name: "폴더 삭제", exact: true })
      .click();
    await screen.getByRole("button", { name: "삭제", exact: true }).click();
    await expect
      .poll(() =>
        screen.evaluate(
          async () => (await window.folio.listPapers())[0].folder,
        ),
      )
      .toBe("Research");
    await expect(
      screen.getByRole("button", { name: "Analysis", exact: true }),
    ).toHaveCount(0);
    await screen.getByRole("button", { name: /^논문 관리 / }).click();
    await screen
      .getByRole("button", { name: "이름 변경", exact: true })
      .click();
    await screen
      .getByRole("textbox", { name: "논문 이름", exact: true })
      .fill("Renamed paper");
    await screen.getByRole("button", { name: "저장", exact: true }).click();
    await expect(screen.locator(".paper-list-row")).toContainText(
      "Renamed paper",
    );
    await screen.getByRole("button", { name: /^논문 관리 / }).click();
    await screen
      .getByRole("button", { name: "논문 삭제", exact: true })
      .click();
    await screen.getByRole("button", { name: "삭제", exact: true }).click();
    await expect(screen.locator(".paper-list-row")).toHaveCount(0);
    await expect(
      screen.getByRole("button", { name: "Research", exact: true }),
    ).toBeVisible();
    const importRoot = join(dir, "Imported");
    await mkdir(join(importRoot, "Nested"), { recursive: true });
    await writeFile(join(importRoot, "Nested", "new.pdf"), makePdf());
    await screen.evaluate(async (root) => {
      await window.folio.importPaths([root], "Research");
    }, importRoot);
    await screen.reload();
    await screen
      .getByRole("button", { name: "라이브러리", exact: true })
      .click();
    await expect(
      screen.getByRole("button", { name: "Nested", exact: true }),
    ).toBeVisible();
    await expect(screen.locator(".paper-list-row")).toContainText("new");
    await screen.screenshot({ path: "test-results/library.png" });
  } finally {
    await application.close();
  }
});

test("shows translation actions for untranslated pages and starts a single or all-page translation", async () => {
  const dir = join(tmpdir(), `folio-manual-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  const fixture = join(dir, "manual.pdf");
  await writeFile(fixture, makePdf());
  const application = await electron.launch({
    args: ["."],
    env: { ...process.env, FOLIO_TEST_DATA: dir },
  });
  try {
    const screen = await application.firstWindow();
    await expect(
      screen.getByRole("button", { name: "PDF 열기", exact: true }).last(),
    ).toBeVisible();
    await screen.evaluate(async (path) => {
      const current = await window.folio.getSettings();
      await window.folio.saveSettings({ ...current, autoTranslate: false });
      await window.folio.importPaths([path]);
    }, fixture);
    await screen.reload();
    const rail = screen.locator(
      '.reader-page-card[data-page="1"] .translation-action-rail',
    );
    await expect(screen.locator(".translation-action-rail")).toHaveCount(2);
    await expect(
      rail.getByRole("button", { name: "페이지 번역", exact: true }),
    ).toBeVisible();
    await expect(
      rail.getByRole("button", { name: "모든 페이지 시작", exact: true }),
    ).toBeVisible();
    await expect(screen.locator(".original-panel .panel-header")).toHaveCount(
      0,
    );
    await expect(screen.locator(".translation-scroll")).toHaveCount(0);
    await expect(
      screen.locator('.pdf-page-slot[data-page="1"] canvas'),
    ).toBeVisible();
    await expect
      .poll(async () => {
        const page = (await screen
          .locator('.pdf-page-slot[data-page="1"]')
          .boundingBox())!;
        const reader = (await screen.locator(".pdf-scroll").boundingBox())!;
        return Math.abs(
          page.x + page.width / 2 - (reader.x + reader.width / 2),
        );
      })
      .toBeLessThan(10);
    const originalPage = (await screen
      .locator('.pdf-page-slot[data-page="1"]')
      .boundingBox())!;
    const readerBounds = (await screen.locator(".pdf-scroll").boundingBox())!;
    const railBounds = (await rail.boundingBox())!;
    expect(originalPage.width).toBeLessThan(readerBounds.width * 0.8);
    expect(railBounds.x - (originalPage.x + originalPage.width)).toBeLessThan(
      10,
    );
    expect(railBounds.x).toBeGreaterThanOrEqual(
      originalPage.x + originalPage.width,
    );
    await expect
      .poll(() => screen.locator(".pdf-scroll").evaluate((el) => el.scrollTop))
      .toBe(0);
    await screen.screenshot({ path: "test-results/translation-actions.png" });
    await screen.getByRole("button", { name: "다음 페이지" }).click();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await screen
      .locator('.reader-page-card[data-page="2"] .translation-action-rail')
      .getByRole("button", { name: "페이지 번역", exact: true })
      .click();
    await expect(
      screen
        .locator('.translated-paper[data-page="2"] .translated-sentence')
        .first(),
    ).toContainText("[데모]");
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await expect(
      screen.locator('.translated-paper[data-page="1"] .translated-sentence'),
    ).toHaveCount(0);
    await expect(
      screen.locator(".translation-panel .panel-header"),
    ).toHaveCount(0);
    await expect(screen.locator(".translated-top")).toHaveCount(0);
    await screen.getByRole("button", { name: "이전 페이지" }).click();
    await screen
      .locator('.translated-paper[data-page="1"]')
      .getByRole("button", { name: "모든 페이지 시작", exact: true })
      .click();
    await expect(
      screen
        .locator('.translated-paper[data-page="1"] .translated-sentence')
        .first(),
    ).toContainText("[데모]");
    await expect(
      screen
        .locator('.translated-paper[data-page="2"] .translated-sentence')
        .first(),
    ).toContainText("[데모]");
    await expect
      .poll(() =>
        screen.evaluate(
          async () => (await window.folio.getSettings()).autoTranslate,
        ),
      )
      .toBe(false);
  } finally {
    await application.close();
  }
});

test("opens saved papers from the plus menu and restores individual tabs", async () => {
  const dir = join(tmpdir(), `folio-tabs-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  const first = join(dir, "first-paper.pdf");
  const second = join(dir, "second-paper.pdf");
  await writeFile(first, makePdf("First Research Paper"));
  await writeFile(second, makePdf("Second Research Paper"));
  const application = await electron.launch({
    args: ["."],
    env: { ...process.env, FOLIO_TEST_DATA: dir },
  });
  try {
    const screen = await application.firstWindow();
    await expect(
      screen.getByRole("button", { name: "새 논문 열기" }),
    ).toBeVisible();
    await screen.evaluate(
      async (paths) => {
        const settings = await window.folio.getSettings();
        await window.folio.saveSettings({ ...settings, autoTranslate: true });
        await window.folio.createFolder("", "Research");
        await window.folio.importPaths([paths[0]]);
        await window.folio.importPaths([paths[1]], "Research");
      },
      [first, second],
    );
    await screen.reload();
    const plus = screen.getByRole("button", { name: "새 논문 열기" });
    const picker = screen.locator(".tab-picker");
    await plus.click();
    await expect(picker).toBeVisible();
    await expect(picker.getByRole("button", { name: "PDF 열기" })).toHaveCount(
      0,
    );
    await expect(picker.locator(".tab-picker-paper")).toHaveCount(2);
    await picker.getByRole("button", { name: "Research", exact: true }).click();
    await expect(picker.locator(".tab-picker-paper")).toHaveCount(1);
    await picker
      .getByRole("button", { name: "라이브러리", exact: true })
      .click();
    await picker.getByRole("button", { name: /first-paper/ }).click();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("1");
    await screen.getByRole("button", { name: "다음 페이지" }).click();
    await screen.getByRole("button", { name: "확대", exact: true }).click();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await expect(screen.locator(".zoom-label")).toHaveText("110%");
    await expect(screen.locator(".statusbar, .sidebar-footer")).toHaveCount(0);
    const translation = screen.locator(
      '.translation-scroll[data-page-number="2"]',
    );
    await expect(
      translation.locator(".translated-sentence").first(),
    ).toContainText("[데모]");
    await expect
      .poll(() =>
        translation.evaluate(
          (element) => element.scrollHeight - element.clientHeight,
        ),
      )
      .toBeGreaterThan(0);
    await translation.evaluate((element) => {
      element.scrollTop = 100;
    });
    const offset = await translation.evaluate((element) => element.scrollTop);
    expect(offset).toBeGreaterThan(0);
    await plus.click();
    await picker.getByLabel("라이브러리 논문 검색").fill("second");
    await expect(picker.locator(".tab-picker-paper")).toHaveCount(1);
    await picker.getByRole("button", { name: /second-paper/ }).click();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("1");
    await expect(screen.locator(".zoom-label")).toHaveText("100%");
    await expect(screen.locator(".top-tabs .tab")).toHaveCount(2);
    await screen
      .locator(".top-tabs .tab")
      .getByRole("button", { name: "first-paper", exact: true })
      .click();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await expect(screen.locator(".zoom-label")).toHaveText("110%");
    await expect
      .poll(() => translation.evaluate((element) => element.scrollTop))
      .toBe(offset);
    const openedTabs = screen.locator(".top-tabs .tab");
    const originalOrder = await openedTabs.allTextContents();
    const rightTab = (await openedTabs.last().boundingBox())!;
    await openedTabs.first().dragTo(openedTabs.last(), {
      sourcePosition: { x: 14, y: 17 },
      targetPosition: { x: rightTab.width - 4, y: 17 },
    });
    const reordered = [...originalOrder].reverse();
    await expect(openedTabs).toHaveText(reordered);
    await expect(screen.locator(".tab.current")).toContainText("first-paper");
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await expect(screen.locator(".zoom-label")).toHaveText("110%");
    await expect
      .poll(() => translation.evaluate((element) => element.scrollTop))
      .toBe(offset);
    const reorderedIds = await openedTabs.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-paper-tab")),
    );
    await expect
      .poll(() =>
        screen.evaluate(
          async () => (await window.folio.getSettings()).openTabs,
        ),
      )
      .toEqual(reorderedIds);
    await screen.reload();
    await expect(screen.locator(".top-tabs .tab")).toHaveCount(2);
    await expect(openedTabs).toHaveText(reordered);
    await expect(screen.locator(".tab.current")).toContainText("first-paper");
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await openedTabs.last().dragTo(openedTabs.first(), {
      sourcePosition: { x: 14, y: 17 },
      targetPosition: { x: 4, y: 17 },
    });
    await expect(openedTabs).toHaveText(originalOrder);
    await screen
      .locator(".tab.current")
      .getByRole("button", { name: "탭 닫기" })
      .click();
    await expect(screen.locator(".top-tabs .tab")).toHaveCount(1);
    await expect(screen.locator(".tab.current")).toContainText("second-paper");
  } finally {
    await application.close();
  }
});

test("saves and removes a paper from the library using the sidebar star", async () => {
  const dir = join(tmpdir(), `folio-save-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  const fixture = join(dir, "unsaved.pdf");
  await writeFile(fixture, makePdf("Unsaved Research Paper"));
  const application = await electron.launch({
    args: ["."],
    env: { ...process.env, FOLIO_TEST_DATA: dir },
  });
  try {
    const screen = await application.firstWindow();
    await expect(
      screen.getByRole("button", { name: "새 논문 열기" }),
    ).toBeVisible();
    const id = await screen.evaluate(async (path) => {
      const [paper] = await window.folio.importPaths([path], "", false);
      await window.folio.createFolder("", "Research");
      await window.folio.createFolder("Research", "Methods");
      await window.folio.saveNote({
        id: "saved-star-note",
        documentId: paper.id,
        page: 1,
        text: "Keep this note",
        color: "#f6d982",
        kind: "note",
      });
      return paper.id;
    }, fixture);
    await screen.reload();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("1");
    const save = screen.getByRole("button", {
      name: "라이브러리에 저장",
      exact: true,
    });
    const saved = screen.getByRole("button", { name: "저장됨", exact: true });
    const plus = screen.getByRole("button", { name: "새 논문 열기" });
    await expect(save).toBeEnabled();
    await plus.click();
    await expect(screen.locator(".tab-picker-paper")).toHaveCount(0);
    await screen
      .locator(".tab-picker")
      .getByRole("button", { name: "취소" })
      .click();
    await save.click();
    const destination = screen.getByRole("dialog", {
      name: "라이브러리에 저장",
    });
    await expect(destination).toBeVisible();
    const name = destination.getByLabel("저장할 이름");
    await expect(name).toHaveValue("unsaved");
    await name.fill(" ");
    await expect(
      destination.getByRole("button", { name: "저장 후 닫기" }),
    ).toBeDisabled();
    await name.fill("Renamed Research Paper");
    await expect(
      destination.getByRole("button", { name: "라이브러리", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await destination.getByRole("button", { name: "Research/Methods" }).click();
    await destination.getByRole("button", { name: "새 폴더" }).click();
    await destination.getByLabel("새 폴더 이름").fill("Experiments");
    await destination.getByRole("button", { name: "만들기" }).click();
    await expect(
      destination.getByRole("button", { name: "Research/Methods/Experiments" }),
    ).toHaveAttribute("aria-pressed", "true");
    await screen.screenshot({
      path: "test-results/library-save-destination.png",
    });
    await destination.getByRole("button", { name: "저장 후 닫기" }).click();
    await expect(saved).toBeEnabled();
    await expect(saved).toHaveAttribute("aria-pressed", "true");
    await expect(saved).toHaveText("저장됨");
    await plus.click();
    await expect(screen.locator(".tab-picker-paper")).toHaveCount(1);
    await expect(screen.locator(".tab-picker-paper")).toContainText(
      "Renamed Research Paper",
    );
    await expect(screen.locator(".tab-picker-paper")).toContainText(
      "Research/Methods/Experiments",
    );
    await screen
      .locator(".tab-picker")
      .getByRole("button", { name: "취소" })
      .click();
    await screen.reload();
    await expect(saved).toBeEnabled();
    await screen.getByRole("button", { name: "사이드바 접기" }).click();
    const rail = screen.getByRole("navigation", { name: "접힌 사이드바" });
    await rail.getByRole("button", { name: "저장됨" }).click();
    await expect(
      rail.getByRole("button", { name: "라이브러리에 저장" }),
    ).toBeEnabled();
    await expect(screen.locator(".tab.current")).toContainText(
      "Renamed Research Paper",
    );
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("1");
    await expect
      .poll(() =>
        screen.evaluate(async (paperId) => {
          const paper = (await window.folio.listPapers()).find(
            (item) => item.id === paperId,
          );
          return paper?.saved;
        }, id),
      )
      .toBe(false);
    await expect
      .poll(() =>
        screen.evaluate(
          async (paperId) => (await window.folio.listNotes(paperId)).length,
          id,
        ),
      )
      .toBe(1);
    await plus.click();
    await expect(screen.locator(".tab-picker-paper")).toHaveCount(0);
    await screen
      .locator(".tab-picker")
      .getByRole("button", { name: "취소" })
      .click();
    await rail.getByRole("button", { name: "라이브러리", exact: true }).click();
    await expect(screen.locator(".paper-list-row")).toHaveCount(0);
    await rail.getByRole("button", { name: "라이브러리에 저장" }).click();
    await destination
      .getByRole("button", { name: "라이브러리", exact: true })
      .click();
    await destination.getByRole("button", { name: "저장 후 닫기" }).click();
    await expect
      .poll(() =>
        screen.evaluate(async (paperId) => {
          const paper = (await window.folio.listPapers()).find(
            (item) => item.id === paperId,
          );
          return {
            saved: paper?.saved,
            folder: paper?.folder,
            title: paper?.title,
          };
        }, id),
      )
      .toEqual({ saved: true, folder: "", title: "Renamed Research Paper" });
    await screen.getByRole("button", { name: "AI 질문", exact: true }).click();
    const chat = screen.locator(".chat-panel");
    const chatGrip = screen.getByRole("separator", {
      name: "AI 질문 너비 조절",
    });
    const startWidth = (await chat.boundingBox())!.width;
    const grip = (await chatGrip.boundingBox())!;
    await screen.mouse.move(grip.x + 4, grip.y + grip.height / 2);
    await screen.mouse.down();
    await screen.mouse.move(grip.x - 76, grip.y + grip.height / 2, {
      steps: 5,
    });
    await screen.mouse.up();
    await expect
      .poll(async () =>
        Math.abs((await chat.boundingBox())!.width - startWidth - 80),
      )
      .toBeLessThan(3);
    const expanded = (await chatGrip.boundingBox())!;
    await screen.mouse.move(expanded.x + 4, expanded.y + expanded.height / 2);
    await screen.mouse.down();
    await screen.mouse.move(expanded.x + 44, expanded.y + expanded.height / 2, {
      steps: 5,
    });
    await screen.mouse.up();
    await expect
      .poll(async () =>
        Math.abs((await chat.boundingBox())!.width - startWidth - 40),
      )
      .toBeLessThan(3);
    await expect
      .poll(() =>
        screen.evaluate(
          async () => (await window.folio.getSettings()).chatWidth,
        ),
      )
      .toBe(startWidth + 40);
    await screen.reload();
    await screen.getByRole("button", { name: "AI 질문", exact: true }).click();
    await expect(chat).toHaveCSS("width", `${startWidth + 40}px`);
  } finally {
    await application.close();
  }
});

test("keeps separate AI chat sessions per paper and restores legacy conversations", async () => {
  const dir = join(tmpdir(), `starlight-chats-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  const first = join(dir, "legacy-paper.pdf");
  const second = join(dir, "other-paper.pdf");
  const firstBytes = makePdf("Legacy Research Paper");
  const secondBytes = makePdf("Other Research Paper");
  await writeFile(first, firstBytes);
  await writeFile(second, secondBytes);
  const firstId = createHash("sha256").update(firstBytes).digest("hex");
  const secondId = createHash("sha256").update(secondBytes).digest("hex");
  const legacy = new DatabaseSync(join(dir, "folio.sqlite"));
  legacy.exec(
    "CREATE TABLE papers (id TEXT PRIMARY KEY, title TEXT NOT NULL, path TEXT NOT NULL, folder TEXT NOT NULL DEFAULT '', pages INTEGER NOT NULL DEFAULT 0, lastPage INTEGER NOT NULL DEFAULT 1, updatedAt INTEGER NOT NULL); CREATE TABLE messages (documentId TEXT PRIMARY KEY, data TEXT NOT NULL);",
  );
  const insert = legacy.prepare(
    "INSERT INTO papers VALUES (?, ?, ?, '', 2, 1, ?)",
  );
  insert.run(secondId, "other-paper", second, 10);
  insert.run(firstId, "legacy-paper", first, 20);
  legacy.prepare("INSERT INTO messages VALUES (?, ?)").run(
    firstId,
    JSON.stringify([
      { role: "user", content: "Legacy question" },
      { role: "assistant", content: "Legacy answer" },
    ]),
  );
  legacy.close();
  const application = await electron.launch({
    args: ["."],
    env: { ...process.env, FOLIO_TEST_DATA: dir },
  });
  try {
    const screen = await application.firstWindow();
    await expect(screen.locator(".tab.current")).toContainText("legacy-paper");
    await screen.getByRole("button", { name: "AI 질문", exact: true }).click();
    await expect(screen.locator(".message.assistant")).toContainText(
      "Legacy answer",
    );
    await screen
      .getByRole("button", { name: "대화 목록", exact: true })
      .click();
    await expect(screen.locator(".chat-session-row")).toHaveCount(1);
    await screen.getByRole("button", { name: "새 대화", exact: true }).click();
    await expect(screen.locator(".message")).toHaveCount(0);
    await screen
      .getByLabel("AI 질문", { exact: true })
      .fill("Second session question");
    await screen.getByRole("button", { name: "질문 전송" }).click();
    await expect(screen.locator(".message.assistant")).toContainText(
      "개발용 답변",
    );
    await expect
      .poll(() =>
        screen.evaluate(
          async (id) => (await window.folio.listChatSessions(id)).length,
          firstId,
        ),
      )
      .toBe(2);
    await screen
      .getByRole("button", { name: "대화 목록", exact: true })
      .click();
    await expect(screen.locator(".chat-session-row")).toHaveCount(2);
    await screen
      .getByRole("button", { name: "Legacy question", exact: true })
      .click();
    await expect(screen.locator(".message.assistant")).toContainText(
      "Legacy answer",
    );
    await expect(screen.locator(".message.user")).toHaveText(/Legacy question/);
    await screen
      .getByLabel("AI 질문", { exact: true })
      .fill("Follow-up question");
    await screen.getByRole("button", { name: "질문 전송" }).click();
    await expect
      .poll(() =>
        screen.evaluate(async (id) => {
          const sessions = await window.folio.listChatSessions(id);
          const original = sessions.find(
            (session) => session.title === "Legacy question",
          );
          return original
            ? (await window.folio.loadMessages(id, original.id)).length
            : 0;
        }, firstId),
      )
      .toBe(4);
    await screen.getByRole("button", { name: "새 논문 열기" }).click();
    await screen
      .getByRole("dialog", { name: "라이브러리에서 논문 열기" })
      .getByRole("button", { name: /other-paper/ })
      .click();
    await screen.getByRole("button", { name: "AI 질문", exact: true }).click();
    await screen
      .getByRole("button", { name: "대화 목록", exact: true })
      .click();
    await expect(screen.locator(".chat-session-row")).toHaveCount(0);
    await screen
      .locator(".top-tabs .tab")
      .getByRole("button", { name: "legacy-paper", exact: true })
      .click();
    await expect(screen.locator(".message.user")).toHaveCount(2);
    await screen.reload();
    await screen.getByRole("button", { name: "AI 질문", exact: true }).click();
    await screen
      .getByRole("button", { name: "대화 목록", exact: true })
      .click();
    await expect(screen.locator(".chat-session-row")).toHaveCount(2);
    await screen
      .getByRole("button", { name: "Second session question", exact: true })
      .click();
    await expect(screen.locator(".message.user")).toHaveText(
      /Second session question/,
    );
  } finally {
    await application.close();
  }
});
