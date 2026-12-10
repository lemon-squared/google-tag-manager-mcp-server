import { z } from "zod";
import { ParameterSchema } from "./parameter-schema";

export const TransformationSchema = z.object({
  accountId: z.string().describe("GTM Account ID."),
  containerId: z.string().describe("GTM Container ID."),
  fingerprint: z
    .string()
    .optional()
    .describe(
      "The fingerprint of the GTM Transformation as computed at storage time. This value is recomputed whenever the transformation is modified."
    ),
  name: z.string().optional().describe("Transformation display name."),
  notes: z
    .string()
    .optional()
    .describe(
      "User notes on how to apply this transformation in the container."
    ),
  parameter: z
    .array(ParameterSchema)
    .optional()
    .describe("The transformation's parameters."),
  parentFolderId: z.string().optional().describe("Parent folder id."),
  tagManagerUrl: z
    .string()
    .optional()
    .describe("Auto generated link to the tag manager UI."),
  transformationId: z
    .string()
    .optional()
    .describe(
      "The Transformation ID uniquely identifies the GTM transformation."
    ),
  type: z.string().optional().describe("Transformation type."),
  workspaceId: z.string().describe("GTM Workspace ID."),
});
