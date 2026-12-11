import type { tagmanager_v2 } from "@googleapis/tagmanager";

export type GtmQuotaKind = "daily" | "rate" | "unknown" | "none";

export type GtmCacheOutcome = "hit" | "miss" | "coalesced" | "bypass";

export interface GtmCall {
  action: string;
  callId: string;
  tool: string;
}

export interface GtmUsageEvent extends GtmCall {
  attempt?: number;
  cache?: GtmCacheOutcome;
  durationMs?: number;
  event:
    | "tool_call"
    | "google_attempt"
    | "snapshot"
    | "snapshot_wait"
    | "invalidation_error"
    | "queue_wait"
    | "queue_rejected"
    | "queue_cancelled"
    | "retry_wait";
  quota?: GtmQuotaKind;
  status?: number;
}

export type GtmUsageObserver = (event: GtmUsageEvent) => void;

/** Analytics Engine point. Blob and double positions match the Stape dataset. */
export interface GtmUsageDataPoint {
  blobs: string[];
  doubles: number[];
  indexes: string[];
}

export function toGtmUsageDataPoint(event: GtmUsageEvent): GtmUsageDataPoint {
  return {
    blobs: [
      event.event,
      event.tool,
      event.action,
      event.cache ?? "",
      event.quota ?? "none",
      event.callId,
    ],
    doubles: [1, event.status ?? 0, event.durationMs ?? 0, event.attempt ?? 0],
    indexes: [event.tool],
  };
}

const DAILY_QUOTA = /queries per day|dailyLimitExceeded|QueriesPerDay|per.day/i;
const RATE_QUOTA =
  /rateLimitExceeded|userRateLimitExceeded|per.minute|per.second|QueriesPer100Seconds/i;
const QUOTA_EXHAUSTED = /quota|RESOURCE_EXHAUSTED/i;

export function emitGtmUsage(
  observer: GtmUsageObserver | undefined,
  event: GtmUsageEvent
): void {
  try {
    observer?.(event);
  } catch {
    // A telemetry failure must not turn a finished Google call into a retry.
  }
}

export function classifyGtmQuota(status: number, body: unknown): GtmQuotaKind {
  if (status !== 403 && status !== 429) {
    return "none";
  }
  const detail = JSON.stringify(body ?? "");
  if (DAILY_QUOTA.test(detail)) {
    return "daily";
  }
  if (RATE_QUOTA.test(detail)) {
    return "rate";
  }
  return status === 429 || QUOTA_EXHAUSTED.test(detail) ? "unknown" : "none";
}

type GtmClientOptions = ConstructorParameters<
  typeof tagmanager_v2.Tagmanager
>[0];
export type GtmRequestAdapter = NonNullable<GtmClientOptions["adapter"]>;

const IDEMPOTENT_METHODS = ["GET", "HEAD", "PUT", "OPTIONS", "DELETE"];

export const gtmRetryConfig: GtmClientOptions["retryConfig"] = {
  shouldRetry: (error) => {
    if (
      error.config?.retry === false ||
      error.config?.retryConfig?.retry === 0
    ) {
      return false;
    }
    const attempt = error.config?.retryConfig?.currentRetryAttempt ?? 0;
    const status = error.response?.status ?? 0;
    if (error.config?.signal?.aborted || error.code === "AbortError") {
      return false;
    }
    if (classifyGtmQuota(status, error.response?.data) === "daily") {
      return false;
    }
    if (
      !IDEMPOTENT_METHODS.includes(
        (error.config?.method ?? "GET").toUpperCase()
      )
    ) {
      return false;
    }
    return (
      attempt < (status === 0 ? 2 : 3) &&
      (status === 0 ||
        status === 408 ||
        status === 429 ||
        (status >= 500 && status <= 599))
    );
  },
};

export function createObservedGtmAdapter(
  observer: GtmUsageObserver | undefined,
  call: GtmCall
): GtmRequestAdapter {
  return async (options, defaultAdapter) => {
    const startedAt = Date.now();
    let status = 0;
    let quota: GtmQuotaKind = "none";
    try {
      const response = await defaultAdapter(options);
      ({ status } = response);
      quota = classifyGtmQuota(status, response.data);
      return response;
    } finally {
      emitGtmUsage(observer, {
        ...call,
        attempt: (options.retryConfig?.currentRetryAttempt ?? 0) + 1,
        durationMs: Date.now() - startedAt,
        event: "google_attempt",
        quota,
        status,
      });
    }
  };
}
