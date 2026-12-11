import {
  createAuthFromEnv,
  createGtmMcpServer,
  createGtmRuntime,
  GTM_DEFAULT_REQUEST_INTERVAL_MS,
  GTM_DEFAULT_REQUEST_MAX_PENDING,
  LocalGtmRequestScheduler,
  resolveAuthMode,
  serverName,
  setLogSink,
} from "@lemon-squared/google-tag-manager-mcp-core";
import { serveStdio } from "@modelcontextprotocol/server/stdio";

const version = "0.0.0";

setLogSink((message, ...rest) => {
  console.error(message, ...rest);
});

try {
  const auth = createAuthFromEnv(process.env);
  const mode = resolveAuthMode(process.env);
  const scheduler =
    process.env.GTM_REQUEST_SCHEDULER_ENABLED === "true"
      ? new LocalGtmRequestScheduler({
          intervalMs: Number(
            process.env.GTM_REQUEST_INTERVAL_MS ??
              GTM_DEFAULT_REQUEST_INTERVAL_MS
          ),
          maxPending: Number(
            process.env.GTM_REQUEST_MAX_PENDING ??
              GTM_DEFAULT_REQUEST_MAX_PENDING
          ),
        })
      : undefined;

  serveStdio(
    () =>
      createGtmMcpServer({
        auth,
        runtime: createGtmRuntime({
          enabled: process.env.GTM_SNAPSHOT_CACHE_ENABLED !== "false",
          scheduler,
        }),
        serverInfo: { name: serverName, version },
      }),
    {
      onerror: (error) => {
        console.error(
          `[${serverName}] stdio transport error:\n${error.message}`
        );
      },
    }
  );

  console.error(`[${serverName}] v${version} ready on stdio (auth: ${mode})`);
} catch (error: unknown) {
  console.error(
    `[${serverName}] failed to start:\n${error instanceof Error ? error.message : String(error)}`
  );
  process.exit(1);
}
