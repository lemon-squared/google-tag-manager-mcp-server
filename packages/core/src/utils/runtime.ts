import type { McpServer } from "@modelcontextprotocol/server";
import type { GtmAuthProvider } from "../types/index";
import {
  GTM_CACHE_READ_TIMEOUT_MS,
  withGtmCacheTimeout,
} from "./gtm-cache-timeout";
import { isGtmReadOnlyRequest } from "./gtm-request-policy";
import type { GtmRequestScheduler } from "./gtm-request-scheduler";
import {
  createScheduledGtmAdapter,
  GTM_LIST_DEADLINE_MS,
  GTM_REQUEST_DEADLINE_MS,
} from "./gtm-scheduled-adapter";
import {
  createObservedGtmAdapter,
  emitGtmUsage,
  type GtmRequestAdapter,
  type GtmUsageObserver,
} from "./gtm-telemetry";
import {
  type GtmSnapshotBackend,
  type GtmSnapshotItem,
  type GtmSnapshotPageRequest,
  type GtmSnapshotPageResult,
  type GtmSnapshotRequest,
  type GtmSnapshotResult,
  ListSnapshotCache,
} from "./list-snapshot-cache";
import { type PaginationResult, paginateArray } from "./pagination-utils";

export interface GtmInvocation {
  adapter: GtmRequestAdapter;
  listPage: (
    path: string,
    fresh: boolean,
    page: number,
    itemsPerPage: number
  ) => Promise<PaginationResult<GtmSnapshotItem>>;
  listSnapshot: (path: string, fresh: boolean) => Promise<GtmSnapshotItem[]>;
  managesRetries?: boolean;
  signal?: AbortSignal;
}

export interface GtmRuntime {
  clear: () => Promise<void>;
  startCall: (
    auth: GtmAuthProvider,
    tool: string,
    action: string,
    signal?: AbortSignal,
    options?: GtmCallOptions
  ) => GtmInvocation;
}

export interface GtmCallOptions {
  operationKind?: "single" | "list";
}

export interface GtmRuntimeOptions {
  backend?: GtmSnapshotBackend;
  enabled?: boolean;
  namespace?: string;
  observer?: GtmUsageObserver;
  scheduler?: GtmRequestScheduler;
}

export function createGtmRuntime(options: GtmRuntimeOptions = {}): GtmRuntime {
  const backend =
    options.backend && options.enabled !== false
      ? options.backend
      : new ListSnapshotCache({
          enabled: options.enabled,
          observer: options.observer,
          scheduler: options.scheduler,
        });
  const hosted =
    Boolean(options.backend) &&
    options.enabled !== false &&
    Boolean(options.scheduler);

  return {
    clear: () => withGtmCacheTimeout(() => backend.clear()),
    startCall(auth, tool, action, signal, callOptions): GtmInvocation {
      const call = { action, callId: crypto.randomUUID(), tool };
      const operationKind =
        callOptions?.operationKind ?? (action === "list" ? "list" : "single");
      const deadline = options.scheduler
        ? Date.now() +
          (operationKind === "list"
            ? GTM_LIST_DEADLINE_MS
            : GTM_REQUEST_DEADLINE_MS)
        : undefined;
      emitGtmUsage(options.observer, { ...call, event: "tool_call" });
      const observedAdapter = options.scheduler
        ? createScheduledGtmAdapter(
            options.scheduler,
            options.observer,
            call,
            deadline,
            signal
          )
        : createObservedGtmAdapter(options.observer, call);
      const adapter = mutationAdapter(
        backend,
        observedAdapter,
        options.observer,
        call
      );
      return {
        adapter,
        listPage(path, fresh, page, itemsPerPage) {
          return readSnapshotPage(auth, {
            backend,
            call,
            deadline,
            fresh,
            hosted,
            itemsPerPage,
            namespace: options.namespace ?? "",
            observer: options.observer,
            page,
            path,
            signal,
          });
        },
        listSnapshot(path, fresh): Promise<GtmSnapshotItem[]> {
          return readSnapshot(auth, {
            backend,
            call,
            deadline,
            fresh,
            hosted,
            namespace: options.namespace ?? "",
            observer: options.observer,
            path,
            signal,
          });
        },
        managesRetries: Boolean(options.scheduler),
        signal,
      };
    },
  };
}

function mutationAdapter(
  backend: GtmSnapshotBackend,
  observedAdapter: GtmRequestAdapter,
  observer: GtmUsageObserver | undefined,
  call: { tool: string; action: string; callId: string }
): GtmRequestAdapter {
  return async (request, defaultAdapter) => {
    const mutation = !isGtmReadOnlyRequest(
      (request.method ?? "GET").toUpperCase(),
      request.url
    );
    let id = crypto.randomUUID();
    let writeCompleted = false;
    if (mutation) {
      id = await startMutation(
        backend,
        observer,
        call,
        id,
        () => writeCompleted
      );
    }
    try {
      return await observedAdapter(request, defaultAdapter);
    } finally {
      if (mutation) {
        writeCompleted = true;
        await withGtmCacheTimeout(() => backend.endMutation(id)).catch(() => {
          emitGtmUsage(observer, { ...call, event: "invalidation_error" });
        });
      }
    }
  };
}

