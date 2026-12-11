import type { DurableObjectId } from "@cloudflare/workers-types";
import {
  type GtmRequestScheduler,
  GtmSchedulingError,
  waitForGtm,
} from "@lemon-squared/google-tag-manager-mcp-core";
import type { WorkerEnv } from "./env";

const MAX_EXPIRED_PERMITS = 3;
const MAX_LEAD_MS = 5000;

export function createHostedGtmScheduler(
  env: WorkerEnv
): GtmRequestScheduler | undefined {
  if (env.GTM_REQUEST_SCHEDULER_ENABLED !== "true") {
    return undefined;
  }
  if (!(env.GTM_REQUEST_COORDINATOR && env.GTM_QUOTA_PROJECT_ID)) {
    throw new Error(
      "GTM request scheduling requires GTM_REQUEST_COORDINATOR and GTM_QUOTA_PROJECT_ID."
    );
  }
  const namespace = env.GTM_REQUEST_COORDINATOR;
  const id = namespace.idFromName(env.GTM_QUOTA_PROJECT_ID);
  return {
    async acquire({ signal, deadline }): Promise<void> {
      let leadMs = 0;
      let expiredPermits = 0;
      for (;;) {
        const permit = await reservePermit(namespace, id, {
          deadline,
          leadMs,
          signal,
        });
        const remaining = Math.max(0, permit.at - Date.now());
        if (signal) {
          await waitForGtm(remaining, signal);
        } else {
          await new Promise((resolve) => {
            setTimeout(resolve, remaining);
          });
        }
        if (signal?.aborted) {
          throw signal.reason;
        }
        if (Date.now() >= deadline) {
          throw new GtmSchedulingError("deadline");
        }
        if (Date.now() <= permit.expiresAt) {
          return;
        }
        expiredPermits += 1;
        if (expiredPermits >= MAX_EXPIRED_PERMITS) {
          throw new Error(
            "GTM request coordinator delivery is too slow for a valid permit. Try again later."
          );
        }
        leadMs = Math.min(
          MAX_LEAD_MS,
          Math.max(leadMs * 2, Math.ceil(permit.deliveryMs * 1.5) + 25)
        );
      }
    },
  };
}

async function reservePermit(
  namespace: NonNullable<WorkerEnv["GTM_REQUEST_COORDINATOR"]>,
  id: DurableObjectId,
  input: { deadline: number; leadMs: number; signal?: AbortSignal }
): Promise<{ at: number; expiresAt: number; deliveryMs: number }> {
  if (input.signal?.aborted) {
    throw input.signal.reason;
  }
  const sentAt = Date.now();
  let response: Response;
  let result: { at?: number; expiresAt?: number; error?: string };
  try {
    response = await namespace
      .get(id)
      .fetch("https://gtm-scheduler.internal/acquire", {
        body: JSON.stringify({
          deadline: input.deadline,
          ...(input.leadMs ? { leadMs: input.leadMs } : {}),
        }),
        method: "POST",
        signal: input.signal,
      });
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("Invalid coordinator response body.");
    }
    result = body;
  } catch (cause) {
    if (input.signal?.aborted) {
      throw input.signal.reason;
    }
    throw new Error(
      "GTM request coordinator is unavailable. Try again later.",
      {
        cause,
      }
    );
  }
  const deliveryMs = Date.now() - sentAt;
  if (!response.ok) {
    if (result.error === "full" || result.error === "deadline") {
      throw new GtmSchedulingError(result.error);
    }
    throw new Error("GTM request coordinator is unavailable. Try again later.");
  }
  if (
    typeof result.at !== "number" ||
    !Number.isFinite(result.at) ||
    result.at >= input.deadline ||
    typeof result.expiresAt !== "number" ||
    !Number.isFinite(result.expiresAt) ||
    result.expiresAt < result.at
  ) {
    throw new Error("GTM request coordinator returned an invalid reservation.");
  }
  return { at: result.at, deliveryMs, expiresAt: result.expiresAt };
}
