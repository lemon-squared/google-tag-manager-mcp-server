import {
  type Implementation,
  McpServer,
  type ServerOptions,
} from "@modelcontextprotocol/server";
import { serverName } from "./constants/server-name";
import { tools as defaultTools } from "./tools/index";
import type { GtmToolContext, GtmToolRegistration } from "./types/index";
import { getServerGtmRuntime } from "./utils/runtime";

export type CreateGtmMcpServerOptions = GtmToolContext & {
  serverInfo?: Partial<Implementation>;
  /** Replaces the default Google Tag Manager tool set. */
  tools?: GtmToolRegistration[];
  /** Registered on top of the tool set. */
  extraTools?: GtmToolRegistration[];
  serverOptions?: ServerOptions;
};

/** For servers whose McpServer instance is owned by a framework. */
export function registerGtmTools(
  server: McpServer,
  context: GtmToolContext,
  registrations: GtmToolRegistration[] = defaultTools
): McpServer {
  const runtime = context.runtime ?? getServerGtmRuntime(server);
  for (const register of registrations) {
    register(server, { ...context, runtime });
  }
  return server;
}

export function createGtmMcpServer({
  auth,
  runtime,
  serverInfo,
  tools = defaultTools,
  extraTools = [],
  serverOptions,
}: CreateGtmMcpServerOptions): McpServer {
  const server = new McpServer(
    {
      name: serverName,
      version: "0.0.0",
      ...serverInfo,
    },
    serverOptions
  );

  return registerGtmTools(server, { auth, runtime }, [...tools, ...extraTools]);
}
