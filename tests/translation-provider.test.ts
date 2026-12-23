import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { TranslateRequest, Translation, VisualRequest } from "../src/shared/types";
import { defaultSettings, PAGE_EXTRACTION_VERSION } from "../src/shared/types";

vi.mock("../src/main/auth", () => ({ apiKey: vi.fn(() => "test"), oauthToken: vi.fn(async () => "test") }));
vi.mock("../src/main/database", () => ({
  getPaper: vi.fn(), loadPages: vi.fn(), loadTranslation: vi.fn(), saveTranslation: vi.fn(),
  loadAppliedTranslation: vi.fn(), saveAppliedTranslation: vi.fn(),
  loadTranslationGuide: vi.fn(), saveTranslationGuide: vi.fn(), loadPageLayout: vi.fn(), savePageLayout: vi.fn(),
  loadVisualResult: vi.fn(), saveVisualResult: vi.fn(),
}));
import { cachedTranslations, cancel, chat, translate, translateVisuals } from "../src/main/providers";
import { apiKey, oauthToken } from "../src/main/auth";
import { loadPages, loadTranslation, saveTranslation, loadAppliedTranslation, saveAppliedTranslation, loadTranslationGuide, loadVisualResult, saveVisualResult } from "../src/main/database";

beforeEach(() => {
  vi.mocked(apiKey).mockReturnValue("test");
  vi.mocked(oauthToken).mockResolvedValue("test");
  vi.mocked(loadTranslationGuide).mockReturnValue({ summary: "Test", terms: [], preserve: [] });
});

afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

const request: TranslateRequest = {
  requestId: "stream-test",
  paper: { id: "paper", title: "Test", path: "", folder: "", pages: 1, lastPage: 1, updatedAt: 0, saved: false },
  page: { page: 1, text: "First. Second.", sentences: ["one", "two"].map((id) => ({
    id, documentId: "paper", paragraphId: "p", originalText: id, regions: [],
  })) },
  previous: "", next: "", abstract: "",
  settings: { ...defaultSettings, provider: "openai", model: "test" },
};

