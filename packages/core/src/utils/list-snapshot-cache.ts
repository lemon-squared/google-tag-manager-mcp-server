import { tagmanager, type tagmanager_v2 } from "@googleapis/tagmanager";
import { getGtmRetryOptions } from "./gtm-request-policy";
import {
  type GtmRequestScheduler,
  GtmSchedulingError,
  withGtmAbort,
} from "./gtm-request-scheduler";
import {
  createScheduledGtmAdapter,
  GTM_LIST_DEADLINE_MS,
  GTM_REQUEST_DEADLINE_MS,
} from "./gtm-scheduled-adapter";
import {
  createObservedGtmAdapter,
  emitGtmUsage,
  type GtmCacheOutcome,
  type GtmCall,
  type GtmUsageObserver,
} from "./gtm-telemetry";
import { type PaginationResult, paginateArray } from "./pagination-utils";

export const LIST_SNAPSHOT_TTL_MS = 30_000;
export const LIST_SNAPSHOT_JOIN_WINDOW_MS = 30_000;
export const LIST_SNAPSHOT_MAX_ENTRIES = 20;
export const LIST_SNAPSHOT_MAX_BYTES = 8 * 1024 * 1024;
const MUTATION_LEASE_MS = 120_000;
const ENDED_MUTATION_LIMIT = 1000;

const SNAPSHOT_PATH =
  /^accounts\/[A-Za-z0-9_-]+\/containers\/[A-Za-z0-9_-]+\/workspaces\/[A-Za-z0-9_-]+\/(tags|triggers|variables)$/;

const LIST_FIELDS = {
  tags: "tag",
  triggers: "trigger",
  variables: "variable",
} as const;

export type GtmSnapshotItem =
  | tagmanager_v2.Schema$Tag
  | tagmanager_v2.Schema$Trigger
  | tagmanager_v2.Schema$Variable;

export interface GtmSnapshotRequest {
  call: GtmCall;
  deadline?: number;
  fresh: boolean;
  namespace: string;
  path: string;
  signal?: AbortSignal;
  token: string;
}

export interface GtmSnapshotResult {
  cache: GtmCacheOutcome;
  items: GtmSnapshotItem[];
}

export interface GtmSnapshotPageRequest extends GtmSnapshotRequest {
  itemsPerPage: number;
  page: number;
}

export interface GtmSnapshotPageResult
  extends PaginationResult<GtmSnapshotItem> {
  cache: GtmCacheOutcome;
}

export interface GtmSnapshotBackend {
  beginMutation: (id?: string) => Promise<string>;
  clear: () => Promise<void>;
  endMutation: (id: string) => Promise<void>;
  read: (request: GtmSnapshotRequest) => Promise<GtmSnapshotResult>;
  readPage?: (
    request: GtmSnapshotPageRequest
  ) => Promise<GtmSnapshotPageResult>;
}

export class GtmGoogleError extends Error {
  readonly code: number;

  constructor(code: number, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "GtmGoogleError";
    this.code = code;
  }
}

export function isGtmSnapshotPath(path: string): boolean {
  return SNAPSHOT_PATH.test(path);
}

interface SnapshotEntry {
  bytes: number;
  expiresAt: number;
  items: GtmSnapshotItem[];
}

interface PendingSnapshot {
  controller: AbortController;
  deadline?: number;
  family: SnapshotFamily;
  joinUntil: number;
  key: string;
  promise: Promise<GtmSnapshotItem[]>;
  waiters: number;
}

interface SnapshotFamily {
  complete: (items: GtmSnapshotItem[]) => void;
  completed: Promise<GtmSnapshotItem[]>;
  winner?: PendingSnapshot;
}

function createSnapshotFamily(): SnapshotFamily {
  let complete: SnapshotFamily["complete"] = () => undefined;
  const completed = new Promise<GtmSnapshotItem[]>((resolve) => {
    complete = resolve;
  });
  return { complete, completed };
}

const SNAPSHOT_REUSED = new Error("Completed snapshot reused.");

export class ListSnapshotCache implements GtmSnapshotBackend {
  private readonly entries = new Map<string, SnapshotEntry>();
  private readonly pending = new Map<string, PendingSnapshot>();
  private readonly mutations = new Map<string, number>();
  private readonly endedMutations = new Map<string, number>();
  private readonly options: {
    enabled?: boolean;
    scheduler?: GtmRequestScheduler;
    observer?: GtmUsageObserver;
    ttlMs?: number;
    maxEntries?: number;
    maxBytes?: number;
  };
  private generation = 0;
  private bytes = 0;

