import { tagmanager_v2 } from "@googleapis/tagmanager";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { CombineConfigSchema } from "../schemas/combine-config-schema";
import { ContainerSchema } from "../schemas/container-schema";
import { MoveTagIdConfigSchema } from "../schemas/move-tag-id-config-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
  paginateArray,
} from "../utils/index";

import Schema$Container = tagmanager_v2.Schema$Container;

const ContainerPayloadSchema = ContainerSchema.omit({
  accountId: true,
  containerId: true,
  fingerprint: true,
});

const MoveTagIdConfigPayloadSchema = MoveTagIdConfigSchema.omit({
  accountId: true,
  containerId: true,
});

const CombineConfigPayloadSchema = CombineConfigSchema.omit({
  accountId: true,
});

const ITEMS_PER_PAGE = 50;

export const containerActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_container",
    {
      description: `Performs all container-related operations: create, get, update, remove, list, combine, lookup, moveTagId, snippet. The 'list' action returns up to itemsPerPage items per page. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,
      inputSchema: z.object({
        accountId: z
          .string()
          .describe(
            "The unique ID of the GTM Account containing the container."
          ),
        action: z
          .enum([
            "create",
            "get",
            "list",
            "update",
            "remove",
            "combine",
            "lookup",
            "moveTagId",
            "snippet",
          ])
          .describe(
            "The container operation to perform. Must be one of: 'create', 'get', 'list', 'update', 'remove', 'combine', 'lookup', 'moveTagId', 'snippet'."
          ),
        combineConfig: CombineConfigPayloadSchema.optional().describe(
          "Configuration for 'combine' action. Specifies which containers to combine."
        ),
        containerId: z
          .string()
          .optional()
          .describe(
            "The unique ID of the GTM Container. Required for 'get', 'update', 'remove', 'combine', 'lookup', 'moveTagId', and 'snippet' actions."
          ),
        createOrUpdateConfig: ContainerPayloadSchema.optional().describe(
          "Configuration for 'create' and 'update' actions. All fields correspond to the GTM Container resource. 'update' replaces the entire container — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
        ),
        destinationId: z
          .string()
          .optional()
          .describe(
            "The destination ID linked to a GTM Container (e.g., AW-123456789). Required for the 'lookup' action."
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
        moveTagIdConfig: MoveTagIdConfigPayloadSchema.optional().describe(
          "Configuration for 'moveTagId' action. Specifies tag ID mapping for moving tags between containers."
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
        destinationId,
        createOrUpdateConfig,
        fingerprint,
        combineConfig,
        moveTagIdConfig,
        page,
        itemsPerPage,
      },
      extra
    ) => {
      log(`Running tool: gtm_container with action ${action}`);

      const invocation = runtime.startCall(
        auth,
        "gtm_container",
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

            const response = await tagmanager.accounts.containers.create({
              parent: `accounts/${accountId}`,
              requestBody: createOrUpdateConfig,
            });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "get": {
            if (!accountId) {
              throw new Error(`accountId is required for ${action} action`);
            }

            if (!containerId) {
              throw new Error(`containerId is required for ${action} action`);
            }

            const response = await tagmanager.accounts.containers.get({
              path: `accounts/${accountId}/containers/${containerId}`,
            });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "update": {
            if (!createOrUpdateConfig) {
              throw new Error(
                `createOrUpdateConfig is required for ${action} action`
              );
            }

            if (!containerId) {
              throw new Error(`containerId is required for ${action} action`);
            }

            if (!fingerprint) {
              throw new Error(`fingerprint is required for ${action} action`);
            }

            const response = await tagmanager.accounts.containers.update({
              fingerprint,
              path: `accounts/${accountId}/containers/${containerId}`,
              requestBody: createOrUpdateConfig,
            });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "remove": {
            if (!accountId) {
              throw new Error(`accountId is required for ${action} action`);
            }

            if (!containerId) {
              throw new Error(`containerId is required for ${action} action`);
            }

            await tagmanager.accounts.containers.delete({
              path: `accounts/${accountId}/containers/${containerId}`,
            });
            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Container ${containerId} was successfully deleted`,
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
          case "list": {
            if (!accountId) {
              throw new Error(`accountId is required for ${action} action`);
            }

            let all: Schema$Container[] = [];
            let currentPageToken = "";

            do {
              const response = await tagmanager.accounts.containers.list({
                pageToken: currentPageToken,
                parent: `accounts/${accountId}`,
              });

              if (response.data.container) {
                all = all.concat(response.data.container);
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
          case "combine": {
            if (!combineConfig) {
              throw new Error(`combineConfig is required for ${action} action`);
            }

            const {
              fromContainerId,
              toContainerId,
              allowUserPermissionFeatureUpdate,
              settingSource,
            } = combineConfig;

            const response = await tagmanager.accounts.containers.combine({
              allowUserPermissionFeatureUpdate,
              containerId: toContainerId,
              path: `accounts/${accountId}/containers/${fromContainerId}`,
              settingSource,
            });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "lookup": {
            if (!destinationId) {
              throw new Error(`destinationId is required for ${action} action`);
            }

            const response = await tagmanager.accounts.containers.lookup({
              destinationId,
            });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "moveTagId": {
            if (!containerId) {
              throw new Error(`containerId is required for ${action} action`);
            }

            if (!moveTagIdConfig) {
              throw new Error(
                `moveTagIdConfig is required for ${action} action`
              );
            }

            const {
              tagId,
              tagName,
              allowUserPermissionFeatureUpdate,
              copySettings,
              copyTermsOfService,
              copyUsers,
            } = moveTagIdConfig;

            const response = await tagmanager.accounts.containers.move_tag_id({
              allowUserPermissionFeatureUpdate,
              copySettings,
              copyTermsOfService,
              copyUsers,
              path: `accounts/${accountId}/containers/${containerId}`,
              tagId,
              tagName,
            });
            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "snippet": {
            if (!accountId) {
              throw new Error(`accountId is required for ${action} action`);
            }

            if (!containerId) {
              throw new Error(`containerId is required for ${action} action`);
            }

            const response = await tagmanager.accounts.containers.snippet({
              path: `accounts/${accountId}/containers/${containerId}`,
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
          `Error performing ${action} on container`,
          error
        );
      }
    }
  );
};
