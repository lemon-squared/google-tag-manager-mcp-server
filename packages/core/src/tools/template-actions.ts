import { tagmanager_v2 } from "@googleapis/tagmanager";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { CustomTemplateSchema } from "../schemas/custom-template-schema";
import type { GtmToolContext } from "../types/index";
import {
  createErrorResponse,
  getGtmRequestSignal,
  getServerGtmRuntime,
  getTagManagerClient,
  log,
  paginateArray,
} from "../utils/index";
import { importTemplateFromTpl } from "./import-template";

import Schema$CustomTemplate = tagmanager_v2.Schema$CustomTemplate;

const PayloadSchema = CustomTemplateSchema.omit({
  accountId: true,
  containerId: true,
  fingerprint: true,
  templateId: true,
  workspaceId: true,
});

const ITEMS_PER_PAGE = 20;

export const templateActions = (
  server: McpServer,
  { auth, runtime = getServerGtmRuntime(server) }: GtmToolContext
): void => {
  server.registerTool(
    "gtm_template",
    {
      description: `Performs all GTM custom template operations: create, get, list, update, remove, revert, importFromGallery, importTpl. 'importFromGallery' adds a Community Template Gallery template (github.com/<galleryOwner>/<galleryRepository>) to the workspace; the template must support the container's type (web or server). 'importTpl' creates a template from a full exported .tpl file, which is how to install a template that is not in the gallery. The 'list' action returns up to itemsPerPage items per page. An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,
      inputSchema: z.object({
        accountId: z
          .string()
          .describe(
            "The unique ID of the GTM Account containing the custom template."
          ),
        acknowledgePermissions: z
          .boolean()
          .optional()
          .describe(
            "Must be true for 'importFromGallery': confirms the user reviewed and accepts the permissions the template requests. Google rejects the import otherwise."
          ),
        action: z
          .enum([
            "create",
            "get",
            "list",
            "update",
            "remove",
            "revert",
            "importFromGallery",
            "importTpl",
          ])
          .describe(
            "The GTM custom template operation to perform. Must be one of: 'create', 'get', 'list', 'update', 'remove', 'revert', 'importFromGallery', 'importTpl'."
          ),
        containerId: z
          .string()
          .describe(
            "The unique ID of the GTM Container containing the custom template."
          ),
        createOrUpdateConfig: PayloadSchema.optional().describe(
          "Configuration for 'create' and 'update' actions. All fields correspond to the GTM custom template resource, except IDs. 'update' replaces the entire custom template — any field omitted here is deleted. Always run 'get' first and send back the complete object with your modifications applied."
        ),
        fingerprint: z
          .string()
          .optional()
          .describe(
            "The fingerprint for optimistic concurrency control. Required for 'update' and 'revert' actions."
          ),
        galleryOwner: z
          .string()
          .optional()
          .describe(
            "GitHub owner of the Community Template Gallery template, e.g. 'stape-io'. Required for 'importFromGallery' action."
          ),
        galleryRepository: z
          .string()
          .optional()
          .describe(
            "GitHub repository of the Community Template Gallery template, e.g. 'facebook-tag'. Required for 'importFromGallery' action."
          ),
        gallerySha: z
          .string()
          .optional()
          .describe(
            "Commit SHA of the gallery template version to import. Defaults to the latest version. Only used by 'importFromGallery' action."
          ),
        itemsPerPage: z
          .number()
          .min(1)
          .max(ITEMS_PER_PAGE)
          .default(ITEMS_PER_PAGE)
          .describe(
            `Number of items to return per page (1-${ITEMS_PER_PAGE}). Default: ${ITEMS_PER_PAGE}. Use lower values if experiencing response issues.`
          ),
        name: z
          .string()
          .optional()
          .describe(
            "Display name for 'importTpl'. Defaults to displayName in the .tpl ___INFO___ block."
          ),
        page: z
          .number()
          .min(1)
          .default(1)
          .describe(
            "Page number for pagination (starts from 1). Each page contains up to itemsPerPage items."
          ),
        templateData: z
          .string()
          .optional()
          .describe(
            "Full exported .tpl file text. Required for 'importTpl'. Sent as the Tag Manager templateData field."
          ),
        templateId: z
          .string()
          .optional()
          .describe(
            "The unique ID of the GTM custom template. Required for 'get', 'update', 'remove', and 'revert' actions."
          ),
        workspaceId: z
          .string()
          .describe(
            "The unique ID of the GTM Workspace containing the custom template."
          ),
      }),
    },
    async (
      {
        action,
        accountId,
        containerId,
        workspaceId,
        templateId,
        createOrUpdateConfig,
        fingerprint,
        galleryOwner,
        galleryRepository,
        gallerySha,
        acknowledgePermissions,
        templateData,
        name,
        page,
        itemsPerPage,
      },
      extra
    ) => {
      log(`Running tool: gtm_template with action ${action}`);

      const invocation = runtime.startCall(
        auth,
        "gtm_template",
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
              await tagmanager.accounts.containers.workspaces.templates.create({
                parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                requestBody: createOrUpdateConfig as Schema$CustomTemplate,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "get": {
            if (!templateId) {
              throw new Error(`templateId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.templates.get({
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/templates/${templateId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "list": {
            let all: Schema$CustomTemplate[] = [];
            let currentPageToken = "";

            do {
              const response =
                await tagmanager.accounts.containers.workspaces.templates.list({
                  pageToken: currentPageToken,
                  parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                });
              if (response.data.template) {
                all = all.concat(response.data.template);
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
            if (!templateId) {
              throw new Error(`templateId is required for ${action} action`);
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
              await tagmanager.accounts.containers.workspaces.templates.update({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/templates/${templateId}`,
                requestBody: createOrUpdateConfig as Schema$CustomTemplate,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "remove": {
            if (!templateId) {
              throw new Error(`templateId is required for ${action} action`);
            }

            await tagmanager.accounts.containers.workspaces.templates.delete({
              path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/templates/${templateId}`,
            });

            return {
              content: [
                {
                  text: JSON.stringify(
                    {
                      message: `Template ${templateId} was successfully deleted`,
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
            if (!templateId) {
              throw new Error(`templateId is required for ${action} action`);
            }

            const response =
              await tagmanager.accounts.containers.workspaces.templates.revert({
                fingerprint,
                path: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/templates/${templateId}`,
              });

            return {
              content: [
                { text: JSON.stringify(response.data, null, 2), type: "text" },
              ],
            };
          }
          case "importTpl": {
            if (!templateData) {
              throw new Error(`templateData is required for ${action} action`);
            }

            const created = await importTemplateFromTpl(
              tagmanager,
              `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
              templateData,
              name
            );

            return {
              content: [
                { text: JSON.stringify(created, null, 2), type: "text" },
              ],
            };
          }
          case "importFromGallery": {
            if (!(galleryOwner && galleryRepository)) {
              throw new Error(
                `galleryOwner and galleryRepository are required for ${action} action`
              );
            }

            if (acknowledgePermissions !== true) {
              throw new Error(
                `acknowledgePermissions must be true for ${action} action`
              );
            }

            const response =
              await tagmanager.accounts.containers.workspaces.templates.import_from_gallery(
                {
                  acknowledgePermissions,
                  galleryOwner,
                  galleryRepository,
                  gallerySha,
                  parent: `accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}`,
                }
              );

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
          `Error performing ${action} on GTM custom template`,
          error
        );
      }
    }
  );
};
