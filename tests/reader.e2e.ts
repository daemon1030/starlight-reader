import { test, expect, _electron as electron } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
function makePdf() {
  const content =
    "BT /F1 18 Tf 60 740 Td (A Research Paper) Tj 0 -30 Td /F1 12 Tf (This study examines a novel technique. The results are significant.) Tj 0 -18 Td (We analyze the results in Fig. 1. More work is needed.) Tj ET";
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
      await window.folio.importPaths([f]);
    }, fixture);
    await screen.reload();
    await expect(screen.locator(".paper-list-row")).toHaveCount(1);
    await screen.locator(".paper-list-row > button").first().click();
    await expect(screen.locator(".paper-canvas canvas")).toBeVisible();
    await expect(screen.locator(".translated-sentence").first()).toContainText(
      "[데모]",
      { timeout: 45000 },
    );
    await expect(
      screen.locator(".paper-canvas .textLayer span").first(),
    ).toBeVisible();
    await screen.screenshot({ path: "test-results/reader.png" });
    await screen.locator(".translated-sentence").first().hover();
    await expect(screen.locator(".pdf-highlight.active").first()).toBeVisible();
    await screen.locator(".translated-sentence").first().click();
    await screen.getByRole("button", { name: "표시", exact: true }).click();
    await expect(screen.locator(".pdf-highlight").first()).toBeVisible();
    await screen.getByRole("button", { name: "페이지", exact: true }).click();
    await expect(screen.locator(".page-preview").first()).toBeVisible();
    await screen.locator(".page-preview").nth(1).click();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await screen.locator(".page-preview").first().click();
    await screen.getByRole("button", { name: "보관함", exact: true }).click();
    await screen.locator(".paper-list-row").hover();
    await screen.getByRole("button", { name: "폴더 이동" }).click();
    await screen
      .getByRole("textbox", { name: "폴더 이름 (빈 이름은 보관함)" })
      .fill("Research");
    await screen.getByRole("button", { name: "저장", exact: true }).click();
    await expect(screen.locator(".folder-title")).toContainText("Research");
    await screen.getByRole("button", { name: "영역 질문" }).click();
    const canvasBox = await screen.locator(".paper-canvas").boundingBox();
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
    await screen.locator(".paper-list-row > button").first().click();
    await expect(screen.getByLabel("페이지 번호")).toHaveValue("2");
    await screen.getByRole("button", { name: "AI 질문", exact: true }).click();
    await expect(screen.locator(".message.assistant")).toContainText(
      "개발용 답변",
    );
  } finally {
    await application.close();
  }
});