  constructor(
    options: {
      enabled?: boolean;
      scheduler?: GtmRequestScheduler;
      observer?: GtmUsageObserver;
      ttlMs?: number;
      maxEntries?: number;
      maxBytes?: number;
    } = {}
  ) {
    this.options = options;
  }

  async read(request: GtmSnapshotRequest): Promise<GtmSnapshotResult> {
    const result = await this.readInternal(request);
    return { ...result, items: structuredClone(result.items) };
  }

  async readPage(
    request: GtmSnapshotPageRequest
  ): Promise<GtmSnapshotPageResult> {
    const { items, cache } = await this.readInternal(request);
    return {
      ...structuredClone(
        paginateArray(items, request.page, request.itemsPerPage)
      ),
      cache,
    };
  }

  beginMutation(id: string = crypto.randomUUID()): Promise<string> {
    this.prune();
    if (this.endedMutations.has(id) || this.mutations.has(id)) {
      return Promise.resolve(id);
    }
    this.invalidate();
    this.mutations.set(id, Date.now() + MUTATION_LEASE_MS);
    return Promise.resolve(id);
  }

  endMutation(id: string): Promise<void> {
    this.prune();
    if (this.endedMutations.has(id)) {
      return Promise.resolve();
    }
    this.mutations.delete(id);
    this.endedMutations.set(id, Date.now() + MUTATION_LEASE_MS);
    if (this.endedMutations.size > ENDED_MUTATION_LIMIT) {
      const oldest = this.endedMutations.keys().next().value;
      if (oldest !== undefined) {
        this.endedMutations.delete(oldest);
      }
    }
    this.invalidate();
    return Promise.resolve();
  }

  clear(): Promise<void> {
    this.invalidate();
    return Promise.resolve();
  }

  private async readInternal(
    request: GtmSnapshotRequest
  ): Promise<GtmSnapshotResult> {
    request.signal?.throwIfAborted();
    if (request.deadline !== undefined && request.deadline <= Date.now()) {
      throw new GtmSchedulingError("deadline");
    }
    if (!isGtmSnapshotPath(request.path)) {
      throw new Error("Unsupported GTM snapshot path.");
    }
    if (this.options.enabled === false) {
      return { cache: "bypass", items: await this.load(request) };
    }
    this.prune();
    const key = await snapshotKey(request);
    request.signal?.throwIfAborted();
    if (request.deadline !== undefined && request.deadline <= Date.now()) {
      throw new GtmSchedulingError("deadline");
    }
    const bypass = this.mutations.size > 0;
    const cached = this.freshEntry(key, request, bypass);
    if (cached) {
      return cached;
    }
    const existing = this.pending.get(key);
    if (canJoin(existing, request, bypass)) {
      emitGtmUsage(this.options.observer, {
        ...request.call,
        event: "snapshot_wait",
      });
      return {
        cache: "coalesced",
        items: await this.waitFor(existing, request),
      };
    }
    return await this.startFill(request, key, bypass, existing);
  }

