import {
  createAuthFromEnv,
  createGtmMcpServer,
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

  serveStdio(
    () =>
      createGtmMcpServer({
        auth,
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
