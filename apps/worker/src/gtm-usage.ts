import {
  type GtmUsageObserver,
  toGtmUsageDataPoint,
} from "@lemon-squared/google-tag-manager-mcp-core";
import type { WorkerEnv } from "./env";

/** Records every usage event. The leading double is the sample weight. */
export function createWorkerUsageObserver(env: WorkerEnv): GtmUsageObserver {
  return (event) => {
    const point = toGtmUsageDataPoint(event);
    env.GTM_USAGE?.writeDataPoint({
      blobs: [...point.blobs, "worker"],
      doubles: point.doubles,
      indexes: point.indexes,
    });
  };
}
