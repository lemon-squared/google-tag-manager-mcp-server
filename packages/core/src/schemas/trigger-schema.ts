import { z } from "zod";
import { ConditionSchema } from "./condition-schema";
import { ParameterSchema } from "./parameter-schema";

export const TriggerSchema = z.object({
  accountId: z.string().describe("GTM Account ID."),
  autoEventFilter: z
    .array(ConditionSchema)
    .optional()
    .describe("The trigger's auto event filter conditions."),
  checkValidation: ParameterSchema.optional().describe(
    "Whether or not to only fire tags if the form submit or link click event is not cancelled by some other event handler. Only valid for Form Submission and Link Click triggers."
  ),
  containerId: z.string().describe("GTM Container ID."),
  continuousTimeMinMilliseconds: ParameterSchema.optional().describe(
    "A visibility trigger minimum continuous visible time (ms). Only valid for AMP Visibility trigger."
  ),
  customEventFilter: z
    .array(ConditionSchema)
    .optional()
    .describe("The trigger's custom event filter conditions."),
  eventName: ParameterSchema.optional().describe(
    "Name of the GTM event that is fired. Only valid for Timer triggers."
  ),
  filter: z
    .array(ConditionSchema)
    .optional()
    .describe("The trigger's filter conditions."),
  fingerprint: z
    .string()
    .optional()
    .describe(
      "The fingerprint of the GTM Trigger as computed at storage time. This value is recomputed whenever the trigger is modified."
    ),
  horizontalScrollPercentageList: ParameterSchema.optional().describe(
    "List of integer percentage values for scroll triggers. Fires when each percentage is reached when scrolled horizontally. Only valid for AMP scroll triggers."
  ),
  interval: ParameterSchema.optional().describe(
    "Time between triggering recurring Timer Events (in ms). Only valid for Timer triggers."
  ),
  intervalSeconds: ParameterSchema.optional().describe(
    "Time between Timer Events to fire (in seconds). Only valid for AMP Timer trigger."
  ),
  limit: ParameterSchema.optional().describe(
    "Limit of the number of GTM events this Timer Trigger will fire. Only valid for Timer triggers."
  ),
  maxTimerLengthSeconds: ParameterSchema.optional().describe(
    "Max time to fire Timer Events (in seconds). Only valid for AMP Timer trigger."
  ),
  name: z.string().optional().describe("Trigger display name."),
  notes: z
    .string()
    .optional()
    .describe("User notes on how to apply this trigger in the container."),
  parameter: z
    .array(ParameterSchema)
    .optional()
    .describe("Additional parameters for the trigger."),
  parentFolderId: z.string().optional().describe("Parent folder id."),
  selector: ParameterSchema.optional().describe(
    "A click trigger CSS selector. Only valid for AMP Click trigger."
  ),
  tagManagerUrl: z
    .string()
    .optional()
    .describe("Auto generated link to the tag manager UI."),
  totalTimeMinMilliseconds: ParameterSchema.optional().describe(
    "A visibility trigger minimum total visible time (ms). Only valid for AMP Visibility trigger."
  ),
  triggerId: z
    .string()
    .optional()
    .describe("The Trigger ID uniquely identifies the GTM Trigger."),
  type: z.string().optional().describe("Trigger type."),
  uniqueTriggerId: ParameterSchema.optional().describe(
    "Globally unique id of the trigger that auto-generates this (a Form Submit, Link Click or Timer listener) if any. Only valid for Form Submit, Link Click and Timer triggers."
  ),
  verticalScrollPercentageList: ParameterSchema.optional().describe(
    "List of integer percentage values for scroll triggers. Fires when each percentage is reached when scrolled vertically. Only valid for AMP scroll triggers."
  ),
  visibilitySelector: ParameterSchema.optional().describe(
    "A visibility trigger CSS selector. Only valid for AMP Visibility trigger."
  ),
  visiblePercentageMax: ParameterSchema.optional().describe(
    "A visibility trigger maximum percent visibility. Only valid for AMP Visibility trigger."
  ),
  visiblePercentageMin: ParameterSchema.optional().describe(
    "A visibility trigger minimum percent visibility. Only valid for AMP Visibility trigger."
  ),
  waitForTags: ParameterSchema.optional().describe(
    "Whether or not to delay form submissions or link opening until all of the tags have fired. Only valid for Form Submission and Link Click triggers."
  ),
  waitForTagsTimeout: ParameterSchema.optional().describe(
    "How long to wait (in ms) for tags to fire when 'waits_for_tags' above evaluates to true. Only valid for Form Submission and Link Click triggers."
  ),
  workspaceId: z.string().describe("GTM Workspace ID."),
});
