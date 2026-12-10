import { tagmanager_v2 } from "@googleapis/tagmanager";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { ClientSchema } from "../schemas/client-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
  paginateArray,
} from "../utils/index";

import Schema$Client = tagmanager_v2.Schema$Client;

const PayloadSchema = ClientSchema.omit({
  accountId: true,
  clientId: true,
  containerId: true,
  fingerprint: true,
  workspaceId: true,
});

const ITEMS_PER_PAGE = 50;

export const clientActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_client",
    {
      description: `Performs all client operations: create, get, list, update, remove, revert. The 'list' action returns up to itemsPerPage items per page. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,
      inputSchema: z.object({
        accountId: z
          .string()
          .describe("The unique ID of the GTM Account containing the client."),
        action: z
          .enum(["create", "get", "list", "update", "remove", "revert"])
          .describe(
            "The client operation to perform. Must be one of: 'create', 'get', 'list', 'update', 'remove', 'revert'."
          ),
        clientId: z
          .string()
          .optional()
          .describe(
            "The unique ID of the GTM Client. Required for 'get', 'update', 'remove', and 'revert' actions."
          ),
        containerId: z
          .string()
          .describe(
            "The unique ID of the GTM Container containing the client."
          ),
        createOrUpdateConfig: PayloadSchema.optional().describe(
          "Configuration for 'create' and 'update' actions. All fields correspond to the GTM Client resource, except IDs. 'update' replaces the entire client — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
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
        workspaceId: z
          .string()
          .describe(
            "The unique ID of the GTM Workspace containing the client."
          ),
      }),
    },
    async (
      {
        action,
        accountId,
        containerId,
        workspaceId,
        clientId,
        createOrUpdateConfig,
        fingerprint,
        page,
        itemsPerPage,
      },
      extra
    ) => {
      log(`Running tool: gtm_client with action ${action}`);

      const invocation = runtime.startCall(
        auth,
        "gtm_client",
        action,
        getGtmRequestSignal(extra)
      );
      try {
        const tagmanager = await getTagManagerClient(auth, invocation);

        switch (action) {
          case "create": {
            if (!createOrUpdateConfig) {
              throw new Error(
                `createOrUpdateConfig is required for ${action} action`
              );
            }

            const response =
              await tagmanager.accounts.containers.workspaces.clients.create({
                parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                requestBody: createOrUpdateConfig as Schema$Client,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "get": {
            if (!clientId) {
              throw new Error(`clientId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.clients.get({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/clients/${clientId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "list": {
            let all: Schema$Client[] = [];
            let currentPageToken = "";

            do {
              const response =
                await tagmanager.accounts.containers.workspaces.clients.list({
                  pageToken: currentPageToken,
                  parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                });

              if (response.data.client) {
                all = all.concat(response.data.client);
              }

              currentPageToken = response.data.nextPageToken || "";
            } while (currentPageToken);

            const paginatedResult = paginateArray(all, page, itemsPerPage);

            return {
              content: [
                {
                  text: JSON.stringify(paginatedResult, null, 2),
                  type: "text",
                },
              ],
            };
          }
          case "update": {
            if (!clientId) {
              throw new Error(`clientId is required for ${action} action`);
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
              await tagmanager.accounts.containers.workspaces.clients.update({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/clients/${clientId}`,
                requestBody: createOrUpdateConfig as Schema$Client,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "remove": {
            if (!clientId) {
              throw new Error(`clientId is required for ${action} action`);
            }

            await tagmanager.accounts.containers.workspaces.clients.delete({
              path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/clients/${clientId}`,
            });

            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Client ${clientId} was successfully deleted`,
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
            if (!clientId) {
              throw new Error(`clientId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.clients.revert({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/clients/${clientId}`,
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
          `Error performing ${action} on client`,
          error
        );
      }
    }
  );
};
