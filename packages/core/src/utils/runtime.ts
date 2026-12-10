import type { McpServer } from "@modelcontextprotocol/server";
import type { GtmAuthProvider } from "../types/index";

/** Abort signal for one tool call. Lists go straight to the Tag Manager API. */
export interface GtmInvocation {
  signal?: AbortSignal;
}

export interface GtmRuntime {
  startCall: (
    auth: GtmAuthProvider,
    tool: string,
    action: string,
    signal?: AbortSignal
  ) => GtmInvocation;
}

export function createGtmRuntime(): GtmRuntime {
  return {
    startCall(_auth, _tool, _action, signal) {
      return { signal };
    },
  };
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
