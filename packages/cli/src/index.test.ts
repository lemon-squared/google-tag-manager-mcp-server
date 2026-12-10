import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";

describe("stdio cli", () => {
  test("exits before speaking MCP when GTM_CREDENTIALS is missing", () => {
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => key !== "GTM_CREDENTIALS")
    );

    const result = spawnSync("bun", ["packages/cli/src/index.ts"], {
      cwd: new URL("../../../", import.meta.url).pathname,
      encoding: "utf8",
      env,
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("GTM_CREDENTIALS");
  });
});
