import { z } from "zod";

export const CombineConfigSchema = z.object({
  accountId: z
    .string()
    .describe("The GTM Account ID containing the containers to combine."),
  allowUserPermissionFeatureUpdate: z
    .boolean()
    .optional()
    .describe(
      "Set to true to allow user permissions to be updated during the combine operation."
    ),
  fromContainerId: z
    .string()
    .describe("The ID of the source container whose data will be merged."),
  settingSource: z
    .string()
    .optional()
    .describe(
      "Specifies the source of configuration settings after the combine."
    ),
  toContainerId: z
    .string()
    .describe("The ID of the target container to merge data into."),
});
