import { tagmanager_v2 } from "@googleapis/tagmanager";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { FolderSchema } from "../schemas/folder-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
  paginateArray,
} from "../utils/index";

import Schema$Folder = tagmanager_v2.Schema$Folder;

const PayloadSchema = FolderSchema.omit({
  accountId: true,
  containerId: true,
  fingerprint: true,
  folderId: true,
  workspaceId: true,
});

const ITEMS_PER_PAGE = 50;

export const folderActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_folder",
    {
      description: `Performs all folder operations: create, get, list, update, remove, revert, entities, moveEntitiesToFolder. The 'list' action returns up to ${ITEMS_PER_PAGE} items per page. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,
      inputSchema: z.object({
        accountId: z
          .string()
          .describe("The unique ID of the GTM Account containing the folder."),
        action: z
          .enum([
            "create",
            "get",
            "list",
            "update",
            "remove",
            "revert",
            "entities",
            "moveEntitiesToFolder",
          ])
          .describe(
            "The folder operation to perform. Must be one of: 'create', 'get', 'list', 'update', 'remove', 'revert', 'entities', 'moveEntitiesToFolder'."
          ),
        containerId: z
          .string()
          .describe(
            "The unique ID of the GTM Container containing the folder."
          ),
        createOrUpdateConfig: PayloadSchema.optional().describe(
          "Configuration for 'create' and 'update' actions. All fields correspond to the GTM Folder resource, except IDs. 'update' replaces the entire folder — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
        ),
        fingerprint: z
          .string()
          .optional()
          .describe(
            "The fingerprint for optimistic concurrency control. Required for 'update' and 'revert' actions."
          ),
        folderId: z
          .string()
          .optional()
          .describe(
            "The unique ID of the GTM Folder. Required for 'get', 'update', 'remove', 'revert', 'entities', and 'moveEntitiesToFolder' actions."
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
          .array(z.string())
          .optional()
          .describe(
            "The tags to be moved to the folder. Required for 'moveEntitiesToFolder' action."
          ),
        triggerId: z
          .array(z.string())
          .optional()
          .describe(
            "The triggers to be moved to the folder. Required for 'moveEntitiesToFolder' action."
          ),
        variableId: z
          .array(z.string())
          .optional()
          .describe(
            "The variables to be moved to the folder. Required for 'moveEntitiesToFolder' action."
          ),
        workspaceId: z
          .string()
          .describe(
            "The unique ID of the GTM Workspace containing the folder."
          ),
      }),
    },
    async (
      {
        action,
        accountId,
        containerId,
        workspaceId,
        folderId,
        createOrUpdateConfig,
        fingerprint,
        tagId,
        triggerId,
        variableId,
        page,
        itemsPerPage,
      },
      extra
    ) => {
      log(`Running tool: gtm_folder with action ${action}`);

      const invocation = runtime.startCall(
        auth,
        "gtm_folder",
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
              await tagmanager.accounts.containers.workspaces.folders.create({
                parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                requestBody: createOrUpdateConfig as Schema$Folder,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "get": {
            if (!folderId) {
              throw new Error(`folderId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.folders.get({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/folders/${folderId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "list": {
            let all: Schema$Folder[] = [];
            let currentPageToken = "";

            do {
              const response =
                await tagmanager.accounts.containers.workspaces.folders.list({
                  pageToken: currentPageToken,
                  parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                });

              if (response.data.folder) {
                all = all.concat(response.data.folder);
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
            if (!folderId) {
              throw new Error(`folderId is required for ${action} action`);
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
              await tagmanager.accounts.containers.workspaces.folders.update({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/folders/${folderId}`,
                requestBody: createOrUpdateConfig as Schema$Folder,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "remove": {
            if (!folderId) {
              throw new Error(`folderId is required for ${action} action`);
            }

            await tagmanager.accounts.containers.workspaces.folders.delete({
              path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/folders/${folderId}`,
            });

            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Folder ${folderId} was successfully deleted`,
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
            if (!folderId) {
              throw new Error(`folderId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.folders.revert({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/folders/${folderId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "entities": {
            if (!folderId) {
              throw new Error(`folderId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.folders.entities({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/folders/${folderId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "moveEntitiesToFolder": {
            if (!folderId) {
              throw new Error(`folderId is required for ${action} action`);
            }

            if (!(tagId || triggerId || variableId)) {
              throw new Error(
                `At least one of tagId, triggerId, or variableId is required for ${action} action`
              );
            }

            await tagmanager.accounts.containers.workspaces.folders.move_entities_to_folder(
              {
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/folders/${folderId}`,
                tagId,
                triggerId,
                variableId,
              }
            );

            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Entities moved to folder ${folderId} in workspace ${workspaceId} for container ${containerId} in account ${accountId}`,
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
          `Error performing ${action} on folder`,
          error
        );
      }
    }
  );
};
