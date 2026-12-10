import { tagmanager_v2 } from "@googleapis/tagmanager";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { EnvironmentSchema } from "../schemas/environment-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
  paginateArray,
} from "../utils/index";

import Schema$Environment = tagmanager_v2.Schema$Environment;

const PayloadSchema = EnvironmentSchema.omit({
  accountId: true,
  containerId: true,
  environmentId: true,
  fingerprint: true,
});

const ITEMS_PER_PAGE = 50;

export const environmentActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_environment",
    {
      description: `Performs all environment operations: create, get, list, update, remove, reauthorize.  The 'list' action returns up to ${ITEMS_PER_PAGE} items per page. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,
      inputSchema: z.object({
        accountId: z
          .string()
          .describe(
            "The unique ID of the GTM Account containing the environment."
          ),
        action: z
          .enum(["create", "get", "list", "update", "remove", "reauthorize"])
          .describe(
            "The environment operation to perform. Must be one of: 'create', 'get', 'list', 'update', 'remove', 'reauthorize'."
          ),
        containerId: z
          .string()
          .describe(
            "The unique ID of the GTM Container containing the environment."
          ),
        createOrUpdateConfig: PayloadSchema.optional().describe(
          "Configuration for 'create' and 'update' actions. All fields correspond to the GTM Environment resource, except IDs. 'update' replaces the entire environment — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
        ),
        environmentId: z
          .string()
          .optional()
          .describe(
            "The unique ID of the GTM Environment. Required for 'get', 'update', 'remove', and 'reauthorize' actions."
          ),
        fingerprint: z
          .string()
          .optional()
          .describe(
            "The fingerprint for optimistic concurrency control. Required for 'update' action."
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
      }),
    },
    async (
      {
        action,
        accountId,
        containerId,
        environmentId,
        createOrUpdateConfig,
        fingerprint,
        page,
        itemsPerPage,
      },
      extra
    ) => {
      log(`Running tool: gtm_environment with action ${action}`);
      const invocation = runtime.startCall(
        auth,
        "gtm_environment",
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
              await tagmanager.accounts.containers.environments.create({
                parent: `accounts/${accountId}/containers/${containerId}`,
                requestBody: createOrUpdateConfig,
              });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "get": {
            if (!environmentId) {
              throw new Error(`environmentId is required for ${action} action`);
            }
            const response =
              await tagmanager.accounts.containers.environments.get({
                path: `accounts/${accountId}/containers/${containerId}/environments/${environmentId}`,
              });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "list": {
            let all: Schema$Environment[] = [];
            let currentPageToken = "";

            do {
              const response =
                await tagmanager.accounts.containers.environments.list({
                  pageToken: currentPageToken,
                  parent: `accounts/${accountId}/containers/${containerId}`,
                });

              if (response.data.environment) {
                all = all.concat(response.data.environment);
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
            if (!environmentId) {
              throw new Error(`environmentId is required for ${action} action`);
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
              await tagmanager.accounts.containers.environments.update({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/environments/${environmentId}`,
                requestBody: createOrUpdateConfig,
              });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "remove": {
            if (!environmentId) {
              throw new Error(`environmentId is required for ${action} action`);
            }
            await tagmanager.accounts.containers.environments.delete({
              path: `accounts/${accountId}/containers/${containerId}/environments/${environmentId}`,
            });
            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Environment ${environmentId} was successfully deleted`,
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
          case "reauthorize": {
            if (!environmentId) {
              throw new Error(`environmentId is required for ${action} action`);
            }
            const response =
              await tagmanager.accounts.containers.environments.reauthorize({
                path: `accounts/${accountId}/containers/${containerId}/environments/${environmentId}`,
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
          `Error performing ${action} on environment`,
          error
        );
      }
    }
  );
};
