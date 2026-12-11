import { AsyncLocalStorage } from "node:async_hooks";
import type { ExecutionContext } from "@cloudflare/workers-types";
import {
  createGtmMcpServer,
  createStaticTokenAuth,
  serverName,
} from "@lemon-squared/google-tag-manager-mcp-core";
import { createMcpHandler, getMcpAuthContext } from "agents/mcp/server";
import { createHostedGtmRuntime } from "./create-hosted-gtm-runtime";
import type { WorkerEnv } from "./env";
import { isGtmGrant } from "./google-oauth";

const workerEnv = new AsyncLocalStorage<WorkerEnv>();

/**
 * Stateless `/mcp`. The OAuth provider puts the Google grant on `ctx.props`
 * before this fetch runs, and the handler exposes that object for the request.
 */
export function createMcpApiHandler(): {
  fetch: (
    request: Request,
    env: unknown,
    ctx: ExecutionContext
  ) => Promise<Response>;
} {
  const handler = createMcpHandler(createRequestServer, {
    // Browser clients send Origin. The bearer token is the gate.
    allowedOriginHostnames: "*",
    route: "/mcp",
  });

  return {
    fetch: (request, env, ctx) =>
      workerEnv.run(env as WorkerEnv, () => handler(request, env, ctx)),
  };
}

function createRequestServer() {
  const env = workerEnv.getStore();
  const props = getMcpAuthContext()?.props;
  if (!(env && isGtmGrant(props))) {
    throw new Error(
      "Missing Google credentials on this session. Please re-authenticate."
    );
  }

  return createGtmMcpServer({
    auth: createStaticTokenAuth(() => ({
      accessToken: props.accessToken,
      expiresAt: props.expiresAt,
    })),
    runtime: createHostedGtmRuntime(env, props),
    serverInfo: { name: serverName, version: "0.0.0" },
  });
}
