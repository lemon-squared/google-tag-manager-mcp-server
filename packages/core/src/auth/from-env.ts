import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import type { GtmAuthProvider } from "../types/index";
import { createRefreshTokenAuth } from "./refresh-token-auth";
import {
  createServiceAccountAuth,
  parseServiceAccountKey,
} from "./service-account-auth";
import { createStaticTokenAuth } from "./static-token-auth";

const SCOPE_SEPARATOR = /[\s,]+/;

export interface GtmAuthEnv {
  GTM_CREDENTIALS?: string;
}

export type GtmAuthMode = "service_account" | "refresh_token" | "access_token";

export const AUTH_ENV_HELP = [
  "No Google credentials configured. Set GTM_CREDENTIALS to one of:",
  "  - a service account key JSON, or a path to that file (preferred)",
  "  - a JSON object with client_id, client_secret, and refresh_token",
  "  - a short-lived access token string",
].join("\n");

interface CredentialJson {
  client_email?: string;
  client_id?: string;
  client_secret?: string;
  private_key?: string;
  refresh_token?: string;
  scopes?: string[] | string;
  subject?: string;
}

type LoadedCredential =
  | {
      mode: "service_account";
      clientEmail: string;
      privateKey: string;
      subject?: string;
      scopes?: string[];
    }
  | {
      mode: "refresh_token";
      clientId: string;
      clientSecret: string;
      refreshToken: string;
    }
  | {
      mode: "access_token";
      accessToken: string;
    };

function parseScopes(scopes?: string[] | string): string[] | undefined {
  if (Array.isArray(scopes)) {
    const values = scopes.map((scope) => scope.trim()).filter(Boolean);
    return values.length > 0 ? values : undefined;
  }
  if (!scopes?.trim()) {
    return undefined;
  }
  const values = scopes.split(SCOPE_SEPARATOR).filter(Boolean);
  return values.length > 0 ? values : undefined;
}

function looksLikePath(value: string): boolean {
  return (
    value.startsWith("/") ||
    value.startsWith("./") ||
    value.startsWith("../") ||
    value.startsWith("~/") ||
    value.endsWith(".json")
  );
}

export function readCredentialText(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith("{")) {
    return trimmed;
  }

  const path = trimmed.startsWith("~/")
    ? `${homedir()}${trimmed.slice(1)}`
    : trimmed;
  if (!looksLikePath(path)) {
    return trimmed;
  }

  try {
    if (!statSync(path).isFile()) {
      throw new Error(`GTM_CREDENTIALS path is not a file: ${path}`);
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("GTM_CREDENTIALS")) {
      throw error;
    }
    throw new Error(`GTM_CREDENTIALS file not found: ${path}`, {
      cause: error,
    });
  }

  return readFileSync(path, "utf8");
}

function loadCredential(env: GtmAuthEnv): LoadedCredential {
  const raw = env.GTM_CREDENTIALS?.trim();
  if (!raw) {
    throw new Error(AUTH_ENV_HELP);
  }

  const text = readCredentialText(raw).trim();
  if (!text) {
    throw new Error(AUTH_ENV_HELP);
  }

  if (!text.startsWith("{")) {
    return { accessToken: text, mode: "access_token" };
  }

  let parsed: CredentialJson;
  try {
    parsed = JSON.parse(text) as CredentialJson;
  } catch (error) {
    throw new Error(
      `GTM_CREDENTIALS is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }

  if (parsed.private_key || parsed.client_email) {
    const key = parseServiceAccountKey(text);
    return {
      clientEmail: key.clientEmail,
      mode: "service_account",
      privateKey: key.privateKey,
      scopes: parseScopes(parsed.scopes),
      subject: parsed.subject,
    };
  }

  if (parsed.refresh_token || parsed.client_id || parsed.client_secret) {
    if (!(parsed.client_id && parsed.client_secret && parsed.refresh_token)) {
      throw new Error(
        "Refresh token credentials require client_id, client_secret, and refresh_token."
      );
    }
    return {
      clientId: parsed.client_id,
      clientSecret: parsed.client_secret,
      mode: "refresh_token",
      refreshToken: parsed.refresh_token,
    };
  }

  throw new Error(AUTH_ENV_HELP);
}

export function resolveAuthMode(env: GtmAuthEnv): GtmAuthMode {
  return loadCredential(env).mode;
}

export function createAuthFromEnv(env: GtmAuthEnv): GtmAuthProvider {
  const credential = loadCredential(env);

  switch (credential.mode) {
    case "service_account":
      return createServiceAccountAuth({
        clientEmail: credential.clientEmail,
        privateKey: credential.privateKey,
        scopes: credential.scopes,
        subject: credential.subject,
      });
    case "refresh_token":
      return createRefreshTokenAuth({
        clientId: credential.clientId,
        clientSecret: credential.clientSecret,
        refreshToken: credential.refreshToken,
      });
    case "access_token":
      return createStaticTokenAuth({ accessToken: credential.accessToken });
    default: {
      const unexpected: never = credential;
      throw new Error(`Unknown credential mode: ${JSON.stringify(unexpected)}`);
    }
  }
}
