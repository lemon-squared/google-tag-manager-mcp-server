import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** lemon-squared/gtm-template-consent-mode template.tpl at this commit. */
export const LEMON_SIGNAL_TEMPLATE_SHA =
  "ac36e45e3b19cc0f2d7e08e36587ae02d75d2df5";

export const LEMON_SIGNAL_TEMPLATE_NAME = "Lemon Signal Consent Mode";
export const LEMON_SIGNAL_TAG_NAME = "Lemon Signal";
export const LEMON_SIGNAL_COOKIE_NAME = "lemon_signal_consent";
export const CONSENT_INITIALIZATION_TRIGGER_NAME =
  "Consent Initialization - All Pages";

export function loadLemonSignalTemplate(): string {
  return readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      "lemon-signal-consent-mode.tpl"
    ),
    "utf8"
  );
}
