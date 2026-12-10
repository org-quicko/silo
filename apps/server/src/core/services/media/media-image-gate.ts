import { MediaImageBusyError } from "../../errors/media-image-busy-error";

/**
 * How many resizes run at once, server-wide (D120, storage §6.7).
 *
 * A resize holds the whole upload in memory and keeps a core busy, so they
 * are rationed: at most 2 run, at most 64 wait, and past
 * that a request is refused with `503` rather than queued behind a flood. A
 * page of new images waits its turn; a crawler asking for every asset at
 * every width is turned away.
 *
 * Two requests for the same copy share one resize: the second waits on the
 * first's work instead of starting its own.
 */
export class MediaImageGate {
  static readonly MaxWaiting = 64;
  /** Each resize can hold a 64 MiB upload and up to 50 MP decoded (~200 MB),
   *  so how many run at once follows memory, not cores. */
  static readonly MaxRunning = 2;

  private readonly limit: number;
  private running = 0;
  private readonly waiting: (() => void)[] = [];
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(limit = MediaImageGate.MaxRunning) {
    this.limit = limit;
  }

  /** `task`'s result, shared with every caller asking for the same `key`
   *  while it runs. Throws `MediaImageBusyError` when no place is free. */
  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const shared = this.inFlight.get(key);
    if (shared) return shared as Promise<T>;

    const work = this.slot(task).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, work);
    return work;
  }

  private async slot<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= this.limit) {
      if (this.waiting.length >= MediaImageGate.MaxWaiting) throw new MediaImageBusyError();
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.running++;
    }
    try {
      return await task();
    } finally {
      // Hand the slot straight to the next waiter, so `running` never dips
      // and lets a newcomer jump the queue.
      const next = this.waiting.shift();
      if (next) next();
      else this.running--;
    }
  }
}
