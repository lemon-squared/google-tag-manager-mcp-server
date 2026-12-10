import type { tagmanager_v2 } from "@googleapis/tagmanager";
import type { TagManagerClient } from "../utils/get-tag-manager-client";

type Schema$CustomTemplate = tagmanager_v2.Schema$CustomTemplate;

const NEXT_TEMPLATE_SECTION = /\n___[A-Z0-9_]+___\n/;

export function displayNameFromTpl(templateData: string): string | undefined {
  const marker = "___INFO___";
  const infoIndex = templateData.indexOf(marker);
  if (infoIndex < 0) {
    return undefined;
  }

  const after = templateData.slice(infoIndex + marker.length);
  const nextHeader = after.search(NEXT_TEMPLATE_SECTION);
  const block = (nextHeader >= 0 ? after.slice(0, nextHeader) : after).trim();
  const info = JSON.parse(block) as { displayName?: string };
  const name = info.displayName?.trim();
  return name || undefined;
}

export async function importTemplateFromTpl(
  client: TagManagerClient,
  parent: string,
  templateData: string,
  name?: string
): Promise<Schema$CustomTemplate> {
  const resolvedName = name?.trim() || displayNameFromTpl(templateData);
  if (!resolvedName) {
    throw new Error(
      "template name is required when the .tpl file has no displayName."
    );
  }

  const response = await client.accounts.containers.workspaces.templates.create(
    {
      parent,
      requestBody: {
        name: resolvedName,
        templateData,
      },
    }
  );

  return response.data;
}
