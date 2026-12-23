/**
 * Which server settings are in place. Only presence is reported: no value, or
 * part of one, ever leaves this function. Pure, so `npm run test:admin`
 * covers it.
 */
import { stripeKeyAllowed } from "@/lib/billing/state";
import { contactEmail } from "@/lib/contact";
import { getR2Config } from "@/lib/storage/r2";

export type RequiredSetting = "database" | "redis" | "address" | "secret" | "storage";
export type OptionalSetting =
  | "stripe"
  | "stripeWebhook"
  | "faceitApi"
  | "faceitLogin"
  | "steam"
  | "faceitDownloads"
  | "discord"
  | "sentry"
  | "coach"
  | "contact";

export interface Setting<K extends string> {
  key: K;
  on: boolean;
  /** Names of the variables that switch it on. */
  env: string[];
}

export interface ServerConfig {
  required: Setting<RequiredSetting>[];
  optional: Setting<OptionalSetting>[];
  /** Where demos are stored; the disk needs no setting. */
  storage: "r2" | "disk";
}

type Env = Record<string, string | undefined>;

const OPTIONAL_ENV: Record<OptionalSetting, string[]> = {
  stripe: ["STRIPE_SECRET_KEY"],
  stripeWebhook: ["STRIPE_WEBHOOK_SECRET"],
  faceitApi: ["FACEIT_API_KEY"],
  faceitLogin: ["FACEIT_CLIENT_ID", "FACEIT_CLIENT_SECRET"],
  steam: ["STEAM_API_KEY"],
  faceitDownloads: ["FACEIT_DOWNLOADS_API_KEY"],
  discord: ["DISCORD_BOT_TOKEN"],
  sentry: ["SENTRY_DSN"],
  coach: ["ANTHROPIC_API_KEY"],
  contact: ["CONTACT_EMAIL"],
};

/** The panel needs the database to open at all, so only Redis has to be checked by the caller. */
export function serverConfig(env: Env, redisOk: boolean): ServerConfig {
  const has = (name: string) => Boolean(env[name]?.trim());
  // A live Stripe key without STRIPE_ALLOW_LIVE=1 is refused: payments are off.
  const stripeOn = stripeKeyAllowed(env.STRIPE_SECRET_KEY?.trim() ?? "", env.STRIPE_ALLOW_LIVE === "1");
  return {
    required: [
      { key: "database", on: true, env: ["DATABASE_URL"] },
      { key: "redis", on: redisOk, env: ["REDIS_URL"] },
      { key: "address", on: has("APP_URL") || has("NEXTAUTH_URL"), env: ["NEXTAUTH_URL"] },
      { key: "secret", on: has("NEXTAUTH_SECRET"), env: ["NEXTAUTH_SECRET"] },
      { key: "storage", on: true, env: [] },
    ],
    optional: (Object.keys(OPTIONAL_ENV) as OptionalSetting[]).map((key) => ({
      key,
      on: key === "stripe" ? stripeOn : key === "contact" ? contactEmail(env) !== null : OPTIONAL_ENV[key].every(has),
      env: OPTIONAL_ENV[key],
    })),
    storage: getR2Config(env) ? "r2" : "disk",
  };
}
