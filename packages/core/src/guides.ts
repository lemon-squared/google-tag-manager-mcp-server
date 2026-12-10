export const GUIDE_TOPICS = [
  "safeEditing",
  "naming",
  "audit",
  "trackingPlan",
  "consentMode",
  "serverSide",
  "lemonSignal",
] as const;

export type GuideTopic = (typeof GUIDE_TOPICS)[number];

export const GUIDES: Record<GuideTopic, string> = {
  audit: `# Container audit

Read only first. Use \`gtm_version\` \`live\`, or \`gtm_tag\` / \`gtm_trigger\` / \`gtm_variable\` \`list\` on a workspace.

Check for:

1. Unused entities: triggers no tag references, variables nothing references.
2. Paused tags and tags with no firing trigger.
3. Duplicates: two tags sending the same event to the same destination, or more than one Google tag for the same tag id.
4. Custom HTML that should be a template.
5. Hard-coded ids repeated across tags.
6. Consent left at \`notSet\` on tags that should wait for a consent type.
7. Broad triggers, such as All Pages or unfiltered clicks, on tags that only matter on a few pages.
8. Stale workspaces (\`gtm_workspace\` \`list\`) and versions without names or notes (\`gtm_version_header\` \`list\`).
9. User permissions (\`gtm_user_permission\` \`list\`) for people who no longer need access.

Report findings by severity with entity ids. Propose fixes before writing.`,

  consentMode: `# Consent Mode v2

Consent types: \`ad_storage\`, \`analytics_storage\`, \`ad_user_data\`, \`ad_personalization\`, plus \`functionality_storage\`, \`personalization_storage\`, and \`security_storage\`.

The default must be set before any tag reads it. Fire the default-consent tag on Consent Initialization - All Pages.

Google tags have built-in consent checks. Other tags do not. Give those tags \`consentSettings\` with the consent types they require.

Basic mode waits to load tags until consent is granted. Advanced mode lets Google tags load with consent denied and send cookieless pings. That choice belongs to the user.

Lemon Signal work uses topic \`lemonSignal\`. Do not import this template from the Community Gallery while that listing is still open.`,

  lemonSignal: `# Lemon Signal

Call \`gtm_signal_setup\` on the web container workspace. It does not publish.

The tool:

1. Imports \`template.tpl\` from \`lemon-squared/gtm-template-consent-mode\`. The Community Gallery listing is still open, so gallery import is not the path.
2. Creates the Lemon Signal tag on the Consent Initialization - All Pages trigger.
3. Sets the cookie name to match the site. The default is \`lemon_signal_consent\`.
4. Requires \`analytics_storage\` on each Google tag in that workspace.

Then run \`gtm_workspace\` \`quickPreview\`. Stop there until the user confirms a publish.

\`gtm_tag\` and \`gtm_gtag_config\` remain the tools for any other tag or Google tag edit.`,

  naming: `# Naming

Use \`<Type> - <Platform> - <Detail>\`.

- Tags: "GA4 - Event - purchase", "Lemon Signal - Consent - Default".
- Triggers: "CE - purchase", "Click - CTA - Book Demo".
- Variables: "DLV - ecommerce.value", "CONST - GA4 Measurement ID".

Keep ids, keys, and measurement ids in Constant variables. Group related tags, triggers, and variables with \`gtm_folder\`, one folder per vendor. Name workspaces and versions after the change they carry. Use the entity notes field for why.`,
  safeEditing: `# Safe editing

1. Never edit the live container directly. Work in a workspace: \`gtm_workspace\` \`list\`, then \`create\` a dedicated one when the change should not share the Default Workspace.
2. Read before you write. \`get\` the entity first. Every \`update\` replaces the whole entity: any field you omit is deleted. Send the complete object with your change applied, plus the \`fingerprint\` returned by \`get\`. A stale fingerprint fails. \`get\` again and retry.
3. For several related changes, prefer \`gtm_workspace\` \`bulkUpdate\`: one atomic call. New entities use temporary ids \`new_1\`, \`new_2\`, and other entities in the same request can reference those ids.
4. Check the work before a version. \`gtm_workspace\` \`getStatus\` lists changes and merge conflicts. \`quickPreview\` compiles the workspace and reports compiler errors without publishing.
5. If the container moved after the workspace was created, run \`sync\`, then \`resolveConflict\` for anything still in conflict.
6. Ship only after the user confirms: \`gtm_workspace\` \`createVersion\` (name and notes that describe the change), then \`gtm_version\` \`publish\` with the new containerVersionId and its fingerprint. Publishing affects live traffic.
7. Roll back by publishing an older version (\`gtm_version_header\` \`list\` to find it), not by hand-editing entities back.

An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.`,

  serverSide: `# Server-side tagging

A server container receives HTTP requests on your own subdomain and forwards events to vendors.

- Clients (\`gtm_client\`) claim incoming requests and turn them into event data. One client should claim each request type.
- Tags in the server container fire on that event data.
- Transformations (\`gtm_transformation\`) allow, exclude, or augment event parameters before tags see them.
- Serve the container on a first-party subdomain.
- Tag Execution Consent Settings decide whether a server tag sends always, or aborts unless the required consent type is granted.

Server tags for Meta, Snap, TikTok, and Reddit are out of scope. Those template repos do not exist yet.`,

  trackingPlan: `# Tracking plan

Agree the plan before implementation.

1. Start from the business question, then the event.
2. For each event define the trigger, the parameters, and the destinations.
3. Write the dataLayer spec the site implements.
4. Record the consent category for every destination.
5. Define QA: how the event is checked in preview before anyone publishes.

Deliver a table with these columns: event, trigger, parameters, destinations, consent, status.`,
};
