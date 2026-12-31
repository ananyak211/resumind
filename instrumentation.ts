/** Next.js instrumentation hook - runs once per server runtime (node + edge) before anything
 * else. Sentry is wired in only when SENTRY_DSN is set; with no DSN, nothing is initialized
 * and no error reaches Sentry (behind an env flag, per Milestone 0's brief). */
export async function register() {
  if (!process.env.SENTRY_DSN) return;

  if (process.env.NEXT_RUNTIME === "nodejs") {
    const Sentry = await import("@sentry/nextjs");
    Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 1.0 });
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    const Sentry = await import("@sentry/nextjs");
    Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 1.0 });
  }
}

export async function onRequestError(...args: Parameters<Required<typeof import("@sentry/nextjs")>["captureRequestError"]>) {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(...args);
}
