/**
 * Why an analysis failed, from the error stored on the upload (English, for
 * the server log and the admin panel) to what the player reads and can do.
 */
export type FailureReason =
  | "notDemo"
  | "csgo"
  | "damaged"
  | "tooLarge"
  | "missing"
  | "gone"
  | "notReady"
  | "interrupted"
  | "server";

const RULES: Array<[RegExp, FailureReason]> = [
  [/CS:GO demo/i, "csgo"],
  [/not (a|an) CS2 demo|not a Source ?2|Only \.dem/i, "notDemo"],
  [/corrupt|damaged|unexpected end|malformed|out of bounds|EntityNotFound|DemoEndsEarly|no rounds/i, "damaged"],
  [/larger than|too large/i, "tooLarge"],
  [/no longer available|is gone/i, "gone"],
  [/not ready|not yet available|not found \(404\)|Empty demo resource/i, "notReady"],
  [/file is missing|ENOENT|NoSuchKey/i, "missing"],
  [/stalled|interrupted/i, "interrupted"],
];

export function failureReason(error: string | null | undefined): FailureReason {
  return RULES.find(([pattern]) => pattern.test(error ?? ""))?.[1] ?? "server";
}

/** The same file would fail again: the player needs another one, not a retry. */
export function needsNewFile(reason: FailureReason): boolean {
  return reason === "notDemo" || reason === "csgo" || reason === "damaged" || reason === "tooLarge" || reason === "missing";
}

/** The database, Redis or the network was briefly away: worth running again by itself. */
export function isTransient(error: string): boolean {
  return /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|EAI_AGAIN|socket hang up|fetch failed|Can't reach database|connection (was )?(closed|terminated|pool)|Transaction API error|Transaction already closed|deadlock|write conflict/i.test(
    error
  );
}
