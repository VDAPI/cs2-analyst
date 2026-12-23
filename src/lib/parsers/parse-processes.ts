const MAX_DEFAULT_PROCESSES = 3;
const GB = 1024 ** 3;

/**
 * How many parse processes the parse worker runs (S28). demoparser2 blocks
 * its process for a whole native parse, so only separate processes analyse
 * demos side by side; each one needs up to ~2.4 GB for a long match.
 *
 * PARSE_WORKERS=N asks for N (capped at the core count). Unset: up to 3, one
 * per two cores and per 3 GB beyond the 6 GB left for the app, the database
 * and the system.
 */
export function parseProcessCount(env: string | undefined, cores: number, memBytes: number): number {
  const asked = Number(env);
  if (env && Number.isFinite(asked) && asked >= 1) return Math.min(Math.floor(asked), Math.max(1, cores));
  const fit = Math.min(cores / 2, (memBytes - 6 * GB) / (3 * GB));
  return Math.max(1, Math.min(MAX_DEFAULT_PROCESSES, Math.floor(fit)));
}
