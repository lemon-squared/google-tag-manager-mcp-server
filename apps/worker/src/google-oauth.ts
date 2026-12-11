import {
  GOOGLE_AUTHORIZE_URL,
  GOOGLE_TOKEN_URL,
  GTM_OAUTH_SCOPES,
} from "@lemon-squared/google-tag-manager-mcp-core";

const ACCESS_TOKEN_TTL = 1800;
const GOOGLE_REFRESH_MARGIN = 900;
const MIN_ACCESS_TOKEN_TTL = 60;
const PERMANENT_GOOGLE_ERRORS =
  /invalid_grant|invalid_client|unauthorized_client/;

const textEncoder = new TextEncoder();

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  hostedDomain?: string;
}

/** Google identity stored on the MCP OAuth grant. */
export interface GtmGrantProps {
  accessToken: string;
  clientId: string;
  email: string;
  expiresAt: number;
  name: string;
  refreshToken: string;
  userId: string;
}

export interface GoogleTokenResponse {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
}

interface GoogleTokenErrorBody {
  error?: string;
  error_description?: string;
}

export class UpstreamReauthRequiredError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "UpstreamReauthRequiredError";
  }
}

export function googleAuthorizeUrl({
  config,
  redirectUri,
  state,
}: {
  config: GoogleOAuthConfig;
  redirectUri: string;
  state: string;
}): string {
  const upstream = new URL(GOOGLE_AUTHORIZE_URL);
  upstream.searchParams.set("client_id", config.clientId);
  upstream.searchParams.set("redirect_uri", redirectUri);
  upstream.searchParams.set("scope", GTM_OAUTH_SCOPES.join(" "));
  upstream.searchParams.set("response_type", "code");
  upstream.searchParams.set("access_type", "offline");
  upstream.searchParams.set("prompt", "consent");
  upstream.searchParams.set("state", state);
  if (config.hostedDomain) {
    upstream.searchParams.set("hd", config.hostedDomain);
  }
  return upstream.href;
}

export function callbackUrl(requestUrl: string): string {
  return new URL("/callback", requestUrl).href;
}

export async function exchangeAuthorizationCode({
  config,
  code,
  redirectUri,
}: {
  config: GoogleOAuthConfig;
  code: string;
  redirectUri: string;
}): Promise<GoogleTokenResponse> {
  return await postGoogleToken(
    new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    })
  );
}

export async function fetchGoogleUser(accessToken: string): Promise<{
  id: string;
  name: string;
  email: string;
}> {
  const response = await fetch(
    "https://www.googleapis.com/oauth2/v2/userinfo",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!response.ok) {
    throw new Error(`Google user info failed (${response.status})`);
  }

  const body = (await response.json()) as {
    id?: string;
    name?: string;
    email?: string;
  };

  if (!(body.id && body.email)) {
    throw new Error("Google user info did not include an id and email.");
  }

  return { email: body.email, id: body.id, name: body.name ?? body.email };
}

export async function handleTokenExchangeCallback(
  {
    grantType,
    props,
  }: {
    grantType: string;
    props?: unknown;
  },
  config: GoogleOAuthConfig,
  now = Math.floor(Date.now() / 1000)
): Promise<{ accessTokenTTL: number; newProps?: GtmGrantProps } | undefined> {
  if (grantType === "authorization_code") {
    return { accessTokenTTL: ACCESS_TOKEN_TTL };
  }

  if (grantType !== "refresh_token") {
    return undefined;
  }

  const grant = readGrant(props);
  return await refreshGrant(grant, config, now);
}

async function refreshGrant(
  grant: GtmGrantProps,
  config: GoogleOAuthConfig,
  now: number
): Promise<{ accessTokenTTL: number; newProps?: GtmGrantProps }> {
  const googleSecondsLeft = grant.expiresAt - now;
  if (googleSecondsLeft >= GOOGLE_REFRESH_MARGIN) {
    return {
      accessTokenTTL: Math.min(ACCESS_TOKEN_TTL, googleSecondsLeft),
    };
  }

  try {
    const token = await postGoogleToken(
      new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        grant_type: "refresh_token",
        refresh_token: grant.refreshToken,
      })
    );
    return {
      accessTokenTTL: ACCESS_TOKEN_TTL,
      newProps: {
        ...grant,
        accessToken: token.access_token,
        expiresAt: now + (token.expires_in ?? 3600),
        refreshToken: token.refresh_token ?? grant.refreshToken,
      },
    };
  } catch (error) {
    return refreshFailure(grant, error, now);
  }
}

