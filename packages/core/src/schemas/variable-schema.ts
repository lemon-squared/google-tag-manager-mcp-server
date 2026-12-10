import { z } from "zod";
import { ParameterSchema } from "./parameter-schema";

export const CaseConversionTypeEnum = z.enum([
  "none",
  "lowercase",
  "uppercase",
]);

export const DecimalSeparatorTypeEnum = z.enum([
  "decimalSeparatorTypeUnspecified",
  "period",
  "comma",
  "automatic",
]);

const VariableFormatValueSchema = z.object({
  caseConversionType: CaseConversionTypeEnum.optional().describe(
    "The option to convert a string-type variable value to either lowercase or uppercase."
  ),
  convertFalseToValue: ParameterSchema.optional().describe(
    "The value to convert if a variable value is false."
  ),
  convertNullToValue: ParameterSchema.optional().describe(
    "The value to convert if a variable value is null."
  ),
  convertToBoolean: z
    .boolean()
    .optional()
    .describe("The option to convert a variable value to a boolean."),
  convertToNumber: DecimalSeparatorTypeEnum.optional().describe(
    "The option to convert a variable value to a number."
  ),
  convertTrueToValue: ParameterSchema.optional().describe(
    "The value to convert if a variable value is true."
  ),
  convertUndefinedToValue: ParameterSchema.optional().describe(
    "The value to convert if a variable value is undefined."
  ),
});

export const VariableSchema = z.object({
  accountId: z.string().describe("GTM Account ID."),
  containerId: z.string().describe("GTM Container ID."),
  disablingTriggerId: z
    .array(z.string())
    .optional()
    .describe(
      "For mobile containers only: A list of trigger IDs for disabling conditional variables; the variable is enabled if one of the enabling triggers is true while all the disabling triggers are false. Treated as an unordered set."
    ),
  enablingTriggerId: z
    .array(z.string())
    .optional()
    .describe(
      "For mobile containers only: A list of trigger IDs for enabling conditional variables; the variable is enabled if one of the enabling triggers is true while all the disabling triggers are false. Treated as an unordered set."
    ),
  fingerprint: z
    .string()
    .optional()
    .describe(
      "The fingerprint of the GTM Variable as computed at storage time. This value is recomputed whenever the variable is modified."
    ),
  formatValue: VariableFormatValueSchema.optional().describe(
    "Options to convert a variable value to another value."
  ),
  name: z.string().optional().describe("Variable display name."),
  notes: z
    .string()
    .optional()
    .describe("User notes on how to apply this variable in the container."),
  parameter: z
    .array(ParameterSchema)
    .optional()
    .describe("The variable's parameters."),
  parentFolderId: z.string().optional().describe("Parent folder id."),
  scheduleEndMs: z
    .string()
    .optional()
    .describe("The end timestamp in milliseconds to schedule a variable."),
  scheduleStartMs: z
    .string()
    .optional()
    .describe("The start timestamp in milliseconds to schedule a variable."),
  tagManagerUrl: z
    .string()
    .optional()
    .describe("Auto generated link to the tag manager UI."),
  type: z.string().optional().describe("Variable type."),
  variableId: z
    .string()
    .optional()
    .describe("The Variable ID uniquely identifies the GTM Variable."),
  workspaceId: z.string().describe("GTM Workspace ID."),
});
