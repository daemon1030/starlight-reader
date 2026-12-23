import { expect, it, vi } from "vitest";
import { abortable } from "../src/shared/abortable";

it("rejects an uncooperative pending operation and handles its later rejection", async () => {
  const controller = new AbortController();
  let rejectLate!: (reason: Error) => void;
  const pending = abortable(controller.signal, () => new Promise((_resolve, reject) => { rejectLate = reject; }));
  const failed = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await Promise.resolve();
  controller.abort();
  await failed;
  rejectLate(new Error("late failure"));
  await Promise.resolve();
});

it("never starts an already cancelled operation and removes listeners after success", async () => {
  const cancelled = new AbortController();
  cancelled.abort();
  const operation = vi.fn(async () => 42);
  await expect(abortable(cancelled.signal, operation)).rejects.toThrow();
  expect(operation).not.toHaveBeenCalled();
  const controller = new AbortController();
  const cleanup = vi.spyOn(controller.signal, "removeEventListener");
  await expect(abortable(controller.signal, operation)).resolves.toBe(42);
  expect(cleanup).toHaveBeenCalledWith("abort", expect.any(Function));
});
