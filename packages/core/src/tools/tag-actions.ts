import { tagmanager_v2 } from "@googleapis/tagmanager";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { TagSchema } from "../schemas/tag-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
  paginateArray,
} from "../utils/index";

import Schema$Tag = tagmanager_v2.Schema$Tag;

const PayloadSchema = TagSchema.omit({
  accountId: true,
  containerId: true,
  fingerprint: true,
  tagId: true,
  workspaceId: true,
});

const ITEMS_PER_PAGE = 20;

export const tagActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_tag",
    {
      description: `Performs all GTM tag operations: create, get, list, update, remove, revert. The 'list' action returns up to ${ITEMS_PER_PAGE} items per page. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,
      inputSchema: z.object({
        accountId: z
          .string()
          .describe("The unique ID of the GTM Account containing the tag."),
        action: z
          .enum(["create", "get", "list", "update", "remove", "revert"])
          .describe(
            "The GTM tag operation to perform. Must be one of: 'create', 'get', 'list', 'update', 'remove', 'revert'."
          ),
        containerId: z
          .string()
          .describe("The unique ID of the GTM Container containing the tag."),
        createOrUpdateConfig: PayloadSchema.optional().describe(
          "Configuration for 'create' and 'update' actions. All fields correspond to the GTM tag resource, except IDs. 'update' replaces the entire tag — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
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
        tagId: z
          .string()
          .optional()
          .describe(
            "The unique ID of the GTM tag. Required for 'get', 'update', 'remove', and 'revert' actions."
          ),
        workspaceId: z
          .string()
          .describe("The unique ID of the GTM Workspace containing the tag."),
      }),
    },
    async (
      {
        action,
        accountId,
        containerId,
        workspaceId,
        tagId,
        createOrUpdateConfig,
        fingerprint,
        page,
        itemsPerPage,
      },
      extra
    ) => {
      log(`Running tool: gtm_tag with action ${action}`);

      const invocation = runtime.startCall(
        auth,
        "gtm_tag",
        action,
        getGtmRequestSignal(extra)
      );
      try {
        const tagmanager = await getTagManagerClient(auth, invocation);

        if (action === "list") {
          let all: Schema$Tag[] = [];
          let currentPageToken = "";

          do {
            const response =
              await tagmanager.accounts.containers.workspaces.tags.list({
                pageToken: currentPageToken,
                parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
              });
            if (response.data.tag) {
              all = all.concat(response.data.tag);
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
              await tagmanager.accounts.containers.workspaces.tags.create({
                parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                requestBody: createOrUpdateConfig as Schema$Tag,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "get": {
            if (!tagId) {
              throw new Error(`tagId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.tags.get({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/tags/${tagId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "update": {
            if (!tagId) {
              throw new Error(`tagId is required for ${action} action`);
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
              await tagmanager.accounts.containers.workspaces.tags.update({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/tags/${tagId}`,
                requestBody: createOrUpdateConfig as Schema$Tag,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "remove": {
            if (!tagId) {
              throw new Error(`tagId is required for ${action} action`);
            }

            await tagmanager.accounts.containers.workspaces.tags.delete({
              path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/tags/${tagId}`,
            });

            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Tag ${tagId} was successfully deleted`,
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
            if (!tagId) {
              throw new Error(`tagId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.tags.revert({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/tags/${tagId}`,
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
          `Error performing ${action} on GTM tag`,
          error
        );
      }
    }
  );
};
