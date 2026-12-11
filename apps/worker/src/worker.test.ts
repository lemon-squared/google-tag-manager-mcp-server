import { describe, expect, test } from "bun:test";
import type { AuthRequest } from "@cloudflare/workers-oauth-provider";
import type { WorkerBindings } from "./env";
import {
  type GtmGrantProps,
  googleAuthorizeUrl,
  handleTokenExchangeCallback,
  signState,
  UpstreamReauthRequiredError,
  upstreamReauthErrorResponse,
  verifyState,
} from "./google-oauth";
import { app } from "./routes";

const config = {
  clientId: "client-id",
  clientSecret: "client-secret",
};

const stateValue = /name="state" value="([^"]+)"/;

const oauthRequest: AuthRequest = {
  clientId: "mcp-client",
  redirectUri: "http://127.0.0.1/callback",
  responseType: "code",
  scope: ["tagmanager"],
  state: "client-state",
};

describe("Google OAuth", () => {
  test("asks Google for offline access and a refresh token", () => {
    const url = new URL(
      googleAuthorizeUrl({
        config,
        redirectUri: "https://gtm.example/callback",
        state: "signed",
      })
    );

    expect(url.origin + url.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth"
    );
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://gtm.example/callback"
    );
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("scope")).toContain(
      "tagmanager.edit.containers"
    );
  });

  test("rejects a tampered state", async () => {
    const token = await signState('{"clientId":"abc"}', config.clientSecret);
    expect(await verifyState(token, config.clientSecret)).toBe(
      '{"clientId":"abc"}'
    );
    expect(verifyState(`${token}x`, config.clientSecret)).rejects.toThrow(
      "Invalid state."
    );
  });

  test("keeps a fresh Google token and refreshes one near expiry", async () => {
    const now = 1_700_000_000;
    const fresh = await handleTokenExchangeCallback(
      { grantType: "refresh_token", props: grant(now + 2000) },
      config,
      now
    );
    expect(fresh).toEqual({ accessTokenTTL: 1800 });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = () =>
      Promise.resolve(
        Response.json({
          access_token: "new-access",
          expires_in: 3600,
        })
      );
    try {
      const refreshed = await handleTokenExchangeCallback(
        { grantType: "refresh_token", props: grant(now + 100) },
        config,
        now
      );
      expect(refreshed?.newProps?.accessToken).toBe("new-access");
      expect(refreshed?.newProps?.expiresAt).toBe(now + 3600);
      expect(refreshed?.newProps?.refreshToken).toBe("refresh-token");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("keeps a live token when Google refresh fails transiently", async () => {
    const now = 1_700_000_000;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = () =>
      Promise.resolve(
        Response.json({ error: "server_error" }, { status: 503 })
      );
    try {
      const result = await handleTokenExchangeCallback(
        { grantType: "refresh_token", props: grant(now + 120) },
        config,
        now
      );
      expect(result).toEqual({ accessTokenTTL: 120 });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("requires a new sign-in when the refresh token is dead", async () => {
    const now = 1_700_000_000;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = () =>
      Promise.resolve(
        Response.json({ error: "invalid_grant" }, { status: 400 })
      );
    try {
      await expect(
        handleTokenExchangeCallback(
          { grantType: "refresh_token", props: grant(now - 10) },
          config,
          now
        )
      ).rejects.toBeInstanceOf(UpstreamReauthRequiredError);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("turns a dead Google grant into invalid_grant", async () => {
    const response = upstreamReauthErrorResponse(
      new UpstreamReauthRequiredError("Please re-authenticate."),
      new Request("https://gtm.example/token", {
        headers: { Origin: "https://cursor.com" },
      })
    );
    expect(response?.status).toBe(400);
    expect(await response?.json()).toEqual({
      error: "invalid_grant",
      error_description: "Please re-authenticate.",
    });
    expect(response?.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://cursor.com"
    );
    expect(
      upstreamReauthErrorResponse(
        new Error("other"),
        new Request("https://gtm.example/token")
      )
    ).toBeNull();
  });
});

describe("hosted sign-in", () => {
  test("shows the MCP URL", async () => {
    const response = await app.request("https://gtm.example/", {}, bindings());
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("https://gtm.example/mcp");
  });

  test("refuses authorize without a Google client", async () => {
    const env = bindings();
    env.GOOGLE_CLIENT_ID = "";
    const response = await app.request(
      "https://gtm.example/authorize",
      {},
      env
    );
    expect(response.status).toBe(500);
    expect(await response.text()).toContain("GOOGLE_CLIENT_ID");
  });

  test("sends an approved client to Google and stores the refresh token", async () => {
    const env = bindings();
    const approved = await app.request(
      "https://gtm.example/authorize",
      {},
      env
    );
    const html = await approved.text();
    expect(html).toContain("&lt;b&gt;Cursor&lt;/b&gt;");
    expect(html).not.toContain("<b>Cursor</b>");
    const state = html.match(stateValue)?.[1];
    expect(state).toBeTruthy();

    const google = await app.request(
      "https://gtm.example/authorize",
      {
        body: new URLSearchParams({ state: state ?? "" }),
        headers: { "content-type": "application/x-www-form-urlencoded" },
        method: "POST",
      },
      env
    );
    expect(google.status).toBe(302);
    const location = new URL(google.headers.get("location") ?? "");
    expect(location.searchParams.get("redirect_uri")).toBe(
      "https://gtm.example/callback"
    );

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (input) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return Promise.resolve(
          Response.json({
            access_token: "ya29",
            expires_in: 3600,
            refresh_token: "1//refresh",
          })
        );
      }
      return Promise.resolve(
        Response.json({ email: "ada@example.com", id: "user-1", name: "Ada" })
      );
    };
    try {
      const callback = await app.request(
        `https://gtm.example/callback?code=auth-code&state=${encodeURIComponent(location.searchParams.get("state") ?? "")}`,
        {},
        env
      );
      expect(callback.status).toBe(302);
      expect(callback.headers.get("location")).toBe(
        "http://127.0.0.1/callback?code=mcp-code"
      );
      expect(env.OAUTH_PROVIDER.completeAuthorization).toBeDefined();
    } finally {
      globalThis.fetch = originalFetch;
    }

    expect(completed?.props).toMatchObject({
      accessToken: "ya29",
      email: "ada@example.com",
      refreshToken: "1//refresh",
    });
  });

  test("rejects a callback state that was not signed", async () => {
    const response = await app.request(
      "https://gtm.example/callback?code=auth-code&state=tampered",
      {},
      bindings()
    );
    expect(response.status).toBe(400);
  });
});

let completed:
  | { props?: { accessToken?: string; refreshToken?: string; email?: string } }
  | undefined;

function bindings(): WorkerBindings {
  completed = undefined;
  return {
    GOOGLE_CLIENT_ID: config.clientId,
    GOOGLE_CLIENT_SECRET: config.clientSecret,
    OAUTH_KV: {} as WorkerBindings["OAUTH_KV"],
    OAUTH_PROVIDER: {
      completeAuthorization: (options: { props?: GtmGrantProps }) => {
        completed = { props: options.props };
        return Promise.resolve({
          redirectTo: "http://127.0.0.1/callback?code=mcp-code",
        });
      },
      lookupClient: () =>
        Promise.resolve({
          clientId: oauthRequest.clientId,
          clientName: "<b>Cursor</b>",
          redirectUris: [oauthRequest.redirectUri],
          tokenEndpointAuthMethod: "none",
        }),
      parseAuthRequest: () => Promise.resolve(oauthRequest),
    },
  } as WorkerBindings;
}

function grant(expiresAt: number): GtmGrantProps {
  return {
    accessToken: "old-access",
    clientId: "mcp-client",
    email: "ada@example.com",
    expiresAt,
    name: "Ada",
    refreshToken: "refresh-token",
    userId: "user",
  };
}
