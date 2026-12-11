import { isGtmReadOnlyRequest } from "./gtm-request-policy";
import {
  type GtmRequestScheduler,
  GtmSchedulingError,
  withGtmAbort,
} from "./gtm-request-scheduler";
import {
  classifyGtmQuota,
  createObservedGtmAdapter,
  emitGtmUsage,
  type GtmCall,
  type GtmRequestAdapter,
  type GtmUsageObserver,
} from "./gtm-telemetry";

export const GTM_REQUEST_DEADLINE_MS = 25_000;
export const GTM_LIST_DEADLINE_MS = 5 * 60_000;

const RETRY_AFTER_SECONDS = /^\d+(\.\d+)?$/;
const MAX_SCHEDULED_ATTEMPTS = 3;
const RETRY_JITTER_MS = 251;

function upstreamResponseError(status: number, body: unknown): Error {
  const detail = body as { error?: { message?: unknown } } | null;
  const message =
    typeof detail?.error?.message === "string"
      ? `: ${detail.error.message}`
      : "";
  return new Error(`Google API ${status}${message}`);
}

export function waitForGtm(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = (): void => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(signal.reason ?? new GtmSchedulingError("cancelled"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
    }
  });
}

/** Every upstream attempt, including a retry, takes one scheduling permit. */
export function createScheduledGtmAdapter(
  scheduler: GtmRequestScheduler,
  observer: GtmUsageObserver | undefined,
  call: GtmCall,
  operationDeadline = Date.now() + GTM_REQUEST_DEADLINE_MS,
  callerSignal?: AbortSignal
): GtmRequestAdapter {
  const observed = createObservedGtmAdapter(observer, call);
  return async (options, defaultAdapter) => {
    const deadline = Math.min(
      operationDeadline,
      Date.now() + GTM_REQUEST_DEADLINE_MS
    );
    if (deadline <= Date.now()) {
      throw new GtmSchedulingError("deadline");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new GtmSchedulingError("deadline"));
    }, deadline - Date.now());
    const signals = [options.signal, callerSignal].filter(
      (value): value is AbortSignal => Boolean(value)
    );
    const signal = AbortSignal.any([controller.signal, ...signals]);
    const method = (options.method ?? "GET").toUpperCase();
    const safeRead = isGtmReadOnlyRequest(method, options.url);
    let lastUpstreamError: Error | undefined;
    try {
      for (let attempt = 0; ; attempt += 1) {
        const outcome = await runScheduledAttempt({
          attempt,
          call,
          deadline,
          defaultAdapter,
          lastUpstreamError,
          observed,
          observer,
          options,
          safeRead,
          scheduler,
          signal,
        });
        if (outcome.done) {
          return outcome.response;
        }
        const { lastUpstreamError: upstreamError } = outcome;
        lastUpstreamError = upstreamError;
        emitGtmUsage(observer, {
          ...call,
          attempt: attempt + 1,
          durationMs: outcome.backoff,
          event: "retry_wait",
          quota: outcome.quota,
          status: outcome.status,
        });
        await waitForGtm(outcome.backoff, signal);
      }
    } catch (error) {
      throw attachPreviousFailure(error, lastUpstreamError, signal);
    } finally {
      clearTimeout(timer);
    }
  };
}

interface AttemptInput {
  attempt: number;
  call: GtmCall;
  deadline: number;
  defaultAdapter: Parameters<GtmRequestAdapter>[1];
  lastUpstreamError: Error | undefined;
  observed: GtmRequestAdapter;
  observer: GtmUsageObserver | undefined;
  options: Parameters<GtmRequestAdapter>[0];
  safeRead: boolean;
  scheduler: GtmRequestScheduler;
  signal: AbortSignal;
}

type AttemptOutcome =
  | { done: true; response: Awaited<ReturnType<GtmRequestAdapter>> }
  | {
      done: false;
      backoff: number;
      status: number;
      quota: ReturnType<typeof classifyGtmQuota>;
      lastUpstreamError: Error | undefined;
    };

