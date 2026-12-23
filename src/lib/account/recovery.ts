/**
 * Forgotten password without e-mail (the app sends none): a one-time backup
 * code, shown to the player once and stored only as sha256 (the code is 100
 * random bits, so a slow hash would add nothing). Changing the password with
 * it makes a new code and refuses every session signed in before.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { normalizeEmail } from "@/lib/email";

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(200, "Password must be at most 200 characters");

/** 32 characters (5 bits each, no bias from `& 31`), without 0/O and 1/I. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const GROUPS = 4;
const GROUP = 5;
const LENGTH = GROUPS * GROUP;

/** A new code, e.g. "K7QFM-29XMA-PL4TB-R3WTC". */
export function newRecoveryCode(): string {
  const chars = [...randomBytes(LENGTH)].map((b) => ALPHABET[b & 31]);
  return Array.from({ length: GROUPS }, (_, i) => chars.slice(i * GROUP, (i + 1) * GROUP).join("")).join("-");
}

/** sha256 of the code as typed: case, spaces and dashes don't matter. */
export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(code.toUpperCase().replace(/[^A-Z0-9]/g, "")).digest("hex");
}

export function recoveryCodeMatches(code: string, storedHash: string | null | undefined): boolean {
  // Always compares, so a missing account or code costs the same.
  const equal = timingSafeEqual(Buffer.from(hashRecoveryCode(code)), Buffer.from((storedHash ?? "").padEnd(64, "-").slice(0, 64)));
  return equal && Boolean(storedHash);
}

/**
 * Whether a session signed in at `signedInAt` (JWT field, ms) still counts.
 * Tokens from before that field only pass while the account has no cut-off.
 */
export function sessionStillValid(signedInAt: unknown, validFrom: Date | null): boolean {
  if (!validFrom) return true;
  return typeof signedInAt === "number" && signedInAt >= validFrom.getTime();
}

/**
 * The account behind a typed address. Emails are stored normalized; accounts
 * from before that keep their spelling ("John@X.com") and match only when
 * unambiguous. Both queries always run, so the time doesn't tell which hit.
 */
export async function findUserByEmail(prisma: PrismaClient, typed: string) {
  const email = normalizeEmail(typed);
  const select = { id: true, name: true, email: true, password: true, recoveryCodeHash: true } as const;
  const [exact, similar] = await Promise.all([
    prisma.user.findUnique({ where: { email }, select }),
    prisma.user.findMany({ where: { email: { equals: email, mode: "insensitive" } }, select, take: 10 }),
  ]);
  if (exact) return exact;
  // The insensitive match is an ILIKE: "_" in an address is a wildcard there.
  const same = similar.filter((u) => u.email && normalizeEmail(u.email) === email);
  return same.length === 1 ? same[0] : null;
}

/**
 * Sets a new password with the backup code and returns the next code, or null
 * when anything is wrong (no such account, no password, bad or used code).
 */
export async function resetPassword(
  prisma: PrismaClient,
  input: { email: string; code: string; password: string }
): Promise<string | null> {
  // Hashed first, for every request: the slow part must not depend on the account.
  const password = await bcrypt.hash(input.password, 12);
  const user = await findUserByEmail(prisma, input.email);
  const ok = recoveryCodeMatches(input.code, user?.recoveryCodeHash);
  if (!ok || !user?.password) return null;

  const code = newRecoveryCode();
  const now = new Date();
  // Conditional on the code just checked: of two parallel requests only one uses it.
  const { count } = await prisma.user.updateMany({
    where: { id: user.id, recoveryCodeHash: user.recoveryCodeHash },
    data: { password, recoveryCodeHash: hashRecoveryCode(code), recoveryCodeAt: now, sessionsValidFrom: now },
  });
  return count === 1 ? code : null;
}

export type IssueResult = { code: string } | { error: "no_password" | "wrong_password" | "conflict" };

/** A new code for a signed-in account, after checking its current password. */
export async function issueRecoveryCode(prisma: PrismaClient, userId: string, password: string): Promise<IssueResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { password: true, recoveryCodeHash: true },
  });
  if (!user?.password) return { error: "no_password" };
  if (!(await bcrypt.compare(password, user.password))) return { error: "wrong_password" };

  const code = newRecoveryCode();
  // Unless the password or the code changed meanwhile: the code shown last must be the one stored.
  const { count } = await prisma.user.updateMany({
    where: { id: userId, password: user.password, recoveryCodeHash: user.recoveryCodeHash },
    data: { recoveryCodeHash: hashRecoveryCode(code), recoveryCodeAt: new Date() },
  });
  return count === 1 ? { code } : { error: "conflict" };
}
