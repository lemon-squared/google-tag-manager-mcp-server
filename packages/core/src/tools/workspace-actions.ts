import { tagmanager_v2 } from "@googleapis/tagmanager";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { BuiltInVariableSchema } from "../schemas/built-in-variable-schema";
import { ClientSchema } from "../schemas/client-schema";
import { CustomTemplateSchema } from "../schemas/custom-template-schema";
import { FolderSchema } from "../schemas/folder-schema";
import { GtagConfigSchema } from "../schemas/gtag-config-schema";
import { TagSchema } from "../schemas/tag-schema";
import { TransformationSchema } from "../schemas/transformation-schema";
import { TriggerSchema } from "../schemas/trigger-schema";
import { VariableSchema } from "../schemas/variable-schema";
import { WorkspaceSchema } from "../schemas/workspace-schema";
import { ZoneSchema } from "../schemas/zone-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
  paginateArray,
} from "../utils/index";

import Schema$Entity = tagmanager_v2.Schema$Entity;
import Schema$Workspace = tagmanager_v2.Schema$Workspace;

const EntitySchema = z
  .union([
    z.object({ tag: TagSchema }),
    z.object({ trigger: TriggerSchema }),
    z.object({ variable: VariableSchema }),
    z.object({ folder: FolderSchema }),
    z.object({ client: ClientSchema }),
    z.object({ transformation: TransformationSchema }),
    z.object({ zone: ZoneSchema }),
    z.object({ customTemplate: CustomTemplateSchema }),
    z.object({ builtInVariable: BuiltInVariableSchema }),
    z.object({ gtagConfig: GtagConfigSchema }),
    // The id emits this union once under $defs: it is used by both 'entity' and
    // 'changes', and inlining it twice would double the tool's schema size.
  ])
  .meta({ id: "GtmEntity" });

const BulkChangeSchema = z.object({
  changeStatus: z
    .enum(["added", "updated", "deleted"])
    .describe("What to do with this entity."),
  entity: EntitySchema.describe(
    "The entity, holding exactly one entity type key (tag, trigger, variable, ...). Any additional key is dropped."
  ),
});

const PayloadSchema = WorkspaceSchema.omit({
  accountId: true,
  containerId: true,
  fingerprint: true,
  workspaceId: true,
});

const ITEMS_PER_PAGE = 50;

