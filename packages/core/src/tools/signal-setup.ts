import type { tagmanager_v2 } from "@googleapis/tagmanager";
import {
  CONSENT_INITIALIZATION_TRIGGER_NAME,
  LEMON_SIGNAL_COOKIE_NAME,
  LEMON_SIGNAL_TAG_NAME,
  LEMON_SIGNAL_TEMPLATE_NAME,
  loadLemonSignalTemplate,
} from "../templates/lemon-signal-template";
import type { TagManagerClient } from "../utils/get-tag-manager-client";
import { importTemplateFromTpl } from "./import-template";

type Schema$Tag = tagmanager_v2.Schema$Tag;
type Schema$Parameter = tagmanager_v2.Schema$Parameter;
type Schema$Trigger = tagmanager_v2.Schema$Trigger;
type Schema$CustomTemplate = tagmanager_v2.Schema$CustomTemplate;

const READ_ONLY_TAG_FIELDS = new Set([
  "path",
  "accountId",
  "containerId",
  "workspaceId",
  "tagId",
  "fingerprint",
  "tagManagerUrl",
]);

export interface LemonSignalSetupInput {
  accountId: string;
  containerId: string;
  cookieName?: string;
  workspaceId: string;
}

export interface LemonSignalSetupResult {
  googleTags: Schema$Tag[];
  note?: string;
  tag: Schema$Tag;
  template: Schema$CustomTemplate;
  trigger: Schema$Trigger;
}

function workspaceParent(input: LemonSignalSetupInput): string {
  return `accounts/${input.accountId}/containers/${input.containerId}/workspaces/${input.workspaceId}`;
}

async function listAll<T>(
  load: (pageToken: string) => Promise<{
    items?: T[] | null;
    nextPageToken?: string | null;
  }>
): Promise<T[]> {
  const items: T[] = [];
  let pageToken = "";
  do {
    const page = await load(pageToken);
    if (page.items) {
      items.push(...page.items);
    }
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  return items;
}

function editableTag(tag: Schema$Tag): Schema$Tag {
  return Object.fromEntries(
    Object.entries(tag).filter(([key]) => !READ_ONLY_TAG_FIELDS.has(key))
  );
}

function customTemplateTagType(
  containerId: string,
  templateId: string
): string {
  return `cvt_${containerId}_${templateId}`;
}

function withCookieName(
  parameters: Schema$Parameter[] | undefined,
  cookieName: string
): Schema$Parameter[] {
  const kept = (parameters ?? []).filter(
    (parameter) => parameter.key !== "cookieName"
  );
  return [...kept, { key: "cookieName", type: "template", value: cookieName }];
}

function consentValues(parameter: Schema$Parameter | undefined): string[] {
  return (parameter?.list ?? [])
    .map((item) => item.value)
    .filter((value): value is string => Boolean(value));
}

function withAnalyticsStorage(tag: Schema$Tag): Schema$Tag {
  const existing = consentValues(tag.consentSettings?.consentType);
  const values = existing.includes("analytics_storage")
    ? existing
    : [...existing, "analytics_storage"];

  return {
    ...editableTag(tag),
    consentSettings: {
      consentStatus: "needed",
      consentType: {
        list: values.map((value) => ({ type: "template", value })),
        type: "list",
      },
    },
  };
}

async function updateTag(
  client: TagManagerClient,
  parent: string,
  tag: Schema$Tag,
  requestBody: Schema$Tag
): Promise<Schema$Tag> {
  if (!(tag.tagId && tag.fingerprint)) {
    throw new Error(
      `Tag ${tag.name ?? tag.tagId ?? "(unknown)"} is missing tagId or fingerprint.`
    );
  }

  const response = await client.accounts.containers.workspaces.tags.update({
    fingerprint: tag.fingerprint,
    path: `${parent}/tags/${tag.tagId}`,
    requestBody,
  });
  return response.data;
}

export async function setupLemonSignal(
  client: TagManagerClient,
  input: LemonSignalSetupInput
): Promise<LemonSignalSetupResult> {
  const parent = workspaceParent(input);
  const cookieName = input.cookieName?.trim() || LEMON_SIGNAL_COOKIE_NAME;

  const templates = await listAll<Schema$CustomTemplate>((pageToken) =>
    client.accounts.containers.workspaces.templates
      .list({ pageToken, parent })
      .then((response) => ({
        items: response.data.template,
        nextPageToken: response.data.nextPageToken,
      }))
  );

  let template = templates.find(
    (item) => item.name === LEMON_SIGNAL_TEMPLATE_NAME
  );
  if (!template) {
    template = await importTemplateFromTpl(
      client,
      parent,
      loadLemonSignalTemplate()
    );
  }
  if (!template.templateId) {
    throw new Error("Imported Lemon Signal template has no templateId.");
  }

  const triggers = await listAll<Schema$Trigger>((pageToken) =>
    client.accounts.containers.workspaces.triggers
      .list({ pageToken, parent })
      .then((response) => ({
        items: response.data.trigger,
        nextPageToken: response.data.nextPageToken,
      }))
  );

  let trigger =
    triggers.find(
      (item) => item.name === CONSENT_INITIALIZATION_TRIGGER_NAME
    ) ?? triggers.find((item) => item.type === "consentInit");

  if (!trigger) {
    const created = await client.accounts.containers.workspaces.triggers.create(
      {
        parent,
        requestBody: {
          name: CONSENT_INITIALIZATION_TRIGGER_NAME,
          type: "consentInit",
        },
      }
    );
    trigger = created.data;
  }
  if (!trigger.triggerId) {
    throw new Error("Consent Initialization trigger has no triggerId.");
  }

  const tagType = customTemplateTagType(input.containerId, template.templateId);
  const tags = await listAll<Schema$Tag>((pageToken) =>
    client.accounts.containers.workspaces.tags
      .list({ pageToken, parent })
      .then((response) => ({
        items: response.data.tag,
        nextPageToken: response.data.nextPageToken,
      }))
  );

  const existingTag = tags.find(
    (item) => item.name === LEMON_SIGNAL_TAG_NAME || item.type === tagType
  );
  const tagBody: Schema$Tag = {
    ...(existingTag ? editableTag(existingTag) : {}),
    firingTriggerId: [trigger.triggerId],
    name: LEMON_SIGNAL_TAG_NAME,
    parameter: withCookieName(existingTag?.parameter, cookieName),
    type: tagType,
  };

  const tag = existingTag
    ? await updateTag(client, parent, existingTag, tagBody)
    : (
        await client.accounts.containers.workspaces.tags.create({
          parent,
          requestBody: tagBody,
        })
      ).data;

  const googleTagSources = tags.filter((item) => item.type === "googtag");
  const googleTags: Schema$Tag[] = [];
  for (const googleTag of googleTagSources) {
    googleTags.push(
      await updateTag(
        client,
        parent,
        googleTag,
        withAnalyticsStorage(googleTag)
      )
    );
  }

  return {
    googleTags,
    tag,
    template,
    trigger,
    ...(googleTags.length === 0
      ? {
          note: "No Google tag (type googtag) was in this workspace, so analytics_storage was not set.",
        }
      : {}),
  };
}
