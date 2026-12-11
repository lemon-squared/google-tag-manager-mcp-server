---
name: google-tag-manager
description: Use when working with Google Tag Manager through the Lemon Squared GTM MCP server (tools named gtm_*) — auditing a container, editing tags, triggers, variables or templates, Consent Mode, Lemon Signal, server-side tagging, or publishing a container version.
---

# Google Tag Manager

Hosted server: `https://lemon-squared-gtm-mcp.lemonsquaredco.workers.dev/mcp`. The local CLI is for a machine that holds `GTM_CREDENTIALS`: a service account key, a refresh token JSON object (`client_id`, `client_secret`, `refresh_token`), or a short-lived access token.

One tool per resource, selected with `action`: `gtm_account`, `gtm_container`, `gtm_workspace`, `gtm_tag`, `gtm_trigger`, `gtm_variable`, `gtm_built_in_variable`, `gtm_folder`, `gtm_template`, `gtm_client`, `gtm_transformation`, `gtm_zone`, `gtm_environment`, `gtm_version`, `gtm_version_header`, `gtm_gtag_config`, `gtag_destination`, `gtm_user_permission`, `gtm_guide`, `gtm_auth_status`, `gtm_signal_setup`.

Order: account list, container list, workspace list, then entities in that workspace. Tag, trigger, and variable lists reuse a 30-second snapshot. Pass `fresh: true` after an edit made outside this server.

Call `gtm_guide` for the matching topic before planning a change. On 401 or 403, call `gtm_auth_status`. Publishing and deletes need an explicit yes.

Lemon Signal: `gtm_guide` topic `lemonSignal`, then `gtm_signal_setup`, then preview, then wait. It does not publish.
