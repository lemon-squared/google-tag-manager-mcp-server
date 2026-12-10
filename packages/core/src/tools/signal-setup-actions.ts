import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { LEMON_SIGNAL_COOKIE_NAME } from "../templates/lemon-signal-template";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
} from "../utils/index";
import { setupLemonSignal } from "./signal-setup";

export const signalSetupActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_signal_setup",
    {
      description:
        "Imports the Lemon Signal consent template into a web workspace, creates the Lemon Signal tag on Consent Initialization - All Pages, sets the cookie name, and requires analytics_storage on each Google tag. Returns the workspace changes. Does not publish. Preview with gtm_workspace quickPreview and wait for an explicit yes before publish.",
      inputSchema: z.object({
        accountId: z.string().describe("GTM account id."),
        containerId: z.string().describe("Web container id."),
        cookieName: z
          .string()
          .optional()
          .describe(
            `Signal consent cookie name. Must match the site. Default: ${LEMON_SIGNAL_COOKIE_NAME}.`
          ),
        workspaceId: z
          .string()
          .describe(
            "Workspace id. Edits stay in this workspace and are not published."
          ),
      }),
    },
    async ({ accountId, containerId, workspaceId, cookieName }, extra) => {
      log("Running tool: gtm_signal_setup");
      const invocation = runtime.startCall(
        auth,
        "gtm_signal_setup",
        "setup",
        getGtmRequestSignal(extra)
      );
      try {
        const client = await getTagManagerClient(auth, invocation);
        const result = await setupLemonSignal(client, {
          accountId,
          containerId,
          cookieName,
          workspaceId,
        });
        return {
          content: [{ text: JSON.stringify(result, null, 2), type: "text" }],
        };
      } catch (error) {
        return createErrorResponse("Error setting up Lemon Signal", error);
      }
    }
  );
};
