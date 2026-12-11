export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderHomePage(origin: string): string {
  const mcpUrl = escapeHtml(`${origin}/mcp`);
  const callbackUrl = escapeHtml(`${origin}/callback`);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Google Tag Manager MCP</title>
  <style>
    body { font: 16px/1.5 system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; padding: 0 1rem; color: #1a1a1a; }
    code { font-size: 0.95em; }
  </style>
</head>
<body>
  <h1>Google Tag Manager MCP</h1>
  <p>Connect a client to <code>${mcpUrl}</code>. Sign-in uses a Google account that can edit the container. Register <code>${callbackUrl}</code> as the OAuth redirect URI.</p>
  <p>Edits stay in a workspace. Nothing on this server publishes a container.</p>
</body>
</html>`;
}

export function renderApprovalPage({
  clientName,
  redirectUri,
  state,
}: {
  clientName: string;
  redirectUri: string;
  state: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Connect Google Tag Manager</title>
  <style>
    body { font: 16px/1.5 system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; padding: 0 1rem; color: #1a1a1a; }
    button { font: inherit; padding: 0.5rem 1rem; }
  </style>
</head>
<body>
  <h1>Connect Google Tag Manager</h1>
  <p><strong>${escapeHtml(clientName)}</strong> is asking to use your Tag Manager account. Google will send you back to <code>${escapeHtml(redirectUri)}</code>.</p>
  <form method="post" action="/authorize">
    <input type="hidden" name="state" value="${escapeHtml(state)}">
    <button type="submit">Continue to Google</button>
  </form>
</body>
</html>`;
}
