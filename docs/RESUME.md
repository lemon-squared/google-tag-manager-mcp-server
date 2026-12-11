# Resume: Tag Manager MCP

Local stdio CLI is in place, and `apps/worker` serves the same tools over Google OAuth at `https://lemon-squared-gtm-mcp.lemonsquaredco.workers.dev/mcp`. No published packages. Start from this file.

The Analytics server is [lemon-squared/google-analytics-mcp](https://github.com/lemon-squared/google-analytics-mcp). Do not add GA4 tools here.

## Already shipped

| Repo | Role |
| --- | --- |
| [lemon-squared/signal](https://github.com/lemon-squared/signal) | Consent banner, `cookieDomain`, Next.js GTM loader. Sites pass their own domain and container id. |
| [lemon-squared/gtm-template-consent-mode](https://github.com/lemon-squared/gtm-template-consent-mode) | Consent Mode v2 web tag. Submitted to the Community Template Gallery on 22 Oct 2026. |
| [lemon-squared/gtm-template-workflows](https://github.com/lemon-squared/gtm-template-workflows) | Shared gallery-status workflow. |
| [Runur PR #11](https://github.com/lemon-squared/Runur-Monorepo/pull/11) | Marketing depends on the Signal repo and sets `cookieDomain: ".runur.co.uk"`. |

Server tags (Meta, Snap, TikTok, Reddit) are not repos yet. Each one will be `<vendor>-tag`, server container only, with a Tag Execution Consent Settings group: send always, or abort unless `ad_storage` is granted.

## This repository

TypeScript, formatted with Ultracite. The local CLI keeps client container data on the machine that holds the credentials.

| Path | Package | Status |
| --- | --- | --- |
| `packages/core` | `@lemon-squared/google-tag-manager-mcp-core` | Container tools, `gtm_guide`, and `gtm_signal_setup`. |
| `packages/cli` | `@lemon-squared/google-tag-manager-mcp` | stdio MCP server. Credential is `GTM_CREDENTIALS`. |
| `skills/google-tag-manager/SKILL.md` | Cursor skill | Short pointer at `gtm_guide`. Install the same file under `~/.cursor/skills/`. |
| `apps/worker` | `@lemon-squared/google-tag-manager-mcp-worker` | Hosted at `https://lemon-squared-gtm-mcp.lemonsquaredco.workers.dev/mcp`. |

`GtmAuthProvider.getAccessToken()` is the only auth seam. The CLI reads `GTM_CREDENTIALS`. The worker stores the Google access token and refresh token on the MCP grant. Tools never see how the token was obtained.

Credentials for the CLI, in order of preference for client work: a service account key, a refresh token, or a short-lived access token. One environment variable. Do not put that value in a committed `.cursor/mcp.json`.

When the CLI speaks MCP over stdio, user-level Cursor config is `~/.cursor/mcp.json` so every internal and client project can see it.

### Tools

Registered on the CLI: accounts, containers, workspaces, tags, triggers, variables, templates (including `.tpl` import), built-in variables, folders, versions, version headers, environments, user permissions, Google tag config, server-container clients, destinations, transformations, zones, auth status, `gtm_guide`, and `gtm_signal_setup`.

`gtm_signal_setup` imports the vendored [gtm-template-consent-mode](https://github.com/lemon-squared/gtm-template-consent-mode) `template.tpl` (commit `ac36e45e3b19cc0f2d7e08e36587ae02d75d2df5`), creates the Lemon Signal tag on Consent Initialization - All Pages, sets the cookie name, and requires `analytics_storage` on each Google tag. It does not publish.

Server tags (Meta, Snap, TikTok, Reddit) are still not repos. Do not add them here until those repos exist.

## Business Profile MCP

Scaffolded at [lemon-squared/google-business-profile-mcp-server](https://github.com/lemon-squared/google-business-profile-mcp-server). Continue that work in its own `docs/RESUME.md`. Do not put those tools in this repository.

## Related scaffolds

Search Console, PageSpeed and CrUX, Ads, Bing Webmaster, IndexNow, the Indexing API, both Merchant Center APIs, Microsoft Advertising, Bing Places, and Clarity are their own repositories. Do not add their tools here.

| Repo | Role |
| --- | --- |
| [google-search-console-mcp-server](https://github.com/lemon-squared/google-search-console-mcp-server) | Search Console |
| [google-pagespeed-mcp-server](https://github.com/lemon-squared/google-pagespeed-mcp-server) | PageSpeed Insights and CrUX |
| [google-ads-mcp-server](https://github.com/lemon-squared/google-ads-mcp-server) | Ads conversion actions |
| [bing-webmaster-mcp-server](https://github.com/lemon-squared/bing-webmaster-mcp-server) | Bing Webmaster |
| [indexnow-mcp-server](https://github.com/lemon-squared/indexnow-mcp-server) | IndexNow URL pushes |
| [google-indexing-mcp-server](https://github.com/lemon-squared/google-indexing-mcp-server) | Indexing API for 8ball.live streams |
| [google-merchant-mcp-server](https://github.com/lemon-squared/google-merchant-mcp-server) | Google Merchant Center for the WMS |
| [microsoft-advertising-mcp-server](https://github.com/lemon-squared/microsoft-advertising-mcp-server) | Microsoft Advertising, REST |
| [microsoft-merchant-mcp-server](https://github.com/lemon-squared/microsoft-merchant-mcp-server) | Microsoft Merchant Center |
| [bing-places-mcp-server](https://github.com/lemon-squared/bing-places-mcp-server) | Bing Places trusted-partner listings |
| [microsoft-clarity-mcp-server](https://github.com/lemon-squared/microsoft-clarity-mcp-server) | Clarity dashboard export |

## Order of work

1. Container tools, `gtm_guide`, `gtm_signal_setup`, and the stdio CLI are in this repo.
2. Use that CLI from `~/.cursor/mcp.json` on client projects before building a hosted worker.
3. Hosted OAuth worker is deployed. Point a client at `https://lemon-squared-gtm-mcp.lemonsquaredco.workers.dev/mcp`.

## Constraints

- Format with Ultracite (`bun run format`). The config extends `ultracite/biome/core`.
- The local CLI keeps Google data on the machine that holds `GTM_CREDENTIALS`. The hosted worker stores the Google grant for the signed-in user.
