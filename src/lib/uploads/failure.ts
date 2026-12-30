/**
 * Why an analysis failed, from the error stored on the upload (English, for
 * the server log and the admin panel) to what the player reads and can do.
 */
const REASONS = ["notDemo", "csgo", "damaged", "tooLarge", "missing", "gone", "notReady", "interrupted", "unread", "server"] as const;
export type FailureReason = (typeof REASONS)[number];

export function isFailureReason(value: unknown): value is FailureReason {
  return (REASONS as readonly unknown[]).includes(value);
}

const RULES: Array<[RegExp, FailureReason]> = [
  [/CS:GO demo/i, "csgo"],
  [/corrupt|damaged|unexpected end|malformed|out of bounds|DemoEndsEarly|no rounds|OutOfB(ytes|its)Error|FailedByteRead|DecompressionFailure|OutOfBounds|UnknownDemoCmd|ClassMapperNotFound/i, "damaged"],
  [/not (a|an) CS2 demo|not a Source ?2|Only \.dem/i, "notDemo"],
  [/larger than|too large/i, "tooLarge"],
  [/no longer available|is gone/i, "gone"],
  [/file is missing|ENOENT|NoSuchKey|R2 GET .* 404/i, "missing"],
  [/not ready|not yet available|not found \(404\)|Empty demo resource|no download_url/i, "notReady"],
  [/stalled|interrupted/i, "interrupted"],
  // What a demo from after a CS2 update gives with an older demoparser2: the file is fine, updating the parser fixes it.
  [/EntityNotFound/i, "unread"],
];

export function failureReason(error: string | null | undefined): FailureReason {
  return RULES.find(([pattern]) => pattern.test(error ?? ""))?.[1] ?? "server";
}

/** The same file would fail again: the player needs another one, not a retry. */
export function needsNewFile(reason: FailureReason): boolean {
  return !["notReady", "interrupted", "unread", "server"].includes(reason);
}

/** The database, Redis or the network was briefly away: worth running again by itself. */
export function isTransient(error: string): boolean {
  return /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|EAI_AGAIN|socket hang up|fetch failed|Can't reach database|connection (is |was )?(closed|terminated|pool)|closed the connection|terminating connection|Transaction API error|Transaction already closed|deadlock|write conflict/i.test(
    error
  );
}
