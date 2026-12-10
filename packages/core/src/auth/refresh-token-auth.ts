import { GOOGLE_TOKEN_URL } from "../constants/scopes";
import type { GtmAuthProvider } from "../types/index";
import { createCachedTokenSource, requestGoogleToken } from "./token-cache";

export interface RefreshTokenAuthConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  tokenUrl?: string;
}

export function createRefreshTokenAuth(
  config: RefreshTokenAuthConfig
): GtmAuthProvider {
  const { clientId, clientSecret, refreshToken } = config;

  if (!(clientId && clientSecret && refreshToken)) {
    throw new Error(
      "Refresh token auth requires clientId, clientSecret and refreshToken."
    );
  }

  const getAccessToken = createCachedTokenSource(() =>
    requestGoogleToken(config.tokenUrl ?? GOOGLE_TOKEN_URL, {
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    })
  );

  return { getAccessToken };
}
