import type { DurableObjectId } from "@cloudflare/workers-types";
import {
  createGtmRuntime,
  GtmGoogleError,
  type GtmRuntime,
  type GtmSnapshotBackend,
  type GtmSnapshotPageResult,
  type GtmSnapshotResult,
  withGtmAbort,
  withGtmCacheTimeout,
} from "@lemon-squared/google-tag-manager-mcp-core";
import { createHostedGtmScheduler } from "./create-hosted-gtm-scheduler";
import type { WorkerEnv } from "./env";
import type { GtmGrantProps } from "./google-oauth";
import { createWorkerUsageObserver } from "./gtm-usage";

class GtmCacheUnavailableError extends Error {}

export function createHostedGtmRuntime(
  env: WorkerEnv,
  props: Pick<GtmGrantProps, "userId" | "clientId">
): GtmRuntime {
  const observer = createWorkerUsageObserver(env);
  const scheduler = createHostedGtmScheduler(env);
  if (env.GTM_SNAPSHOT_CACHE_ENABLED !== "true") {
    return createGtmRuntime({ enabled: false, observer, scheduler });
  }
  if (!env.GTM_READ_CACHE) {
    throw new Error(
      "GTM_READ_CACHE binding is required when snapshot caching is enabled."
    );
  }
  const namespace = env.GTM_READ_CACHE;
  const id = namespace.idFromName(
    JSON.stringify([env.GOOGLE_CLIENT_ID, props.userId])
  );

  const backend: GtmSnapshotBackend = {
    beginMutation: (mutationId) =>
      send<string>(namespace, id, {
        id: mutationId,
        operation: "beginMutation",
      }),
    clear: () => send<void>(namespace, id, { operation: "clear" }),
    endMutation: (mutationId) =>
      send<void>(namespace, id, { id: mutationId, operation: "endMutation" }),
    read: (request) =>
      send<GtmSnapshotResult>(
        namespace,
        id,
        {
          operation: "read",
          request: { ...request, signal: undefined },
        },
        request.signal,
        request.call.callId
      ),
    readPage: (request) =>
      send<GtmSnapshotPageResult>(
        namespace,
        id,
        {
          operation: "readPage",
          request: { ...request, signal: undefined },
        },
        request.signal,
        request.call.callId
      ),
  };
  return createGtmRuntime({
    backend,
    namespace: props.clientId,
    observer,
    scheduler,
  });
}

async function send<T>(
  namespace: NonNullable<WorkerEnv["GTM_READ_CACHE"]>,
  id: DurableObjectId,
  body: Record<string, unknown>,
  signal?: AbortSignal,
  cancelId?: string
): Promise<T> {
  const pending = namespace.get(id).fetch("https://gtm-cache.internal/", {
    body: JSON.stringify(body),
    method: "POST",
    signal,
  });
  let response: Response;
  try {
    response = await (signal ? withGtmAbort(pending, signal) : pending);
  } catch (cause) {
    if (signal?.aborted && cancelId) {
      await withGtmCacheTimeout(() =>
        namespace.get(id).fetch("https://gtm-cache.internal/", {
          body: JSON.stringify({ callId: cancelId, operation: "cancel" }),
          method: "POST",
        })
      ).catch(() => undefined);
    }
    throw new GtmCacheUnavailableError("GTM snapshot cache is unavailable.", {
      cause,
    });
  }
  if (!response.ok) {
    throw new GtmCacheUnavailableError("GTM snapshot cache is unavailable.");
  }
  const payload = (await response.json()) as {
    result: T;
    error?: { code?: number; message: string };
  };
  if (payload.error) {
    if (payload.error.code) {
      throw new GtmGoogleError(payload.error.code, payload.error.message);
    }
    throw new Error(payload.error.message);
  }
  return payload.result;
}
