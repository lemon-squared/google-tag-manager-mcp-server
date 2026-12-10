import { tagmanager_v2 } from "@googleapis/tagmanager";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { UserPermissionSchema } from "../schemas/user-permission-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
  paginateArray,
} from "../utils/index";

import Schema$Account = tagmanager_v2.Schema$Account;
import Schema$UserPermission = tagmanager_v2.Schema$UserPermission;

const ITEMS_PER_PAGE = 50;

export const userPermissionActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_user_permission",
    {
      description: `Performs all user permission operations: create, get, list, update, remove. The 'list' action returns up to ${ITEMS_PER_PAGE} items per page. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,
      inputSchema: z.object({
        accountId: z
          .string()
          .describe(
            "The unique ID of the GTM Account containing the user permission."
          ),
        action: z
          .enum(["create", "get", "list", "update", "remove"])
          .describe(
            "The user permission operation to perform. Must be one of: 'create', 'get', 'list', 'update', 'remove'."
          ),
        createOrUpdateConfig: UserPermissionSchema.optional().describe(
          "Configuration for 'create' and 'update' actions. All fields correspond to the GTM user permission resource. 'update' replaces the entire user permission — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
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
        userPermissionId: z
          .string()
          .optional()
          .describe(
            "The unique ID of the user permission. Required for 'get', 'update', and 'remove' actions."
          ),
      }),
    },
    async (
      {
        action,
        accountId,
        userPermissionId,
        createOrUpdateConfig,
        page,
        itemsPerPage,
      },
      extra
    ) => {
      log(`Running tool: gtm_user_permission with action ${action}`);

      const invocation = runtime.startCall(
        auth,
        "gtm_user_permission",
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

            const response = await tagmanager.accounts.user_permissions.create({
              parent: `accounts/${accountId}`,
              requestBody: createOrUpdateConfig as Schema$UserPermission,
            });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "get": {
            if (!userPermissionId) {
              throw new Error(
                `userPermissionId is required for ${action} action`
              );
            }

            const response = await tagmanager.accounts.user_permissions.get({
              path: `accounts/${accountId}/user_permissions/${userPermissionId}`,
            });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "list": {
            let all: Schema$Account[] = [];
            let currentPageToken = "";

            do {
              const response = await tagmanager.accounts.user_permissions.list({
                pageToken: currentPageToken,
                parent: `accounts/${accountId}`,
              });

              if (response.data.userPermission) {
                all = all.concat(response.data.userPermission);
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
            if (!userPermissionId) {
              throw new Error(
                `userPermissionId is required for ${action} action`
              );
            }

            if (!createOrUpdateConfig) {
              throw new Error(
                `createOrUpdateConfig is required for ${action} action`
              );
            }

            const response = await tagmanager.accounts.user_permissions.update({
              path: `accounts/${accountId}/user_permissions/${userPermissionId}`,
              requestBody: createOrUpdateConfig as Schema$UserPermission,
            });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "remove": {
            if (!userPermissionId) {
              throw new Error(
                `userPermissionId is required for ${action} action`
              );
            }

            await tagmanager.accounts.user_permissions.delete({
              path: `accounts/${accountId}/user_permissions/${userPermissionId}`,
            });

            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `User permission ${userPermissionId} was successfully deleted`,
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
          `Error performing ${action} on user permission`,
          error
        );
      }
    }
  );
};
