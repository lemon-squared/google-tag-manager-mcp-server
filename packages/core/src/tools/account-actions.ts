import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { AccountSchema } from "../schemas/account-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
} from "../utils/index";

const PayloadSchema = AccountSchema.omit({
  accountId: true,
});

export const accountActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_account",
    {
      description:
        "Performs all account-related operations: get, list, update. Use the 'action' parameter to select the operation. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.",
      inputSchema: z.object({
        accountId: z.string().describe("The unique ID of the GTM Account."),
        action: z
          .enum(["get", "list", "update"])
          .describe(
            "The account operation to perform. Must be one of: 'get', 'list', 'update'."
          ),
        config: PayloadSchema.optional().describe(
          "Configuration for 'update' action. All fields correspond to the GTM Account resource. 'update' replaces the entire account — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
        ),
      }),
    },
    async ({ action, accountId, config }, extra) => {
      log(`Running tool: gtm_account with action ${action}`);

      const invocation = runtime.startCall(
        auth,
        "gtm_account",
        action,
        getGtmRequestSignal(extra)
      );
      try {
        const tagmanager = await getTagManagerClient(auth, invocation);

        switch (action) {
          case "get": {
            if (!accountId) {
              throw new Error(`accountId is required for ${action} action`);
            }

            const response = await tagmanager.accounts.get({
              path: `accounts/${accountId}`,
            });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "list": {
            const response = await tagmanager.accounts.list({});
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "update": {
            if (!accountId) {
              throw new Error(`accountId is required for ${action} action`);
            }

            if (!config) {
              throw new Error(`config is required for ${action} action`);
            }

            const response = await tagmanager.accounts.update({
              path: `accounts/${accountId}`,
              requestBody: config,
            });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          default:
            throw new Error(`Unknown action: ${action}`);
        }
      } catch (error) {
        return createErrorResponse(
          `Error performing ${action} on account`,
          error
        );
      }
    }
  );
};
