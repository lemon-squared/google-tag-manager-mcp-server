import { z } from "zod";

export const EnvironmentTypeEnum = z.enum([
  "user",
  "live",
  "latest",
  "workspace",
]);

export const EnvironmentSchema = z.object({
  accountId: z.string().describe("GTM Account ID."),
  authorizationCode: z
    .string()
    .optional()
    .describe("The environment authorization code."),
  authorizationTimestamp: z
    .string()
    .optional()
    .describe(
      "The last update time-stamp for the authorization code. Uses RFC 3339 format."
    ),
  containerId: z.string().describe("GTM Container ID."),
  containerVersionId: z
    .string()
    .optional()
    .describe("Represents a link to a container version."),
  description: z
    .string()
    .optional()
    .describe(
      "The environment description. Can be set or changed only on USER type environments."
    ),
  enableDebug: z
    .boolean()
    .optional()
    .describe("Whether or not to enable debug by default for the environment."),
  environmentId: z
    .string()
    .optional()
    .describe("GTM Environment ID uniquely identifies the GTM Environment."),
  fingerprint: z
    .string()
    .optional()
    .describe(
      "The fingerprint of the GTM environment as computed at storage time."
    ),
  name: z
    .string()
    .optional()
    .describe(
      "The environment display name. Can be set or changed only on USER type environments."
    ),
  tagManagerUrl: z
    .string()
    .optional()
    .describe("Auto generated link to the tag manager UI."),
  type: EnvironmentTypeEnum.optional().describe(
    "The type of this environment."
  ),
  url: z
    .string()
    .optional()
    .describe("Default preview page url for the environment."),
  workspaceId: z
    .string()
    .optional()
    .describe("Represents a link to a quick preview of a workspace."),
});