  private freshEntry(
    key: string,
    request: GtmSnapshotRequest,
    bypass: boolean
  ): GtmSnapshotResult | undefined {
    if (request.fresh) {
      this.remove(key);
      return undefined;
    }
    const entry = this.entries.get(key);
    if (bypass || !entry || entry.expiresAt <= Date.now()) {
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return { cache: "hit", items: entry.items };
  }

  private async startFill(
    request: GtmSnapshotRequest,
    key: string,
    bypass: boolean,
    existing: PendingSnapshot | undefined
  ): Promise<GtmSnapshotResult> {
    const { generation } = this;
    const scanDeadline = this.options.scheduler
      ? Date.now() + GTM_LIST_DEADLINE_MS
      : undefined;
    const fill = createFill(key, scanDeadline, request, bypass, existing);
    const scanTimer =
      scanDeadline === undefined
        ? undefined
        : setTimeout(() => {
            fill.controller.abort(new GtmSchedulingError("deadline"));
          }, GTM_LIST_DEADLINE_MS);
    const producer = withGtmAbort(
      this.load(
        { ...request, deadline: scanDeadline, signal: fill.controller.signal },
        () => {
          fill.joinUntil = Date.now() + LIST_SNAPSHOT_JOIN_WINDOW_MS;
        }
      ),
      fill.controller.signal
    ).then((items) => {
      this.finishProducer(fill, items, bypass, generation, key);
      return items;
    });
    fill.promise = Promise.race([producer, fill.family.completed])
      .then((items) => {
        if (fill.family.winner && fill.family.winner !== fill) {
          fill.controller.abort(SNAPSHOT_REUSED);
        }
        return items;
      })
      .finally(() => {
        clearTimeout(scanTimer);
        if (this.pending.get(key) === fill) {
          this.pending.delete(key);
        }
      });
    if (!bypass) {
      this.pending.set(key, fill);
    }
    return {
      cache: fillOutcome(fill, request, bypass, generation, this.generation),
      items: await this.waitFor(fill, request),
    };
  }

  private finishProducer(
    fill: PendingSnapshot,
    items: GtmSnapshotItem[],
    bypass: boolean,
    generation: number,
    key: string
  ): void {
    if (bypass || fill.controller.signal.aborted) {
      return;
    }
    if (generation !== this.generation) {
      return;
    }
    if (this.pending.get(key)?.family === fill.family && !fill.family.winner) {
      fill.family.winner = fill;
      this.store(key, items);
      fill.family.complete(items);
    }
  }

  private async waitFor(
    fill: PendingSnapshot,
    request: GtmSnapshotRequest
  ): Promise<GtmSnapshotItem[]> {
    fill.waiters += 1;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const signal = request.signal
      ? AbortSignal.any([controller.signal, request.signal])
      : controller.signal;
    if (request.deadline !== undefined) {
      if (request.deadline <= Date.now()) {
        controller.abort(new GtmSchedulingError("deadline"));
      } else {
        timer = setTimeout(() => {
          controller.abort(new GtmSchedulingError("deadline"));
        }, request.deadline - Date.now());
      }
    }
    try {
      return await withGtmAbort(fill.promise, signal);
    } finally {
      clearTimeout(timer);
      fill.waiters -= 1;
      if (fill.waiters === 0) {
        if (this.pending.get(fill.key) === fill) {
          this.pending.delete(fill.key);
        }
        fill.controller.abort(signal.aborted ? signal.reason : undefined);
      }
    }
  }

  private invalidate(): void {
    this.generation += 1;
    this.entries.clear();
    this.pending.clear();
    this.bytes = 0;
  }

  private prune(): void {
    const now = Date.now();
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) {
        this.remove(key);
      }
    }
    for (const [id, expiry] of this.mutations) {
      if (expiry <= now) {
        this.mutations.delete(id);
      }
    }
    for (const [id, expiry] of this.endedMutations) {
      if (expiry <= now) {
        this.endedMutations.delete(id);
      }
    }
  }

  private remove(key: string): void {
    const entry = this.entries.get(key);
    if (entry) {
      this.bytes -= entry.bytes;
    }
    this.entries.delete(key);
  }

  private store(key: string, items: GtmSnapshotItem[]): void {
    const maxBytes = this.options.maxBytes ?? LIST_SNAPSHOT_MAX_BYTES;
    const maxEntries = this.options.maxEntries ?? LIST_SNAPSHOT_MAX_ENTRIES;
    if (maxEntries < 1 || maxBytes < 2) {
      return;
    }
    const encoder = new TextEncoder();
    let size = 2;
    for (let index = 0; index < items.length; index += 1) {
      const encoded = encoder.encode(JSON.stringify(items[index]));
      size += (index === 0 ? 0 : 1) + encoded.byteLength;
      if (size > maxBytes) {
        return;
      }
    }
    this.remove(key);
    while (this.entries.size >= maxEntries || this.bytes + size > maxBytes) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      this.remove(oldest);
    }
    this.entries.set(key, {
      bytes: size,
      expiresAt: Date.now() + (this.options.ttlMs ?? LIST_SNAPSHOT_TTL_MS),
      items,
    });
    this.bytes += size;
  }

  private async load(
    request: GtmSnapshotRequest,
    onPage?: () => void
  ): Promise<GtmSnapshotItem[]> {
    const resource = request.path.split("/").at(-1);
    if (!(resource && resource in LIST_FIELDS)) {
      throw new Error("Unsupported GTM snapshot path.");
    }
    const field = LIST_FIELDS[resource as keyof typeof LIST_FIELDS];
    const parent = request.path.slice(0, request.path.lastIndexOf("/"));
    const client = tagmanager({
      adapter: this.options.scheduler
        ? createScheduledGtmAdapter(
            this.options.scheduler,
            this.observer(request),
            request.call,
            request.deadline ?? Date.now() + GTM_LIST_DEADLINE_MS,
            request.signal
          )
        : createObservedGtmAdapter(this.observer(request), request.call),
      headers: { Authorization: `Bearer ${request.token}` },
      signal: request.signal,
      version: "v2",
      ...getGtmRetryOptions(Boolean(this.options.scheduler)),
    });
    const items: GtmSnapshotItem[] = [];
    const seen = new Set<string>();
    let pageToken = "";
    try {
      do {
        request.signal?.throwIfAborted();
        const params = { pageToken, parent };
        const response = await listResource(client, resource, params);
        const body = response.data as tagmanager_v2.Schema$ListTagsResponse &
          tagmanager_v2.Schema$ListTriggersResponse &
          tagmanager_v2.Schema$ListVariablesResponse;
        items.push(...(body[field] ?? []));
        pageToken = body.nextPageToken ?? "";
        if (pageToken && seen.has(pageToken)) {
          throw new Error("Google returned a repeated pagination token.");
        }
        seen.add(pageToken);
        onPage?.();
      } while (pageToken);
    } catch (error) {
      if (hasGoogleCode(error)) {
        // biome-ignore lint/style/useErrorCause: code is the first constructor argument
        throw new GtmGoogleError(Number(error.code), error.message, {
          cause: error,
        });
      }
      throw error;
    }
    return items;
  }

  private observer(request: GtmSnapshotRequest): GtmUsageObserver | undefined {
    if (!this.options.observer) {
      return undefined;
    }
    return (event): void => {
      if (
        event.event === "queue_cancelled" &&
        request.signal?.reason === SNAPSHOT_REUSED
      ) {
        return;
      }
      this.options.observer?.(event);
    };
  }
}

