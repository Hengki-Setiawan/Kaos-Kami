// Next.js instrumentation — lightweight error hook (Sentry SDK removed from server bundle
// to stay under Cloudflare Workers Free 3 MiB gzipped bundle limit).
export async function register() {
  // No-op: Cloudflare Workers Logs captures console/uncaught errors natively.
}

export const onRequestError = async (err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error("[onRequestError]", msg);
};
