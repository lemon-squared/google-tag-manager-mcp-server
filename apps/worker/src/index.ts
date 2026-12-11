import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import type { ExecutionContext } from "@cloudflare/workers-types";
import { setUnauthorizedHint } from "@lemon-squared/google-tag-manager-mcp-core";
import type { WorkerBindings, WorkerEnv } from "./env";
import {
  handleTokenExchangeCallback,
  upstreamReauthErrorResponse,
} from "./google-oauth";
import { createMcpApiHandler } from "./mcp";
import { app } from "./routes";

export { GtmReadCache } from "./gtm-read-cache";
export { GtmRequestCoordinator } from "./gtm-request-coordinator";

setUnauthorizedHint(
  "Google rejected the credentials (401). Sign in again through this server."
);

const apiHandler = createMcpApiHandler();

const worker = {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContext
  ): Promise<Response> {
    try {
      return await new OAuthProvider({
        apiHandler,
        apiRoute: "/mcp",
        authorizeEndpoint: "/authorize",
        clientRegistrationEndpoint: "/register",
        defaultHandler: {
          fetch: (
            incoming: Request,
            bindings: WorkerBindings,
            execution: ExecutionContext
          ) => app.fetch(incoming, bindings, execution),
        },
        tokenEndpoint: "/token",
        tokenExchangeCallback: (options) =>
          handleTokenExchangeCallback(options, {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            hostedDomain: env.HOSTED_DOMAIN,
          }),
      }).fetch(request, env, ctx);
    } catch (error) {
      const response = upstreamReauthErrorResponse(error, request);
      if (response) {
        return response;
      }
      throw error;
    }
  },
};

export default worker;
