import type { McpServer } from "@modelcontextprotocol/server";
import type { GtmRuntime } from "../utils/runtime";

/** Supplies a Google access token. The CLI and a future hosted worker both implement this. */
export interface GtmAuthProvider {
  getAccessToken: () => Promise<string>;
}

export interface GtmToolContext {
  auth: GtmAuthProvider;
  runtime?: GtmRuntime;
}

export type GtmToolRegistration = (
  server: McpServer,
  context: GtmToolContext
) => void;
