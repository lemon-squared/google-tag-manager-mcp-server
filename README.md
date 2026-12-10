# Tag Manager MCP

Local stdio MCP server for the Google Tag Manager API. Container tools, `gtm_guide`, and `gtm_signal_setup` live in `packages/core`. The CLI in `packages/cli` is what Cursor runs. A hosted OAuth worker is not in this repo yet.

Resource tools and schemas are adapted from [stape-io/google-tag-manager-mcp-server](https://github.com/stape-io/google-tag-manager-mcp-server) 6.0.1 (Apache-2.0). This server does not include that project's snapshot cache or quota scheduler.

The Analytics MCP is [lemon-squared/google-analytics-mcp](https://github.com/lemon-squared/google-analytics-mcp). The Business Profile MCP is [lemon-squared/google-business-profile-mcp-server](https://github.com/lemon-squared/google-business-profile-mcp-server). Tracker: [docs/RESUME.md](docs/RESUME.md).

## Credentials

One environment variable, `GTM_CREDENTIALS`:

1. Service account key JSON, or a path to that file. Optional `subject` in the same JSON impersonates a Workspace user.
2. JSON with `client_id`, `client_secret`, and `refresh_token`.
3. A short-lived access token string.

Do not commit the value, and do not put it in a committed `.cursor/mcp.json`.

## Cursor

User-level config is `~/.cursor/mcp.json`, so every project can see the server. The short server key avoids client name limits.

```json
{
  "mcpServers": {
    "gtm": {
      "command": "bun",
      "args": ["/Users/dm/Developer/google-tag-manager-mcp-server/packages/cli/src/index.ts"],
      "env": {
        "GTM_CREDENTIALS": "/absolute/path/to/credential.json"
      }
    }
  }
}
```

The playbook for when to call the server is `skills/google-tag-manager/SKILL.md`. Install that same file at `~/.cursor/skills/google-tag-manager/SKILL.md` so client projects load it. The long guidance is the `gtm_guide` tool, not the skill.

## Scripts

- `bun run start` runs the CLI
- `bun test` checks credential detection, tool registration, and the guide
- `bun run format` formats with Ultracite
- `bun run check` lints
