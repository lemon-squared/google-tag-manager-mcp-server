import { describe, expect, test } from "bun:test";
import type { WorkerEnv } from "./env";
import { createWorkerUsageObserver } from "./gtm-usage";

describe("worker usage", () => {
  test("writes every event and marks the source", () => {
    const points: unknown[] = [];
    const env = {
      GTM_USAGE: {
        writeDataPoint(point: unknown) {
          points.push(point);
        },
      },
    } as WorkerEnv;

    createWorkerUsageObserver(env)({
      action: "list",
      callId: "call-1",
      event: "tool_call",
      tool: "gtm_tag",
    });

    expect(points).toEqual([
      {
        blobs: ["tool_call", "gtm_tag", "list", "", "none", "call-1", "worker"],
        doubles: [1, 0, 0, 0],
        indexes: ["gtm_tag"],
      },
    ]);
  });
});
