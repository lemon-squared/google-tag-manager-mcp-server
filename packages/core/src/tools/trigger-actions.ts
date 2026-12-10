import { tagmanager_v2 } from "@googleapis/tagmanager";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { TriggerSchema } from "../schemas/trigger-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
  paginateArray,
} from "../utils/index";

import Schema$Trigger = tagmanager_v2.Schema$Trigger;

const PayloadSchema = TriggerSchema.omit({
  accountId: true,
  containerId: true,
  fingerprint: true,
  triggerId: true,
  workspaceId: true,
});

const ITEMS_PER_PAGE = 20;

export const triggerActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_trigger",
    {
      description: `Performs all GTM trigger operations: create, get, list, update, remove, revert. The 'list' action returns up to ${ITEMS_PER_PAGE} items per page. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,
      inputSchema: z.object({
        accountId: z
          .string()
          .describe("The unique ID of the GTM Account containing the trigger."),
        action: z
          .enum(["create", "get", "list", "update", "remove", "revert"])
          .describe(
            "The GTM trigger operation to perform. Must be one of: 'create', 'get', 'list', 'update', 'remove', 'revert'."
          ),
        containerId: z
          .string()
          .describe(
            "The unique ID of the GTM Container containing the trigger."
          ),
        createOrUpdateConfig: PayloadSchema.optional().describe(
          "Configuration for 'create' and 'update' actions. All fields correspond to the GTM trigger resource, except IDs. 'update' replaces the entire trigger — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
        ),
        fingerprint: z
          .string()
          .optional()
          .describe(
            "The fingerprint for optimistic concurrency control. Required for 'update' and 'revert' actions."
          ),
        itemsPerPage: z
          .number()
          .min(1)
          .max(ITEMS_PER_PAGE)
          .default(ITEMS_PER_PAGE)
          .describe(
            `Number of items to return per page (1-${ITEMS_PER_PAGE}). Default: ${ITEMS_PER_PAGE}. Use lower values if experiencing response issues.`
          ),
        page: z
          .number()
          .min(1)
          .default(1)
          .describe(
            "Page number for pagination (starts from 1). Each page contains up to itemsPerPage items."
          ),
        triggerId: z
          .string()
          .optional()
          .describe(
            "The unique ID of the GTM trigger. Required for 'get', 'update', 'remove', and 'revert' actions."
          ),
        workspaceId: z
          .string()
          .describe(
            "The unique ID of the GTM Workspace containing the trigger."
          ),
      }),
    },
    async (
      {
        action,
        accountId,
        containerId,
        workspaceId,
        triggerId,
        createOrUpdateConfig,
        fingerprint,
        page,
        itemsPerPage,
      },
      extra
    ) => {
      log(`Running tool: gtm_trigger with action ${action}`);

      const invocation = runtime.startCall(
        auth,
        "gtm_trigger",
        action,
        getGtmRequestSignal(extra)
      );
      try {
        const tagmanager = await getTagManagerClient(auth, invocation);

        if (action === "list") {
          let all: Schema$Trigger[] = [];
          let currentPageToken = "";

          do {
            const response =
              await tagmanager.accounts.containers.workspaces.triggers.list({
                pageToken: currentPageToken,
                parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
              });
            if (response.data.trigger) {
              all = all.concat(response.data.trigger);
            }
            currentPageToken = response.data.nextPageToken || "";
          } while (currentPageToken);

          return {
            content: [
              {
                text: JSON.stringify(
                  paginateArray(all, page, itemsPerPage),
                  null,
                  2
                ),
                type: "text",
              },
            ],
          };
        }

        switch (action) {
          case "create": {
            if (!createOrUpdateConfig) {
              throw new Error(
                `createOrUpdateConfig is required for ${action} action`
              );
            }

            const response =
              await tagmanager.accounts.containers.workspaces.triggers.create({
                parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                requestBody: createOrUpdateConfig as Schema$Trigger,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "get": {
            if (!triggerId) {
              throw new Error(`triggerId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.triggers.get({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/triggers/${triggerId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "update": {
            if (!triggerId) {
              throw new Error(`triggerId is required for ${action} action`);
            }

            if (!createOrUpdateConfig) {
              throw new Error(
                `createOrUpdateConfig is required for ${action} action`
              );
            }

            if (!fingerprint) {
              throw new Error(`fingerprint is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.triggers.update({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/triggers/${triggerId}`,
                requestBody: createOrUpdateConfig as Schema$Trigger,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "remove": {
            if (!triggerId) {
              throw new Error(`triggerId is required for ${action} action`);
            }

            await tagmanager.accounts.containers.workspaces.triggers.delete({
              path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/triggers/${triggerId}`,
            });

            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Trigger ${triggerId} was successfully deleted`,
                      success: true,
                    },
                    null,
                    2
                  ),
                  type: "text",
                },
              ],
            };
          }
          case "revert": {
            if (!triggerId) {
              throw new Error(`triggerId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.triggers.revert({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/triggers/${triggerId}`,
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
          `Error performing ${action} on GTM trigger`,
          error
        );
      }
    }
  );
};