async function runScheduledAttempt(
  input: AttemptInput
): Promise<AttemptOutcome> {
  const queuedAt = Date.now();
  try {
    await withGtmAbort(
      input.scheduler.acquire({
        deadline: input.deadline,
        signal: input.signal,
      }),
      input.signal
    );
  } catch (error) {
    emitGtmUsage(input.observer, {
      ...input.call,
      durationMs: Date.now() - queuedAt,
      event: queueEvent(error, input.signal),
    });
    throw error;
  }
  if (input.signal.aborted) {
    throw input.signal.reason;
  }
  if (input.deadline <= Date.now()) {
    throw new GtmSchedulingError("deadline");
  }
  emitGtmUsage(input.observer, {
    ...input.call,
    durationMs: Date.now() - queuedAt,
    event: "queue_wait",
  });
  input.options.signal = input.signal;
  input.options.retryConfig = {
    ...input.options.retryConfig,
    currentRetryAttempt: input.attempt,
  };
  return await executeAttempt(input);
}

async function executeAttempt(input: AttemptInput): Promise<AttemptOutcome> {
  let status = 0;
  let quota: ReturnType<typeof classifyGtmQuota> = "none";
  let { lastUpstreamError } = input;
  const backoff =
    1000 * 2 ** input.attempt + Math.floor(Math.random() * RETRY_JITTER_MS);
  try {
    const response = await withGtmAbort(
      input.observed(input.options, input.defaultAdapter),
      input.signal
    );
    ({ status } = response);
    quota = classifyGtmQuota(status, response.data);
    const temporaryQuota =
      quota === "rate" ||
      (status === 429 && quota === "unknown" && input.safeRead);
    const temporaryReadFailure =
      input.safeRead && (status === 408 || (status >= 500 && status <= 599));
    if (
      input.attempt >= MAX_SCHEDULED_ATTEMPTS ||
      quota === "daily" ||
      !(temporaryQuota || temporaryReadFailure)
    ) {
      return { done: true, response };
    }
    const delay = Math.max(
      retryAfterMs(response.headers.get("retry-after")),
      backoff
    );
    if (Date.now() + delay >= input.deadline) {
      return { done: true, response };
    }
    lastUpstreamError = upstreamResponseError(status, response.data);
    return {
      backoff: delay,
      done: false,
      lastUpstreamError,
      quota,
      status,
    };
  } catch (error) {
    if (input.signal.aborted) {
      throw input.signal.reason;
    }
    lastUpstreamError =
      error instanceof Error ? error : new Error(String(error));
    if (!input.safeRead || input.attempt >= 2) {
      throw error;
    }
    if (Date.now() + backoff >= input.deadline) {
      throw new GtmSchedulingError("deadline", { cause: error });
    }
    return { backoff, done: false, lastUpstreamError, quota, status };
  }
}

function retryAfterMs(header: string | null): number {
  if (!header) {
    return 0;
  }
  if (RETRY_AFTER_SECONDS.test(header)) {
    return Number(header) * 1000;
  }
  return Math.max(0, Date.parse(header) - Date.now());
}

function queueEvent(
  error: unknown,
  signal: AbortSignal
): "queue_cancelled" | "queue_rejected" {
  const cancelled =
    (error instanceof GtmSchedulingError && error.reason === "cancelled") ||
    (signal.aborted &&
      !(
        signal.reason instanceof GtmSchedulingError &&
        signal.reason.reason === "deadline"
      ));
  return cancelled ? "queue_cancelled" : "queue_rejected";
}

function attachPreviousFailure(
  error: unknown,
  lastUpstreamError: Error | undefined,
  signal: AbortSignal
): unknown {
  const userCancelled =
    signal.aborted &&
    !(
      signal.reason instanceof GtmSchedulingError &&
      signal.reason.reason === "deadline"
    );
  if (!(lastUpstreamError && error !== lastUpstreamError) || userCancelled) {
    return error;
  }
  if (error instanceof GtmSchedulingError) {
    return new GtmSchedulingError(error.reason, { cause: lastUpstreamError });
  }
  const message = error instanceof Error ? error.message : String(error);
  return new Error(
    `${message} Previous upstream failure: ${lastUpstreamError.message}`,
    { cause: lastUpstreamError }
  );
}
