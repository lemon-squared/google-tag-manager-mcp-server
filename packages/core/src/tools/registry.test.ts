import { describe, expect, test } from "bun:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createGtmMcpServer } from "../create-gtm-mcp-server";
import { GUIDE_TOPICS, GUIDES } from "../guides";
import {
  LEMON_SIGNAL_TEMPLATE_NAME,
  LEMON_SIGNAL_TEMPLATE_SHA,
  loadLemonSignalTemplate,
} from "../templates/lemon-signal-template";
import { displayNameFromTpl } from "./import-template";

const toolNames = [
  "gtm_account",
  "gtm_container",
  "gtm_workspace",
  "gtm_tag",
  "gtm_trigger",
  "gtm_variable",
  "gtm_built_in_variable",
  "gtm_folder",
  "gtm_template",
  "gtm_client",
  "gtm_transformation",
  "gtm_zone",
  "gtm_environment",
  "gtm_version",
  "gtm_version_header",
  "gtm_gtag_config",
  "gtag_destination",
  "gtm_user_permission",
  "gtm_guide",
  "gtm_auth_status",
  "gtm_signal_setup",
];

const editInvariant =
  "An update replaces the whole entity. Send the fingerprint from get. Edit in a workspace, not the live container.";

async function connect() {
  const server = createGtmMcpServer({
    auth: { getAccessToken: async () => "test-access-token" },
  });
  const client = new Client({ name: "gtm-test", version: "0.0.0" });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

describe("gtm mcp server", () => {
  test("registers the container tools, guide, and signal setup", async () => {
    const harness = await connect();
    try {
      const listed = await harness.client.listTools();
      const names = listed.tools.map((tool) => tool.name).sort();
      expect(names).toEqual([...toolNames].sort());

      for (const name of [
        "gtm_tag",
        "gtm_trigger",
        "gtm_variable",
        "gtm_template",
        "gtm_account",
      ]) {
        const tool = listed.tools.find((item) => item.name === name);
        expect(tool?.description).toContain(editInvariant);
      }

      const template = listed.tools.find(
        (tool) => tool.name === "gtm_template"
      );
      expect(JSON.stringify(template?.inputSchema)).toContain("importTpl");
      expect(
        JSON.stringify(
          listed.tools.find((tool) => tool.name === "gtm_tag")?.inputSchema
        )
      ).not.toContain("fresh");
    } finally {
      await harness.close();
    }
  });

  test("gtm_guide returns every topic without calling Google", async () => {
    const harness = await connect();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = () => {
      throw new Error("gtm_guide must not call Google");
    };
    try {
      for (const topic of GUIDE_TOPICS) {
        const result = await harness.client.callTool({
          arguments: { topic },
          name: "gtm_guide",
        });
        const text = result.content?.find((block) => block.type === "text");
        expect(text && "text" in text ? text.text : "").toContain(
          GUIDES[topic].slice(0, 24)
        );
      }

      const lemon = await harness.client.callTool({
        arguments: { topic: "lemonSignal" },
        name: "gtm_guide",
      });
      expect(JSON.stringify(lemon)).toContain("gtm_signal_setup");
    } finally {
      globalThis.fetch = originalFetch;
      await harness.close();
    }
  });
});

describe("lemon signal template", () => {
  test("vendored tpl matches the pinned consent-mode template", () => {
    const template = loadLemonSignalTemplate();
    expect(LEMON_SIGNAL_TEMPLATE_SHA).toBe(
      "ac36e45e3b19cc0f2d7e08e36587ae02d75d2df5"
    );
    expect(template).toContain("___INFO___");
    expect(displayNameFromTpl(template)).toBe(LEMON_SIGNAL_TEMPLATE_NAME);
  });
});
