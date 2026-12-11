import { tagmanager } from "@googleapis/tagmanager";
import type { GtmAuthProvider } from "../types/index";
import { getGtmRetryOptions } from "./gtm-request-policy";
import { log } from "./log";
import type { GtmInvocation } from "./runtime";

export type TagManagerClient = ReturnType<typeof tagmanager>;

export async function getTagManagerClient(
  auth: GtmAuthProvider,
  invocation?: GtmInvocation
): Promise<TagManagerClient> {
  try {
    const token = await auth.getAccessToken();

    return tagmanager({
      adapter: invocation?.adapter,
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal: invocation?.signal,
      version: "v2",
      ...(invocation
        ? getGtmRetryOptions(Boolean(invocation.managesRetries))
        : {}),
    });
  } catch (error) {
    log("Error creating Tag Manager client:", error);
    throw error;
  }
}