function response() {
  let controller: ReadableStreamDefaultController<Uint8Array>;
  let closed = false;
  const cancelled = vi.fn(() => { closed = true; });
  const body = new ReadableStream<Uint8Array>({ start(c) { controller = c; }, cancel: cancelled });
  const send = (event: unknown) => { if (!closed) controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`)); };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body)));
  return {
    delta: (delta: string) => send({ type: "response.output_text.delta", delta }),
    finish: () => { if (!closed) { send({ type: "response.completed" }); controller.close(); closed = true; } },
    fail: () => controller.error(new Error("connection lost")),
    cancelled,
  };
}

it("delivers partial results before completion and only caches a complete page", async () => {
  const server = response();
  const sentences: Translation[] = [];
  const pending = translate(request, (sentence) => sentences.push(sentence));
  server.delta('{"translations":[{"id":"unknown","text":"skip"},{"id":"one","text":"첫 문장"},');
  await vi.waitFor(() => expect(sentences).toEqual([{ id: "one", text: "첫 문장" }]));
  expect(saveTranslation).not.toHaveBeenCalled();
  server.delta('{"id":"two","text":"둘째 문장"}]}');
  server.finish();
  expect(await pending).toEqual([{ id: "one", text: "첫 문장" }, { id: "two", text: "둘째 문장" }]);
  expect(saveTranslation).toHaveBeenCalledTimes(1);
});

it("finishes when the completion event arrives even if the HTTP stream remains open", async () => {
  let source!: ReadableStreamDefaultController<Uint8Array>;
  const cancelled = vi.fn();
  const body = new ReadableStream<Uint8Array>({ start(c) { source = c; }, cancel: cancelled });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body)));
  let result: Translation[] | undefined;
  const pending = translate(request).then(value => { result = value; return value; });
  source.enqueue(new TextEncoder().encode(
    `data: ${JSON.stringify({ type: "response.output_text.delta", delta: '{"translations":[{"id":"s0","text":"첫 문장"},{"id":"s1","text":"둘째 문장"}]}' })}\n\n` +
    'data: {"type":"response.completed"}\n\n',
  ));
  try {
    await vi.waitFor(() => expect(result).toHaveLength(2), { timeout: 300 });
    expect(cancelled).toHaveBeenCalled();
  } finally {
    if (!cancelled.mock.calls.length) source.close();
    await pending;
  }
});

it("times out during authentication before any response request is sent", async () => {
  const timeout = new AbortController();
  const timer = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
  let releaseAuth!: (token: string) => void;
  vi.mocked(oauthToken).mockImplementationOnce(() => new Promise(resolve => { releaseAuth = resolve; }));
  const fetch = vi.fn(async () => new Response('data: {"type":"response.completed"}\n\n'));
  vi.stubGlobal("fetch", fetch);
  let error: Error | undefined;
  const pending = translate({ ...request, settings: { ...request.settings, provider: "chatgpt" } }).catch(reason => { error = reason; });
  try {
    await vi.waitFor(() => expect(oauthToken).toHaveBeenCalled());
    timeout.abort(new DOMException("Timed out", "TimeoutError"));
    await vi.waitFor(() => expect(error?.message).toContain("3분"), { timeout: 300 });
    expect(fetch).not.toHaveBeenCalled();
    expect(saveTranslation).not.toHaveBeenCalled();
  } finally {
    releaseAuth("test");
    await pending;
    timer.mockRestore();
  }
});

it("does not cache partial output when the stream fails", async () => {
  const server = response();
  const sentences: Translation[] = [];
  const pending = translate(request, (sentence) => sentences.push(sentence));
  const failed = expect(pending).rejects.toThrow("connection lost");
  server.delta('{"translations":[{"id":"one","text":"첫 문장"},');
  await vi.waitFor(() => expect(sentences).toHaveLength(1));
  server.fail();
  await failed;
  expect(saveTranslation).not.toHaveBeenCalled();
});

it("ignores late sentences after cancellation", async () => {
  const server = response();
  const sentences: Translation[] = [];
  const pending = translate(request, (sentence) => sentences.push(sentence));
  server.delta('{"translations":[{"id":"one","text":"첫 문장"},');
  await vi.waitFor(() => expect(sentences).toHaveLength(1));
  cancel(request.requestId);
  const cancelled = expect(pending).rejects.toThrow();
  server.delta('{"id":"two","text":"둘째 문장"}]}');
  server.finish();
  await cancelled;
  expect(server.cancelled).toHaveBeenCalled();
  expect(sentences).toHaveLength(1);
  expect(saveTranslation).not.toHaveBeenCalled();
});

it("reuses a saved page without calling the AI again", async () => {
  const cached = [{ id: "one", text: "첫 문장" }, { id: "two", text: "둘째 문장" }];
  vi.mocked(loadTranslation).mockReturnValueOnce(cached);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const progress=vi.fn();
  expect(await translate(request,undefined,progress)).toEqual(cached);
  expect(progress).toHaveBeenCalledWith({bodyCached:true});
  expect(fetch).not.toHaveBeenCalled();
  expect(saveTranslation).not.toHaveBeenCalled();
});
it("ends a stalled model request without replacing saved translations", async () => {
  const timeout = new AbortController();
  const timer = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
  const fetch = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
  }));
  vi.stubGlobal("fetch", fetch);
  try {
    const pending = translate(request);
    const failed = expect(pending).rejects.toThrow("3분");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    timeout.abort(new DOMException("Timed out", "TimeoutError"));
    await failed;
    expect(saveTranslation).not.toHaveBeenCalled();
  } finally { timer.mockRestore(); }
});

it("does not restore translations based on obsolete PDF extraction", () => {
  vi.mocked(loadPages).mockReturnValueOnce([request.page]);
  expect(cachedTranslations(request.paper.id, request.settings)).toEqual({});
  expect(loadTranslation).not.toHaveBeenCalled();
  vi.mocked(loadPages).mockReturnValueOnce([{ ...request.page, extractionVersion: PAGE_EXTRACTION_VERSION }]);
  const cached = [{ id: "one", text: "저장된 번역" }];
  vi.mocked(loadTranslation).mockReturnValueOnce(cached);
  expect(cachedTranslations(request.paper.id, request.settings)).toEqual({ 1: cached });
});

it("keeps the applied translation when the selected model changes", async () => {
  const applied = [{ id: "one", text: "이전에 적용한 번역" }];
  vi.mocked(loadAppliedTranslation).mockReturnValue(applied);
  vi.mocked(loadPages).mockReturnValue([{ ...request.page, extractionVersion: PAGE_EXTRACTION_VERSION }]);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const settings = { ...request.settings, model: "different-model" };
  expect(cachedTranslations(request.paper.id, settings)).toEqual({ 1: applied });
  expect(await translate({ ...request, settings })).toEqual(applied);
  expect(fetch).not.toHaveBeenCalled();
  expect(loadTranslation).not.toHaveBeenCalled();
});

it("bypasses both caches on retranslation and applies only a completed result", async () => {
  const applied = [{ id: "one", text: "기존 번역" }];
  vi.mocked(loadAppliedTranslation).mockReturnValue(applied);
  vi.mocked(loadTranslation).mockReturnValue(applied);
  const server = response();
  const pending = translate({ ...request, force: true, settings: { ...request.settings, model: "new-model" } });
  server.delta('{"translations":[{"id":"one","text":"새 번역 1"},{"id":"two","text":"새 번역 2"}]}');
  server.finish();
  const translated = await pending;
  expect(loadAppliedTranslation).not.toHaveBeenCalled();
  expect(loadTranslation).not.toHaveBeenCalled();
  expect(vi.mocked(fetch).mock.calls[0][1]?.body).toContain('"model":"new-model"');
  expect(saveTranslation).toHaveBeenCalledWith(expect.any(String), translated, expect.any(String));
});

it("leaves the applied translation untouched if retranslation fails", async () => {
  vi.mocked(loadAppliedTranslation).mockReturnValue([{ id: "one", text: "기존 번역" }]);
  const server = response();
  const pending = translate({ ...request, force: true });
  const failed = expect(pending).rejects.toThrow("connection lost");
  server.fail();
  await failed;
  expect(saveTranslation).not.toHaveBeenCalled();
  expect(saveAppliedTranslation).not.toHaveBeenCalled();
});

it("uses the translation model even when a different chat model is configured", async () => {
  const server = response();
  const pending = translate({ ...request, force: true, settings: {
    ...request.settings, model: "gpt-6.1-terra", chatModel: "gpt-6.2-sol",
  } });
  server.delta('{"translations":[{"id":"one","text":"첫 문장"},{"id":"two","text":"둘째 문장"}]}');
  server.finish();
  await pending;
  const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
  expect(body.model).toBe("gpt-6.1-terra");
});

it("uses the independent chat model for paper questions", async () => {
  const server = response();
  const delta = vi.fn();
  const pending = chat({
    requestId: "chat-model-test", paper: request.paper,
    messages: [{ role: "user", content: "논문을 설명해줘" }], context: "Test paper",
    settings: { ...request.settings, model: "gpt-6.1-terra", chatModel: "gpt-6.2-sol" },
  }, delta);
  server.delta("논문 답변");
  server.finish();
  await pending;
  expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)).model).toBe("gpt-6.2-sol");
  expect(delta).toHaveBeenCalledWith("논문 답변");
});

it("preserves the shared model for legacy chat settings", async () => {
  const server = response();
  const pending = chat({
    requestId: "legacy-chat-test", paper: request.paper,
    messages: [{ role: "user", content: "질문" }], context: "Test paper",
    settings: { ...request.settings, model: "legacy-model", chatModel: undefined },
  }, () => {});
  server.delta("답변"); server.finish();
  await pending;
  expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)).model).toBe("legacy-model");
});
