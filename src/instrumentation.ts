import * as Sentry from "@sentry/nextjs";
import { sentryBaseOptions, sentryEnabled } from "@/lib/monitoring/sentry-options";

/** Sign-in address and long demo uploads, then server and edge Sentry (off unless SENTRY_DSN is set, see sentry-options.ts). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { followRequestAddress } = await import("@/lib/request-origin");
    followRequestAddress();
    const { allowSlowUploads } = await import("@/lib/uploads/request-timeout");
    allowSlowUploads();
  }
  if (!sentryEnabled()) return;
  Sentry.init(sentryBaseOptions(process.env.NEXT_RUNTIME === "edge" ? "web-edge" : "web"));
}

export const onRequestError = Sentry.captureRequestError;
