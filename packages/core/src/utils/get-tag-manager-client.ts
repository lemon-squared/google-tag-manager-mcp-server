import { tagmanager } from "@googleapis/tagmanager";
import type { GtmAuthProvider } from "../types/index";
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
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal: invocation?.signal,
      version: "v2",
    });
  } catch (error) {
    log("Error creating Tag Manager client:", error);
    throw error;
  }
}
