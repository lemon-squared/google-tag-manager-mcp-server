import type { AuthRequest } from "@cloudflare/workers-oauth-provider";
import { Hono } from "hono";
import type { WorkerBindings } from "./env";
import {
  callbackUrl,
  exchangeAuthorizationCode,
  fetchGoogleUser,
  type GoogleOAuthConfig,
  googleAuthorizeUrl,
  signState,
  verifyState,
} from "./google-oauth";
import { renderApprovalPage, renderHomePage } from "./pages";

const app = new Hono<{ Bindings: WorkerBindings }>();

app.get("/", (c) =>
  c.html(renderHomePage(new URL(c.req.url).origin), 200, {
    "cache-control": "no-store",
  })
);

app.get("/authorize", async (c) => {
  const config = readConfig(c.env);
  if (config instanceof Response) {
    return config;
  }

  const oauthRequest = await c.env.OAUTH_PROVIDER.parseAuthRequest(c.req.raw);
  if (!oauthRequest.clientId) {
    return c.text("Invalid request.", 400);
  }

  const client = await c.env.OAUTH_PROVIDER.lookupClient(oauthRequest.clientId);
  const state = await signState(
    JSON.stringify(oauthRequest),
    config.clientSecret
  );

  return c.html(
    renderApprovalPage({
      clientName: client?.clientName || "MCP client",
      redirectUri: oauthRequest.redirectUri,
      state,
    }),
    200,
    { "cache-control": "no-store" }
  );
});

app.post("/authorize", async (c) => {
  const config = readConfig(c.env);
  if (config instanceof Response) {
    return config;
  }

  const oauthRequest = await readPostedAuthRequest(c.req.raw, config);
  if (oauthRequest instanceof Response) {
    return oauthRequest;
  }

  return Response.redirect(
    googleAuthorizeUrl({
      config,
      redirectUri: callbackUrl(c.req.url),
      state: await signState(JSON.stringify(oauthRequest), config.clientSecret),
    }),
    302
  );
});

app.get("/callback", async (c) => {
  const config = readConfig(c.env);
  if (config instanceof Response) {
    return config;
  }

  const googleError = c.req.query("error");
  if (googleError) {
    return c.text(`Google sign-in failed (${googleError}).`, 400);
  }

  const state = c.req.query("state");
  const code = c.req.query("code");
  if (!(state && code)) {
    return c.text("Missing code or state.", 400);
  }

  let oauthRequest: AuthRequest;
  try {
    oauthRequest = await parseSignedAuthRequest(state, config.clientSecret);
  } catch (error) {
    return c.text(
      error instanceof Error ? error.message : "Invalid state.",
      400
    );
  }

  return finishGoogleSignIn(
    c.env,
    oauthRequest,
    code,
    callbackUrl(c.req.url),
    config
  );
});

export { app };

function readConfig(env: WorkerBindings): GoogleOAuthConfig | Response {
  if (!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)) {
    return new Response(
      "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required.",
      { status: 500 }
    );
  }

  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    hostedDomain: env.HOSTED_DOMAIN,
  };
}

async function readPostedAuthRequest(
  request: Request,
  config: GoogleOAuthConfig
): Promise<AuthRequest | Response> {
  const state = (await request.formData()).get("state");
  if (typeof state !== "string" || state.length === 0) {
    return new Response("Invalid request.", { status: 400 });
  }

  try {
    return await parseSignedAuthRequest(state, config.clientSecret);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid state.";
    return new Response(message, { status: 400 });
  }
}

async function parseSignedAuthRequest(
  token: string,
  secret: string
): Promise<AuthRequest> {
  const parsed: unknown = JSON.parse(await verifyState(token, secret));
  if (!isAuthRequest(parsed)) {
    throw new Error("Invalid state.");
  }
  return parsed;
}

function isAuthRequest(value: unknown): value is AuthRequest {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const request = value as Record<string, unknown>;
  return (
    typeof request.responseType === "string" &&
    typeof request.clientId === "string" &&
    request.clientId.length > 0 &&
    typeof request.redirectUri === "string" &&
    typeof request.state === "string" &&
    Array.isArray(request.scope)
  );
}

async function finishGoogleSignIn(
  env: WorkerBindings,
  oauthRequest: AuthRequest,
  code: string,
  redirectUri: string,
  config: GoogleOAuthConfig
): Promise<Response> {
  let token: Awaited<ReturnType<typeof exchangeAuthorizationCode>>;
  try {
    token = await exchangeAuthorizationCode({ code, config, redirectUri });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Google sign-in failed.";
    return new Response(message, { status: 400 });
  }

  if (!token.refresh_token) {
    return new Response(
      "Google did not return a refresh token. Remove this app's access in the Google Account and try again.",
      { status: 400 }
    );
  }

  const user = await fetchGoogleUser(token.access_token);
  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    metadata: { label: user.name },
    props: {
      accessToken: token.access_token,
      clientId: oauthRequest.clientId,
      email: user.email,
      expiresAt: Math.floor(Date.now() / 1000) + (token.expires_in ?? 3600),
      name: user.name,
      refreshToken: token.refresh_token,
      userId: user.id,
    },
    request: oauthRequest,
    revokeExistingGrants: false,
    scope: oauthRequest.scope,
    userId: user.id,
  });

  return Response.redirect(redirectTo, 302);
}
