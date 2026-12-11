# Tag Manager MCP

MCP server for the Google Tag Manager API. Container tools, `gtm_guide`, and `gtm_signal_setup` live in `packages/core`. The CLI in `packages/cli` is what Cursor runs locally. `apps/worker` is the same server behind Google OAuth, for a URL client.

Resource tools and schemas are adapted from [stape-io/google-tag-manager-mcp-server](https://github.com/stape-io/google-tag-manager-mcp-server) 6.0.1 (Apache-2.0). Tag, trigger, and variable lists keep a 30-second snapshot. Google calls can be paced so a shared project stays under its quota. The worker writes every usage event to Analytics Engine.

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

## Hosted OAuth

`apps/worker` is deployed at `https://lemon-squared-gtm-mcp.lemonsquaredco.workers.dev`. It registers the same tools. Google sign-in uses an OAuth web client, with the Tag Manager API enabled and the redirect URI set to `https://lemon-squared-gtm-mcp.lemonsquaredco.workers.dev/callback`. Cursor connects to `https://lemon-squared-gtm-mcp.lemonsquaredco.workers.dev/mcp`.

Local `bun run worker` reads `apps/worker/.dev.vars`, filled from `~/.config/lemon-squared/gtm-oauth-client.json`. Do not commit that file. The deployed worker has `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as Wrangler secrets.

The worker enables the snapshot cache, the quota scheduler, and the `gtm_mcp_usage` Analytics Engine dataset. Points keep Stape's layout: index is the tool; blobs are event, tool, action, cache, quota, call id, then `worker`; doubles are sample weight, status, duration, and attempt. No token, account id, or container path is stored. Every event is written with weight 1. `GTM_QUOTA_PROJECT_ID` is `lemon-squared`, the Google Cloud project that owns the OAuth client. The default interval is 4.1 seconds. The CLI snapshot cache is on unless `GTM_SNAPSHOT_CACHE_ENABLED=false`. The CLI scheduler stays off unless `GTM_REQUEST_SCHEDULER_ENABLED=true`. List calls accept `fresh: true` when the snapshot should be ignored.

## Scripts

- `bun run start` runs the CLI
- `bun run worker` runs the hosted server locally
- `bun test` checks credential detection, tool registration, the guide, and the worker sign-in flow
- `bun run format` formats with Ultracite
- `bun run check` lints
