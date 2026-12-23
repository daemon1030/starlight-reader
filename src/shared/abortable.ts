/** Bound operations that may not observe AbortSignal themselves (such as shared authentication). */
export function abortable<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      if (settled) return false;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      return true;
    };
    const onAbort = () => {
      if (cleanup()) reject(signal.reason ?? new DOMException("Cancelled", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
    else void Promise.resolve().then(() => {
      signal.throwIfAborted();
      return operation();
    }).then(value => { if (cleanup()) resolve(value); }, error => { if (cleanup()) reject(error); });
  });
}
