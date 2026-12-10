import { z } from "zod";
import { BuiltInVariableSchema } from "./built-in-variable-schema";
import { ClientSchema } from "./client-schema";
import { ContainerSchema } from "./container-schema";
import { CustomTemplateSchema } from "./custom-template-schema";
import { FolderSchema } from "./folder-schema";
import { GtagConfigSchema } from "./gtag-config-schema";
import { TagSchema } from "./tag-schema";
import { TransformationSchema } from "./transformation-schema";
import { TriggerSchema } from "./trigger-schema";
import { VariableSchema } from "./variable-schema";
import { ZoneSchema } from "./zone-schema";

export const ContainerVersionSchema = z.object({
  accountId: z.string().optional().describe("GTM Account ID."),
  builtInVariable: z
    .array(BuiltInVariableSchema)
    .optional()
    .describe(
      "The built-in variables in the container that this version was taken from."
    ),
  client: z
    .array(ClientSchema)
    .optional()
    .describe("The clients in the container that this version was taken from."),
  container: ContainerSchema.optional().describe(
    "The container that this version was taken from."
  ),
  containerId: z.string().optional().describe("GTM Container ID."),
  containerVersionId: z
    .string()
    .optional()
    .describe(
      "The Container Version ID uniquely identifies the GTM Container Version."
    ),
  customTemplate: z
    .array(CustomTemplateSchema)
    .optional()
    .describe(
      "The custom templates in the container that this version was taken from."
    ),
  deleted: z
    .boolean()
    .optional()
    .describe(
      "A value of true indicates this container version has been deleted."
    ),
  description: z.string().optional().describe("Container version description."),
  folder: z
    .array(FolderSchema)
    .optional()
    .describe("The folders in the container that this version was taken from."),
  gtagConfig: z
    .array(GtagConfigSchema)
    .optional()
    .describe(
      "The Google tag configs in the container that this version was taken from."
    ),
  name: z.string().optional().describe("Container version display name."),
  tag: z
    .array(TagSchema)
    .optional()
    .describe("The tags in the container that this version was taken from."),
  tagManagerUrl: z
    .string()
    .optional()
    .describe("Auto generated link to the tag manager UI."),
  transformation: z
    .array(TransformationSchema)
    .optional()
    .describe(
      "The transformations in the container that this version was taken from."
    ),
  trigger: z
    .array(TriggerSchema)
    .optional()
    .describe(
      "The triggers in the container that this version was taken from."
    ),
  variable: z
    .array(VariableSchema)
    .optional()
    .describe(
      "The variables in the container that this version was taken from."
    ),
  zone: z
    .array(ZoneSchema)
    .optional()
    .describe("The zones in the container that this version was taken from."),
});
