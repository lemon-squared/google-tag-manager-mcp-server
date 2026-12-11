export const GTM_DEFAULT_REQUEST_INTERVAL_MS = 4100;
export const GTM_DEFAULT_REQUEST_MAX_PENDING = 25;

export interface GtmScheduleRequest {
  deadline: number;
  signal?: AbortSignal;
}

/** One permit per upstream attempt, including retries and list pages. */
export interface GtmRequestScheduler {
  acquire: (request: GtmScheduleRequest) => Promise<void>;
}

export function withGtmAbort<T>(
  promise: Promise<T>,
  signal: AbortSignal
): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = (): void => {
      signal.removeEventListener("abort", abort);
      reject(signal.reason ?? new GtmSchedulingError("cancelled"));
    };
    signal.addEventListener("abort", abort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      }
    );
    if (signal.aborted) {
      abort();
    }
  });
}

export class GtmSchedulingError extends Error {
  readonly reason: "full" | "deadline" | "cancelled";

  constructor(
    reason: "full" | "deadline" | "cancelled",
    options?: { cause?: unknown }
  ) {
    const previous =
      options?.cause instanceof Error ? `: ${options.cause.message}` : "";
    super(`${schedulingMessage(reason)}${previous}`, options);
    this.name = "GtmSchedulingError";
    this.reason = reason;
  }
}

function schedulingMessage(reason: "full" | "deadline" | "cancelled"): string {
  if (reason === "full") {
    return "GTM request queue is full. Try again later.";
  }
  if (reason === "deadline") {
    return "GTM request deadline exceeded while waiting. Try again later.";
  }
  return "GTM request cancelled.";
}

interface Waiter {
  finish: (error?: Error) => void;
  request: GtmScheduleRequest;
}

/** FIFO pacing inside one process. The worker shares one coordinator instead. */
export class LocalGtmRequestScheduler implements GtmRequestScheduler {
  private readonly queue: Waiter[] = [];
  private readonly options: {
    intervalMs?: number;
    maxPending?: number;
  };
  private nextAt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pumping = false;

  constructor(
    options: {
      intervalMs?: number;
      maxPending?: number;
    } = {}
  ) {
    this.options = options;
    const intervalMs = options.intervalMs ?? GTM_DEFAULT_REQUEST_INTERVAL_MS;
    const maxPending = options.maxPending ?? GTM_DEFAULT_REQUEST_MAX_PENDING;
    if (
      !(
        Number.isFinite(intervalMs) &&
        intervalMs >= 1 &&
        Number.isInteger(maxPending) &&
        maxPending >= 1
      )
    ) {
      throw new Error("Invalid GTM scheduler configuration.");
    }
  }

  acquire(request: GtmScheduleRequest): Promise<void> {
    if (request.signal?.aborted) {
      return Promise.reject(new GtmSchedulingError("cancelled"));
    }
    if (!Number.isFinite(request.deadline) || request.deadline <= Date.now()) {
      return Promise.reject(new GtmSchedulingError("deadline"));
    }
    const maxPending =
      this.options.maxPending ?? GTM_DEFAULT_REQUEST_MAX_PENDING;
    if (this.queue.length >= maxPending) {
      return Promise.reject(new GtmSchedulingError("full"));
    }

    const intervalMs =
      this.options.intervalMs ?? GTM_DEFAULT_REQUEST_INTERVAL_MS;
    let at = Math.max(Date.now(), this.nextAt);
    for (const queued of this.queue) {
      if (!queued.request.signal?.aborted && queued.request.deadline > at) {
        at += intervalMs;
      }
    }
    if (at >= request.deadline) {
      return Promise.reject(new GtmSchedulingError("deadline"));
    }

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let waiter: Waiter;
      const abort = (): void => {
        waiter.finish(new GtmSchedulingError("cancelled"));
      };
      const timeout = setTimeout(() => {
        waiter.finish(new GtmSchedulingError("deadline"));
      }, request.deadline - Date.now());
      waiter = {
        finish: (error): void => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timeout);
          request.signal?.removeEventListener("abort", abort);
          const index = this.queue.indexOf(waiter);
          if (index !== -1) {
            this.queue.splice(index, 1);
          }
          if (error) {
            reject(error);
          } else {
            resolve();
          }
          this.pump();
        },
        request,
      };
      request.signal?.addEventListener("abort", abort, { once: true });
      this.queue.push(waiter);
      if (request.signal?.aborted) {
        abort();
      } else {
        this.pump();
      }
    });
  }

  private pump(): void {
    // finish() calls pump again while this loop is still running.
    // biome-ignore lint/suspicious/noUnnecessaryConditions: re-entrant guard
    if (this.pumping) {
      return;
    }
    this.pumping = true;
    clearTimeout(this.timer);
    this.timer = undefined;
    try {
      const intervalMs =
        this.options.intervalMs ?? GTM_DEFAULT_REQUEST_INTERVAL_MS;
      while (this.queue.length > 0) {
        const waiter = this.queue.at(0);
        if (waiter === undefined) {
          break;
        }
        if (waiter.request.signal?.aborted) {
          waiter.finish(new GtmSchedulingError("cancelled"));
          continue;
        }
        const now = Date.now();
        if (waiter.request.deadline <= now) {
          waiter.finish(new GtmSchedulingError("deadline"));
          continue;
        }
        if (this.nextAt > now) {
          this.timer = setTimeout(() => this.pump(), this.nextAt - now);
          return;
        }
        this.nextAt = now + intervalMs;
        waiter.finish();
      }
    } finally {
      this.pumping = false;
    }
  }
}
