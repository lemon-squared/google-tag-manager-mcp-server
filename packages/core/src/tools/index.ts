import type { GtmToolRegistration } from "../types/index";
import { accountActions } from "./account-actions";
import { authStatusActions } from "./auth-status-actions";
import { builtInVariableActions } from "./built-in-variable-actions";
import { clientActions } from "./client-actions";
import { containerActions } from "./container-actions";
import { destinationActions } from "./destination-actions";
import { environmentActions } from "./environment-actions";
import { folderActions } from "./folder-actions";
import { gtagConfigActions } from "./gtag-config-actions";
import { guideActions } from "./guide-actions";
import { signalSetupActions } from "./signal-setup-actions";
import { tagActions } from "./tag-actions";
import { templateActions } from "./template-actions";
import { transformationActions } from "./transformation-actions";
import { triggerActions } from "./trigger-actions";
import { userPermissionActions } from "./user-permission-actions";
import { variableActions } from "./variable-actions";
import { versionActions } from "./version-actions";
import { versionHeaderActions } from "./version-header-actions";
import { workspaceActions } from "./workspace-actions";
import { zoneActions } from "./zone-actions";

export * from "./account-actions";
export * from "./auth-status-actions";
export * from "./built-in-variable-actions";
export * from "./client-actions";
export * from "./container-actions";
export * from "./destination-actions";
export * from "./environment-actions";
export * from "./folder-actions";
export * from "./gtag-config-actions";
export * from "./guide-actions";
export * from "./signal-setup-actions";
export * from "./tag-actions";
export * from "./template-actions";
export * from "./transformation-actions";
export * from "./trigger-actions";
export * from "./user-permission-actions";
export * from "./variable-actions";
export * from "./version-actions";
export * from "./version-header-actions";
export * from "./workspace-actions";
export * from "./zone-actions";

export const tools: GtmToolRegistration[] = [
  accountActions,
  authStatusActions,
  builtInVariableActions,
  clientActions,
  containerActions,
  destinationActions,
  environmentActions,
  folderActions,
  gtagConfigActions,
  guideActions,
  tagActions,
  templateActions,
  transformationActions,
  triggerActions,
  userPermissionActions,
  variableActions,
  versionHeaderActions,
  versionActions,
  signalSetupActions,
  workspaceActions,
  zoneActions,
];
