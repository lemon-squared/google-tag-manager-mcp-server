import { z } from "zod";

export const FolderSchema = z.object({
  accountId: z.string().describe("GTM Account ID."),
  containerId: z.string().describe("GTM Container ID."),
  fingerprint: z
    .string()
    .optional()
    .describe(
      "The fingerprint of the GTM Folder as computed at storage time. This value is recomputed whenever the folder is modified."
    ),
  folderId: z
    .string()
    .optional()
    .describe("The Folder ID uniquely identifies the GTM Folder."),
  name: z.string().optional().describe("Folder display name."),
  notes: z
    .string()
    .optional()
    .describe("User notes on how to apply this folder in the container."),
  tagManagerUrl: z
    .string()
    .optional()
    .describe("Auto generated link to the tag manager UI."),
  workspaceId: z.string().describe("GTM Workspace ID."),
});
