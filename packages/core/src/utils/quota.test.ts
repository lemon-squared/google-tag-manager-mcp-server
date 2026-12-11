import { describe, expect, test } from "bun:test";
import {
  GtmSchedulingError,
  LocalGtmRequestScheduler,
} from "./gtm-request-scheduler";
import { toGtmUsageDataPoint } from "./gtm-telemetry";
import { ListSnapshotCache } from "./list-snapshot-cache";

const workspace = "accounts/1/containers/2/workspaces/3";

describe("request scheduler", () => {
  test("spaces permits and rejects a full queue", async () => {
    const scheduler = new LocalGtmRequestScheduler({
      intervalMs: 40,
      maxPending: 1,
    });
    const first = Date.now();
    await scheduler.acquire({ deadline: Date.now() + 1000 });
    const waiting = scheduler.acquire({ deadline: Date.now() + 1000 });
    await expect(
      scheduler.acquire({ deadline: Date.now() + 1000 })
    ).rejects.toBeInstanceOf(GtmSchedulingError);
    await waiting;
    expect(Date.now() - first).toBeGreaterThanOrEqual(30);
  });

  test("rejects a request that would miss its deadline", async () => {
    const scheduler = new LocalGtmRequestScheduler({ intervalMs: 50 });
    await scheduler.acquire({ deadline: Date.now() + 1000 });
    await expect(
      scheduler.acquire({ deadline: Date.now() + 10 })
    ).rejects.toMatchObject({ reason: "deadline" });
  });
});

describe("usage points", () => {
  test("keeps the Analytics Engine column order", () => {
    expect(
      toGtmUsageDataPoint({
        action: "list",
        attempt: 2,
        cache: "hit",
        callId: "call-1",
        durationMs: 12,
        event: "snapshot",
        quota: "none",
        status: 200,
        tool: "gtm_tag",
      })
    ).toEqual({
      blobs: ["snapshot", "gtm_tag", "list", "hit", "none", "call-1"],
      doubles: [1, 200, 12, 2],
      indexes: ["gtm_tag"],
    });
  });
});

describe("list snapshot cache", () => {
  test("reuses a snapshot and drops it after a mutation", async () => {
    const calls: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      calls.push(url);
      if (url.includes("/tags")) {
        return Promise.resolve(
          Response.json({ tag: [{ name: "Lemon Signal" }] })
        );
      }
      return original(input, init);
    };
    const windowFetch = globalThis.fetch;
    const previousWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: { fetch: typeof fetch } }).window = {
      fetch: windowFetch,
    };

    try {
      const cache = new ListSnapshotCache();
      const request = {
        call: { action: "list", callId: "1", tool: "gtm_tag" },
        fresh: false,
        namespace: "client",
        path: `${workspace}/tags`,
        token: "access-token",
      };
      const first = await cache.read(request);
      const second = await cache.read({
        ...request,
        call: { ...request.call, callId: "2" },
      });
      expect(first.cache).toBe("miss");
      expect(second.cache).toBe("hit");
      expect(second.items).toEqual([{ name: "Lemon Signal" }]);
      expect(calls.filter((url) => url.includes("/tags"))).toHaveLength(1);

      await cache.beginMutation("edit");
      const third = await cache.read({
        ...request,
        call: { ...request.call, callId: "3" },
      });
      expect(third.cache).toBe("bypass");
      expect(calls.filter((url) => url.includes("/tags"))).toHaveLength(2);
    } finally {
      globalThis.fetch = original;
      (globalThis as { window?: unknown }).window = previousWindow;
    }
  });
});
