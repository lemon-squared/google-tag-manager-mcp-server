import { tagmanager_v2 } from "@googleapis/tagmanager";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { GtagConfigSchema } from "../schemas/gtag-config-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
  paginateArray,
} from "../utils/index";

import Schema$GtagConfig = tagmanager_v2.Schema$GtagConfig;

const PayloadSchema = GtagConfigSchema.omit({
  accountId: true,
  containerId: true,
  fingerprint: true,
  gtagConfigId: true,
  workspaceId: true,
});

const ITEMS_PER_PAGE = 50;

export const gtagConfigActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_gtag_config",
    {
      description: `Performs all Google tag config operations: create, get, list, update, remove. The 'list' action returns up to itemsPerPage items per page. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,
      inputSchema: z.object({
        accountId: z
          .string()
          .describe(
            "The unique ID of the GTM Account containing the Google tag config."
          ),
        action: z
          .enum(["create", "get", "list", "update", "remove"])
          .describe(
            "The Google tag config operation to perform. Must be one of: 'create', 'get', 'list', 'update', 'remove'."
          ),
        containerId: z
          .string()
          .describe(
            "The unique ID of the GTM Container containing the Google tag config."
          ),
        createOrUpdateConfig: PayloadSchema.optional().describe(
          "Configuration for 'create' and 'update' actions. All fields correspond to the Google tag config resource, except IDs. 'update' replaces the entire Google tag config — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
        ),
        fingerprint: z
          .string()
          .optional()
          .describe(
            "The fingerprint for optimistic concurrency control. Required for 'update' action."
          ),
        gtagConfigId: z
          .string()
          .optional()
          .describe(
            "The unique ID of the Google tag config. Required for 'get', 'update', and 'remove' actions."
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
            "The unique ID of the GTM Workspace containing the Google tag config."
          ),
      }),
    },
    async (
      {
        action,
        accountId,
        containerId,
        workspaceId,
        gtagConfigId,
        createOrUpdateConfig,
        fingerprint,
        page,
        itemsPerPage,
      },
      extra
    ) => {
      log(`Running tool: gtm_gtag_config with action ${action}`);

      const invocation = runtime.startCall(
        auth,
        "gtm_gtag_config",
        action,
        getGtmRequestSignal(extra)
      );
      try {
        const tagmanager = await getTagManagerClient(auth, invocation);

        switch (action) {
          case "create": {
            if (!createOrUpdateConfig) {
              throw new Error(`config is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.gtag_config.create(
                {
                  parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                  requestBody: createOrUpdateConfig as Schema$GtagConfig,
                }
              );

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "get": {
            if (!gtagConfigId) {
              throw new Error(`gtagConfigId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.gtag_config.get({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/gtag_config/${gtagConfigId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "list": {
            let all: Schema$GtagConfig[] = [];
            let currentPageToken = "";

            do {
              const response =
                await tagmanager.accounts.containers.workspaces.gtag_config.list(
                  {
                    pageToken: currentPageToken,
                    parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                  }
                );

              if (response.data.gtagConfig) {
                all = all.concat(response.data.gtagConfig);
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
            if (!gtagConfigId) {
              throw new Error(`gtagConfigId is required for ${action} action`);
            }

            if (!createOrUpdateConfig) {
              throw new Error(`config is required for ${action} action`);
            }

            if (!fingerprint) {
              throw new Error(`fingerprint is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.gtag_config.update(
                {
                  fingerprint,
                  path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/gtag_config/${gtagConfigId}`,
                  requestBody: createOrUpdateConfig as Schema$GtagConfig,
                }
              );

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "remove": {
            if (!gtagConfigId) {
              throw new Error(`gtagConfigId is required for ${action} action`);
            }

            await tagmanager.accounts.containers.workspaces.gtag_config.delete({
              path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/gtag_config/${gtagConfigId}`,
            });

            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Google tag config ${gtagConfigId} was successfully deleted`,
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
          default:
            throw new Error(`Unknown action: ${action}`);
        }
      } catch (error) {
        return createErrorResponse(
          `Error performing ${action} on Google tag config`,
          error
        );
      }
    }
  );
};