function createFill(
  key: string,
  scanDeadline: number | undefined,
  request: GtmSnapshotRequest,
  bypass: boolean,
  existing: PendingSnapshot | undefined
): PendingSnapshot {
  const reuseFamily =
    !(request.fresh || bypass) &&
    existing &&
    !existing.controller.signal.aborted;
  return {
    controller: new AbortController(),
    deadline: scanDeadline,
    family: reuseFamily && existing ? existing.family : createSnapshotFamily(),
    joinUntil: Date.now() + LIST_SNAPSHOT_JOIN_WINDOW_MS,
    key,
    promise: Promise.resolve([]),
    waiters: 0,
  };
}

function canJoin(
  existing: PendingSnapshot | undefined,
  request: GtmSnapshotRequest,
  bypass: boolean
): existing is PendingSnapshot {
  return Boolean(
    existing &&
      !existing.controller.signal.aborted &&
      Date.now() < existing.joinUntil &&
      (existing.deadline === undefined ||
        existing.deadline - Date.now() >= GTM_REQUEST_DEADLINE_MS) &&
      !bypass &&
      !request.fresh
  );
}

function fillOutcome(
  fill: PendingSnapshot,
  request: GtmSnapshotRequest,
  bypass: boolean,
  generation: number,
  currentGeneration: number
): GtmCacheOutcome {
  if (bypass || request.fresh || generation !== currentGeneration) {
    return "bypass";
  }
  if (fill.family.winner && fill.family.winner !== fill) {
    return "coalesced";
  }
  return "miss";
}

async function snapshotKey(request: GtmSnapshotRequest): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(request.token)
  );
  const credential = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  return JSON.stringify([request.namespace, credential, request.path]);
}

function listResource(
  client: ReturnType<typeof tagmanager>,
  resource: string,
  params: { parent: string; pageToken: string }
) {
  if (resource === "tags") {
    return client.accounts.containers.workspaces.tags.list(params);
  }
  if (resource === "triggers") {
    return client.accounts.containers.workspaces.triggers.list(params);
  }
  return client.accounts.containers.workspaces.variables.list(params);
}

function hasGoogleCode(
  error: unknown
): error is Error & { code: string | number } {
  return (
    error instanceof Error &&
    "code" in error &&
    Boolean(Number((error as { code?: unknown }).code))
  );
}
