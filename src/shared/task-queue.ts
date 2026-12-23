/** A cancellable queue: queued visual work does not occupy body translation slots. */
export function taskQueue(limit: number) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error("Invalid concurrency");
  let active = 0;
  const waiting: Array<() => void> = [];
  return async function run<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
    const release = await new Promise<() => void>((resolve, reject) => {
      const abort = () => {
        const index = waiting.indexOf(grant);
        if (index >= 0) waiting.splice(index, 1);
        signal.removeEventListener("abort", abort);
        reject(signal.reason ?? new DOMException("Cancelled", "AbortError"));
      };
      const grant = () => {
        signal.removeEventListener("abort", abort);
        active++;
        let released = false;
        resolve(() => {
          if (released) return;
          released = true;
          active--;
          waiting.shift()?.();
        });
      };
      if (signal.aborted) abort();
      else if (active < limit) grant();
      else { waiting.push(grant); signal.addEventListener("abort", abort, { once: true }); }
    });
    try { signal.throwIfAborted(); return await operation(); }
    finally { release(); }
  };
}