function refreshFailure(
  grant: GtmGrantProps,
  error: unknown,
  now: number
): { accessTokenTTL: number } {
  const message = error instanceof Error ? error.message : String(error);
  const secondsLeftNow = grant.expiresAt - now;
  const stillUsable =
    !PERMANENT_GOOGLE_ERRORS.test(message) &&
    secondsLeftNow >= MIN_ACCESS_TOKEN_TTL;

  if (stillUsable) {
    return { accessTokenTTL: secondsLeftNow };
  }

  throw new UpstreamReauthRequiredError(
    `Google refresh failed: ${message}. Please re-authenticate.`,
    { cause: error }
  );
}

function readGrant(props: unknown): GtmGrantProps {
  if (!isGtmGrant(props)) {
    throw new UpstreamReauthRequiredError(
      "Missing Google refresh token. Please re-authenticate."
    );
  }
  return props;
}

export function isGtmGrant(value: unknown): value is GtmGrantProps {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const grant = value as Record<string, unknown>;
  return (
    typeof grant.accessToken === "string" &&
    typeof grant.refreshToken === "string" &&
    grant.refreshToken.length > 0 &&
    typeof grant.expiresAt === "number" &&
    typeof grant.userId === "string" &&
    typeof grant.clientId === "string" &&
    typeof grant.email === "string" &&
    typeof grant.name === "string"
  );
}

async function postGoogleToken(
  body: URLSearchParams
): Promise<GoogleTokenResponse> {
  let response: Response;
  try {
    response = await fetch(GOOGLE_TOKEN_URL, {
      body,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      method: "POST",
    });
  } catch (error) {
    throw new Error("Google token request failed.", { cause: error });
  }

  const payload = (await response.json().catch(() => ({}))) as
    | GoogleTokenResponse
    | GoogleTokenErrorBody;

  if (!(response.ok && "access_token" in payload && payload.access_token)) {
    const errorCode =
      "error" in payload && payload.error ? payload.error : "unknown_error";
    throw new Error(`Google token request failed: ${errorCode}`);
  }

  return payload;
}

export function upstreamReauthErrorResponse(
  error: unknown,
  request: Request
): Response | null {
  if (!(error instanceof UpstreamReauthRequiredError)) {
    return null;
  }

  const headers = new Headers({
    "cache-control": "no-store",
    "content-type": "application/json",
    pragma: "no-cache",
  });
  const origin = request.headers.get("Origin");
  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Vary", "Origin");
  }

  return new Response(
    JSON.stringify({
      error: "invalid_grant",
      error_description: error.message,
    }),
    { headers, status: 400 }
  );
}

export async function signState(
  payload: string,
  secret: string
): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    textEncoder.encode(payload)
  );
  return `${base64UrlEncode(textEncoder.encode(payload))}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export async function verifyState(
  token: string,
  secret: string
): Promise<string> {
  const separator = token.lastIndexOf(".");
  if (separator <= 0) {
    throw new Error("Invalid state.");
  }

  const payload = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const payloadBytes = base64UrlDecode(payload);
  const valid = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret),
    base64UrlDecode(signature),
    payloadBytes
  );

  if (!valid) {
    throw new Error("Invalid state.");
  }

  return new TextDecoder().decode(payloadBytes);
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign", "verify"]
  );
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function base64UrlDecode(value: string): Uint8Array {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/");
  const padLength = (4 - (padded.length % 4)) % 4;
  const binary = atob(`${padded}${"=".repeat(padLength)}`);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    const code = binary.codePointAt(index);
    bytes[index] = code ?? 0;
  }
  return bytes;
}
