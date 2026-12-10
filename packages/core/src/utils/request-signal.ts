/** SDK v2 nests request state; older clients put the signal on the extras object. */
export function getGtmRequestSignal(context: {
  mcpReq?: { signal?: AbortSignal };
  signal?: AbortSignal;
}): AbortSignal | undefined {
  return context.mcpReq?.signal ?? context.signal;
}
