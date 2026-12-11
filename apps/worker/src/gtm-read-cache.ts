import type { DurableObjectState } from "@cloudflare/workers-types";
import {
  GtmGoogleError,
  type GtmSnapshotRequest,
  ListSnapshotCache,
} from "@lemon-squared/google-tag-manager-mcp-core";
import { z } from "zod";
import { createHostedGtmScheduler } from "./create-hosted-gtm-scheduler";
import type { WorkerEnv } from "./env";
import { createWorkerUsageObserver } from "./gtm-usage";

const CANCEL_TTL_MS = 30_000;
const CANCEL_LIMIT = 1000;

const SnapshotRequest = z.object({
  call: z.object({
    action: z.string(),
    callId: z.string(),
    tool: z.string(),
  }),
  deadline: z.number().finite().optional(),
  fresh: z.boolean(),
  namespace: z.string(),
  path: z.string(),
  token: z.string().min(1),
}) satisfies z.ZodType<GtmSnapshotRequest>;

const Operation = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("read"), request: SnapshotRequest }),
  z.object({
    operation: z.literal("readPage"),
    request: SnapshotRequest.extend({
      itemsPerPage: z.number().min(1),
      page: z.number().min(1),
    }),
  }),
  z.object({
    id: z.string().optional(),
    operation: z.literal("beginMutation"),
  }),
  z.object({ id: z.string(), operation: z.literal("endMutation") }),
  z.object({ operation: z.literal("clear") }),
  z.object({ callId: z.string(), operation: z.literal("cancel") }),
]);

export class GtmReadCache {
  private readonly cache: ListSnapshotCache;
  private readonly active = new Map<string, AbortController>();
  private readonly cancelled = new Map<string, number>();

  constructor(_state: DurableObjectState, env: WorkerEnv) {
    this.cache = new ListSnapshotCache({
      observer: createWorkerUsageObserver(env),
      scheduler: createHostedGtmScheduler(env),
    });
  }

  async fetch(request: Request): Promise<Response> {
    try {
      const input = Operation.parse(await request.json());
      this.pruneCancelled();
      if (input.operation === "cancel") {
        this.cancel(input.callId);
        return Response.json({ result: null });
      }
      if (input.operation === "read" || input.operation === "readPage") {
        return await this.read(input);
      }
      if (input.operation === "beginMutation") {
        return Response.json({
          result: await this.cache.beginMutation(input.id),
        });
      }
      if (input.operation === "endMutation") {
        await this.cache.endMutation(input.id);
      } else if (input.operation === "clear") {
        await this.cache.clear();
      }
      return Response.json({ result: null });
    } catch (error) {
      return Response.json({
        error: {
          code: error instanceof GtmGoogleError ? error.code : undefined,
          message:
            error instanceof Error
              ? error.message
              : "GTM cache request failed.",
        },
      });
    }
  }

  private pruneCancelled(): void {
    for (const [callId, expires] of this.cancelled) {
      if (expires <= Date.now()) {
        this.cancelled.delete(callId);
      }
    }
  }

  private cancel(callId: string): void {
    this.active.get(callId)?.abort();
    this.cancelled.set(callId, Date.now() + CANCEL_TTL_MS);
    if (this.cancelled.size > CANCEL_LIMIT) {
      const oldest = this.cancelled.keys().next().value;
      if (oldest !== undefined) {
        this.cancelled.delete(oldest);
      }
    }
  }

  private async read(
    input: Extract<
      z.infer<typeof Operation>,
      { operation: "read" | "readPage" }
    >
  ): Promise<Response> {
    const {
      call: { callId },
    } = input.request;
    const controller = new AbortController();
    this.active.set(callId, controller);
    if (this.cancelled.has(callId)) {
      controller.abort();
    }
    try {
      if (input.operation === "read") {
        return Response.json({
          result: await this.cache.read({
            ...input.request,
            signal: controller.signal,
          }),
        });
      }
      return Response.json({
        result: await this.cache.readPage({
          ...input.request,
          signal: controller.signal,
        }),
      });
    } finally {
      this.active.delete(callId);
    }
  }
}
