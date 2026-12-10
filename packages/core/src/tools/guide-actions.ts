import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { GUIDE_TOPICS, GUIDES, type GuideTopic } from "../guides";
import { log } from "../utils/log";

const topics = GUIDE_TOPICS;

export const guideActions = (server: McpServer): void => {
  server.registerTool(
    "gtm_guide",
    {
      description:
        "Returns Google Tag Manager guidance as markdown. Read the matching topic before planning a change: safeEditing, naming, audit, trackingPlan, consentMode, serverSide, lemonSignal. Makes no API calls.",
      inputSchema: z.object({
        topic: z
          .enum(topics)
          .describe(
            `Guidance topic. One of: ${topics.map((topic) => `'${topic}'`).join(", ")}.`
          ),
      }),
    },
    ({ topic }): CallToolResult => {
      log(`Running tool: gtm_guide with topic ${topic}`);
      const text = GUIDES[topic as GuideTopic];
      return { content: [{ text, type: "text" }] };
    }
  );
};