async function endMutationQuietly(
  backend: GtmSnapshotBackend,
  observer: GtmUsageObserver | undefined,
  call: { tool: string; action: string; callId: string },
  id: string
): Promise<void> {
  try {
    await withGtmCacheTimeout(() => backend.endMutation(id));
  } catch {
    emitGtmUsage(observer, { ...call, event: "invalidation_error" });
  }
}

async function startMutation(
  backend: GtmSnapshotBackend,
  observer: GtmUsageObserver | undefined,
  call: { tool: string; action: string; callId: string },
  proposedId: string,
  writeCompleted: () => boolean
): Promise<string> {
  let id = proposedId;
  let timedOut = false;
  const started = Promise.resolve()
    .then(() => backend.beginMutation(proposedId))
    .then(async (actualId) => {
      if (!timedOut) {
        return actualId;
      }
      if (!writeCompleted()) {
        id = actualId;
      } else if (actualId !== id) {
        await endMutationQuietly(backend, observer, call, actualId);
      }
      return actualId;
    });
  try {
    id = await withGtmCacheTimeout(() => started);
  } catch {
    timedOut = true;
    emitGtmUsage(observer, { ...call, event: "invalidation_error" });
  }
  return id;
}

async function readSnapshot(
  auth: GtmAuthProvider,
  input: {
    backend: GtmSnapshotBackend;
    call: { tool: string; action: string; callId: string };
    deadline: number | undefined;
    fresh: boolean;
    hosted: boolean;
    namespace: string;
    observer: GtmUsageObserver | undefined;
    path: string;
    signal?: AbortSignal;
  }
): Promise<GtmSnapshotItem[]> {
  const request: GtmSnapshotRequest = {
    call: input.call,
    deadline: input.deadline,
    fresh: input.fresh,
    namespace: input.namespace,
    path: input.path,
    signal: input.signal,
    token: await auth.getAccessToken(),
  };
  const startedAt = Date.now();
  const result = await readBackend(input.backend, input.hosted, request);
  emitGtmUsage(input.observer, {
    ...input.call,
    cache: result.cache,
    durationMs: Date.now() - startedAt,
    event: "snapshot",
  });
  return result.items;
}

async function readSnapshotPage(
  auth: GtmAuthProvider,
  input: {
    backend: GtmSnapshotBackend;
    call: { tool: string; action: string; callId: string };
    deadline: number | undefined;
    fresh: boolean;
    hosted: boolean;
    itemsPerPage: number;
    namespace: string;
    observer: GtmUsageObserver | undefined;
    page: number;
    path: string;
    signal?: AbortSignal;
  }
): Promise<PaginationResult<GtmSnapshotItem>> {
  const request: GtmSnapshotPageRequest = {
    call: input.call,
    deadline: input.deadline,
    fresh: input.fresh,
    itemsPerPage: input.itemsPerPage,
    namespace: input.namespace,
    page: input.page,
    path: input.path,
    signal: input.signal,
    token: await auth.getAccessToken(),
  };
  const startedAt = Date.now();
  const result = await readBackendPage(input.backend, input.hosted, request);
  emitGtmUsage(input.observer, {
    ...input.call,
    cache: result.cache,
    durationMs: Date.now() - startedAt,
    event: "snapshot",
  });
  return { data: result.data, pagination: result.pagination };
}

function readBackend(
  backend: GtmSnapshotBackend,
  hosted: boolean,
  request: GtmSnapshotRequest
): Promise<GtmSnapshotResult> {
  if (!hosted) {
    return backend.read(request);
  }
  return withGtmCacheTimeout(
    () => backend.read(request),
    GTM_CACHE_READ_TIMEOUT_MS
  );
}

function readBackendPage(
  backend: GtmSnapshotBackend,
  hosted: boolean,
  request: GtmSnapshotPageRequest
): Promise<GtmSnapshotPageResult> {
  if (backend.readPage) {
    if (!hosted) {
      return backend.readPage(request);
    }
    return withGtmCacheTimeout(
      () =>
        backend.readPage?.(request) ??
        Promise.reject(new Error("Missing page reader.")),
      GTM_CACHE_READ_TIMEOUT_MS
    );
  }
  return readBackend(backend, hosted, request).then((result) => ({
    ...paginateArray(result.items, request.page, request.itemsPerPage),
    cache: result.cache,
  }));
}

const serverRuntimes = new WeakMap<McpServer, GtmRuntime>();

export function getServerGtmRuntime(server: McpServer): GtmRuntime {
  let runtime = serverRuntimes.get(server);
  if (!runtime) {
    runtime = createGtmRuntime();
    serverRuntimes.set(server, runtime);
  }
  return runtime;
}
