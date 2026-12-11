import type { DurableObjectState } from "@cloudflare/workers-types";
import {
  GTM_DEFAULT_REQUEST_INTERVAL_MS,
  GTM_DEFAULT_REQUEST_MAX_PENDING,
} from "@lemon-squared/google-tag-manager-mcp-core";
import type { WorkerEnv } from "./env";

const MAX_INTERVAL_MS = 60_000;
const MAX_PENDING = 1000;
const MAX_DEADLINE_AHEAD_MS = 60_000;
const MAX_LEAD_MS = 5000;
const PERMIT_GRACE_MS = 1000;

/** Stores the next request time for one Google Cloud project. No payloads. */
export class GtmRequestCoordinator {
  private readonly state: DurableObjectState;
  private readonly env: WorkerEnv;

  constructor(state: DurableObjectState, env: WorkerEnv) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }
    const body = (await request.json()) as {
      deadline?: unknown;
      leadMs?: unknown;
    };
    const { deadline } = body;
    const leadMs = body.leadMs ?? 0;
    const now = Date.now();
    if (
      typeof deadline !== "number" ||
      !Number.isFinite(deadline) ||
      deadline > now + MAX_DEADLINE_AHEAD_MS ||
      typeof leadMs !== "number" ||
      !Number.isFinite(leadMs) ||
      leadMs < 0 ||
      leadMs > MAX_LEAD_MS
    ) {
      return Response.json({ error: "invalid" }, { status: 400 });
    }
    const interval = Number(
      this.env.GTM_REQUEST_INTERVAL_MS ?? GTM_DEFAULT_REQUEST_INTERVAL_MS
    );
    const maxPending = Number(
      this.env.GTM_REQUEST_MAX_PENDING ?? GTM_DEFAULT_REQUEST_MAX_PENDING
    );
    if (
      !(
        Number.isFinite(interval) &&
        interval >= 1 &&
        interval <= MAX_INTERVAL_MS &&
        Number.isInteger(maxPending) &&
        maxPending >= 1 &&
        maxPending <= MAX_PENDING
      )
    ) {
      return Response.json({ error: "configuration" }, { status: 500 });
    }
    return await this.state.storage.transaction(async (storage) => {
      const nextAt = (await storage.get<number>("nextAt")) ?? 0;
      const at = Math.max(Date.now() + leadMs, nextAt);
      if (at >= deadline) {
        return Response.json({ error: "deadline" }, { status: 429 });
      }
      if (Math.ceil((nextAt - Date.now()) / interval) >= maxPending) {
        return Response.json({ error: "full" }, { status: 429 });
      }
      await storage.put("nextAt", at + interval);
      return Response.json({
        at,
        expiresAt: at + Math.min(interval, PERMIT_GRACE_MS),
      });
    });
  }
}
