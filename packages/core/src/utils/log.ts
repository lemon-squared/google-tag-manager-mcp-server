export type LogSink = (message: string, ...rest: unknown[]) => void;

let sink: LogSink = (message, ...rest) => console.error(message, ...rest);

/** MCP over stdio must log to stderr: stdout carries the JSON-RPC stream. */
export function setLogSink(next: LogSink): void {
  sink = next;
}

export function log(message: string, ...rest: unknown[]): void {
  const line =
    typeof process === "undefined" || !process.env.NO_COLOR
      ? message
          .replace(/✅/g, "SUCCESS:")
          .replace(/❌/g, "ERROR:")
          .replace(/ℹ️/g, "INFO:")
      : message;
  sink(line, ...rest);
}