export const workspaceActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_workspace",
    {
      description: `Performs various workspace operations including create, get, list, update, remove, createVersion, getStatus, sync, quickPreview, resolveConflict, and bulkUpdate actions. 'bulkUpdate' applies several entity changes atomically in one call. The 'list' action returns up to ${ITEMS_PER_PAGE} items per page. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,
      inputSchema: z.object({
        accountId: z
          .string()
          .describe(
            "The unique ID of the GTM Account containing the workspace."
          ),
        action: z
          .enum([
            "create",
            "get",
            "list",
            "update",
            "remove",
            "createVersion",
            "getStatus",
            "sync",
            "quickPreview",
            "resolveConflict",
            "bulkUpdate",
          ])
          .describe(
            "The workspace operation to perform. Must be one of: 'create', 'get', 'list', 'update', 'remove', 'createVersion', 'getStatus', 'sync', 'quickPreview', 'resolveConflict', 'bulkUpdate'."
          ),
        changeStatus: z
          .string()
          .optional()
          .describe(
            "The status of the change for the entity in the workspace for 'resolveConflict' action. Possible values: 'added', 'updated', 'deleted', 'none'."
          ),
        changes: z
          .array(BulkChangeSchema)
          .optional()
          .describe(
            "The entity changes for 'bulkUpdate' action, applied atomically. Each item is { changeStatus, entity }, e.g. { changeStatus: 'added', entity: { trigger: {...} } }. New entities must use unique temporary IDs of the form 'new_1', 'new_2', ... in their ID field; other entities in the same request can reference them by that ID (e.g. a new tag's firingTriggerId). Updated entities are full replacements - send the complete entity from 'get', including its fingerprint."
          ),
        containerId: z
          .string()
          .describe(
            "The unique ID of the GTM Container containing the workspace."
          ),
        createOrUpdateConfig: PayloadSchema.optional().describe(
          "Configuration for 'create' and 'update' actions. All fields correspond to the GTM workspace resource, except IDs. 'update' replaces the entire workspace — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
        ),
        entity: EntitySchema.optional().describe(
          "The resolved entity for 'resolveConflict' action."
        ),
        fingerprint: z
          .string()
          .optional()
          .describe(
            "Fingerprint for optimistic concurrency control. Required for 'update' and 'resolveConflict' actions."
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
          .optional()
          .describe(
            "The unique ID of the GTM Workspace. Required for all actions except 'create' and 'list'."
          ),
      }),
    },
    async (
      {
        action,
        accountId,
        containerId,
        workspaceId,
        createOrUpdateConfig,
        fingerprint,
        entity,
        changeStatus,
        changes,
        page,
        itemsPerPage,
      },
      extra
    ): Promise<CallToolResult> => {
      log(
        `Running tool: gtm_workspace for action '${action}' on account ${accountId}, container ${containerId}${
          workspaceId ? `, workspace ${workspaceId}` : ""
        }`
      );

      const invocation = runtime.startCall(
        auth,
        "gtm_workspace",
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
              await tagmanager.accounts.containers.workspaces.create({
                parent: `accounts/${accountId}/containers/${containerId}`,
                requestBody: createOrUpdateConfig as Schema$Workspace,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }

          case "get": {
            if (!workspaceId) {
              throw new Error(`workspaceId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.get({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }

          case "list": {
            let all: Schema$Workspace[] = [];
            let currentPageToken = "";

            do {
              const response =
                await tagmanager.accounts.containers.workspaces.list({
                  pageToken: currentPageToken,
                  parent: `accounts/${accountId}/containers/${containerId}`,
                });

              if (response.data.workspace) {
                all = all.concat(response.data.workspace);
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
            if (!workspaceId) {
              throw new Error(`workspaceId is required for ${action} action`);
            }

            if (!createOrUpdateConfig) {
              throw new Error(
                `createOrUpdateConfig is required for ${action} action`
              );
            }

            const response =
              await tagmanager.accounts.containers.workspaces.update({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                requestBody: createOrUpdateConfig as Schema$Workspace,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }

          case "remove": {
            if (!workspaceId) {
              throw new Error(`workspaceId is required for ${action} action`);
            }

            await tagmanager.accounts.containers.workspaces.delete({
              path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
            });

            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Workspace ${workspaceId} removed successfully from container ${containerId} for account ${accountId}`,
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

          case "createVersion": {
            if (!workspaceId) {
              throw new Error(`workspaceId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.create_version({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                requestBody: createOrUpdateConfig || {},
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }

          case "getStatus": {
            if (!workspaceId) {
              throw new Error(`workspaceId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.getStatus({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }

          case "sync": {
            if (!workspaceId) {
              throw new Error(`workspaceId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.sync({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }

          case "quickPreview": {
            if (!workspaceId) {
              throw new Error(`workspaceId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.quick_preview({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }

          case "resolveConflict": {
            if (!workspaceId) {
              throw new Error(`workspaceId is required for ${action} action`);
            }

            if (!fingerprint) {
              throw new Error(`fingerprint is required for ${action} action`);
            }

            if (!entity) {
              throw new Error(`entity is required for ${action} action`);
            }

            if (!changeStatus) {
              throw new Error(`changeStatus is required for ${action} action`);
            }

            const entityName = Object.keys(entity);

            await tagmanager.accounts.containers.workspaces.resolve_conflict({
              fingerprint,
              path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
              requestBody: {
                changeStatus,
                // @ts-expect-error
                [entityName[0]]: entity[entityName[0]],
              } as Schema$Entity,
            });

            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Conflict resolved in workspace ${workspaceId} for account ${accountId}`,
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

          case "bulkUpdate": {
            if (!workspaceId) {
              throw new Error(`workspaceId is required for ${action} action`);
            }

            if (!changes?.length) {
              throw new Error(`changes is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.bulk_update({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                requestBody: {
                  changes: changes.map(
                    ({ changeStatus: itemStatus, entity: itemEntity }) =>
                      ({
                        changeStatus: itemStatus,
                        ...itemEntity,
                      }) as Schema$Entity
                  ),
                },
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
          `Error performing ${action} action on workspace${
            workspaceId ? ` ${workspaceId}` : ""
          } in container ${containerId} for account ${accountId}`,
          error
        );
      }
    }
  );
};
