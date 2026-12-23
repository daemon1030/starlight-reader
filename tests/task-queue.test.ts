import { expect, it, vi } from "vitest";
import { taskQueue } from "../src/shared/task-queue";
it("limits visual jobs and lets queued jobs be cancelled without blocking later work",async()=>{
  const run=taskQueue(1), first=new AbortController(), queued=new AbortController(), third=new AbortController();
  let finish!:()=>void;
  const a=run(first.signal,()=>new Promise<void>(resolve=>{finish=resolve;}));
  const cancelledOperation=vi.fn(async()=>1);
  const b=run(queued.signal,cancelledOperation);
  const failed=expect(b).rejects.toMatchObject({name:"AbortError"});
  const next=vi.fn(async()=>2);
  const c=run(third.signal,next);
  await Promise.resolve();
  queued.abort();await failed;
  expect(next).not.toHaveBeenCalled();
  finish();await a;
  await expect(c).resolves.toBe(2);
  expect(cancelledOperation).not.toHaveBeenCalled();
});
it("releases capacity when a visual operation fails",async()=>{
  const run=taskQueue(1), signal=new AbortController().signal;
  await expect(run(signal,async()=>{throw new Error("failed");})).rejects.toThrow("failed");
  await expect(run(signal,async()=>42)).resolves.toBe(42);
});
