import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type {
  AnalyticsEngineDataset,
  DurableObjectNamespace,
  KVNamespace,
} from "@cloudflare/workers-types";

export interface WorkerEnv {
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  GTM_QUOTA_PROJECT_ID?: string;
  GTM_READ_CACHE?: DurableObjectNamespace;
  GTM_REQUEST_COORDINATOR?: DurableObjectNamespace;
  GTM_REQUEST_INTERVAL_MS?: string;
  GTM_REQUEST_MAX_PENDING?: string;
  GTM_REQUEST_SCHEDULER_ENABLED?: string;
  GTM_SNAPSHOT_CACHE_ENABLED?: string;
  GTM_USAGE?: AnalyticsEngineDataset;
  HOSTED_DOMAIN?: string;
  OAUTH_KV: KVNamespace;
}

export type WorkerBindings = WorkerEnv & {
  OAUTH_PROVIDER: OAuthHelpers;
};
