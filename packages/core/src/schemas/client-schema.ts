import { z } from "zod";
import { ParameterSchema } from "./parameter-schema";

/**
 * Client resource schema fields (all fields, including IDs and metadata)
 * https://developers.google.com/tag-platform/tag-manager/api/reference/rest/v2/accounts.containers.workspaces.clients#Client
 */
export const ClientSchema = z.object({
  accountId: z.string().describe("GTM Account ID."),
  clientId: z
    .string()
    .optional()
    .describe("The Client ID uniquely identifies the GTM Client."),
  containerId: z.string().describe("GTM Container ID."),
  fingerprint: z
    .string()
    .optional()
    .describe(
      "The fingerprint of the GTM Client as computed at storage time. This value is recomputed whenever the client is modified."
    ),
  name: z.string().optional().describe("Client display name."),
  notes: z
    .string()
    .optional()
    .describe("User notes on how to apply this tag in the container."),
  parameter: z
    .array(ParameterSchema)
    .optional()
    .describe("The client's parameters."),
  parentFolderId: z.string().optional().describe("Parent folder id."),
  priority: z
    .number()
    .optional()
    .describe("Priority determines relative firing order."),
  tagManagerUrl: z
    .string()
    .optional()
    .describe("Auto generated link to the tag manager UI."),
  type: z.string().optional().describe("Client type."),
  workspaceId: z.string().describe("GTM Workspace ID."),
});
