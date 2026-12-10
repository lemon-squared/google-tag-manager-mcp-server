import { describe, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAuthFromEnv, resolveAuthMode } from "./from-env";

const missingCredentials = "GTM_CREDENTIALS";
const incompleteRefreshToken = "client_id, client_secret, and refresh_token";

const serviceAccount = (() => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    client_email: "gtm@example.iam.gserviceaccount.com",
    private_key: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    subject: "user@example.com",
  };
})();

describe("GTM_CREDENTIALS", () => {
  test("rejects an empty value", () => {
    expect(() => createAuthFromEnv({})).toThrow(missingCredentials);
  });

  test("prefers a service account key over other fields in the same JSON", () => {
    const credentials = JSON.stringify({
      ...serviceAccount,
      client_id: "id",
      client_secret: "secret",
      refresh_token: "refresh",
    });

    expect(resolveAuthMode({ GTM_CREDENTIALS: credentials })).toBe(
      "service_account"
    );
    expect(createAuthFromEnv({ GTM_CREDENTIALS: credentials })).toBeTruthy();
  });

  test("accepts a refresh token object", () => {
    const credentials = JSON.stringify({
      client_id: "id",
      client_secret: "secret",
      refresh_token: "refresh",
    });

    expect(resolveAuthMode({ GTM_CREDENTIALS: credentials })).toBe(
      "refresh_token"
    );
  });

  test("rejects a refresh token object that is missing a field", () => {
    expect(() =>
      createAuthFromEnv({
        GTM_CREDENTIALS: JSON.stringify({ refresh_token: "refresh" }),
      })
    ).toThrow(incompleteRefreshToken);
  });

  test("treats a non-JSON string as an access token", async () => {
    const auth = createAuthFromEnv({ GTM_CREDENTIALS: "ya29.short-lived" });

    expect(resolveAuthMode({ GTM_CREDENTIALS: "ya29.short-lived" })).toBe(
      "access_token"
    );
    expect(await auth.getAccessToken()).toBe("ya29.short-lived");
  });

  test("reads a credential file path", async () => {
    const directory = mkdtempSync(join(tmpdir(), "gtm-credentials-"));
    const path = join(directory, "access-token.txt");
    writeFileSync(path, "ya29.from-file\n");

    const auth = createAuthFromEnv({ GTM_CREDENTIALS: path });
    expect(await auth.getAccessToken()).toBe("ya29.from-file");
  });
});
