/**
 * Forgotten password without e-mail (the app sends none): a one-time backup
 * code, shown to the player once and stored only as sha256 (the code is 100
 * random bits, so a slow hash would add nothing). Changing the password with
 * it makes a new code and refuses every session signed in before.
 *
 * A player who lost the code too writes to CONTACT_EMAIL; an admin then issues
 * a help code (`AccountHelpCode`): it works once, for a day, next to the
 * player's own code.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import type { Prisma, PrismaClient, UserRole } from "@prisma/client";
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

/** How long a code issued by an admin works. */
export const HELP_CODE_HOURS = 24;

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
  const now = new Date();
  // Asked also without an account, so the time doesn't tell.
  const help = await prisma.accountHelpCode.findFirst({
    where: { userId: user?.id ?? "", usedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
    select: { id: true, codeHash: true },
  });
  const own = recoveryCodeMatches(input.code, user?.recoveryCodeHash);
  const helped = recoveryCodeMatches(input.code, help?.codeHash);
  if ((!own && !helped) || !user?.password) return null;
  // Only the own code opens an admin account, also one promoted after the help code.
  const playersOnly = own ? {} : { role: "USER" as const };

  const code = newRecoveryCode();
  return prisma.$transaction(async (tx) => {
    // Every reset replaces the player's own code, so of two parallel requests
    // (with either code) only the first still finds the one read above.
    const { count } = await tx.user.updateMany({
      where: { id: user.id, recoveryCodeHash: user.recoveryCodeHash, ...playersOnly },
      data: { password, recoveryCodeHash: hashRecoveryCode(code), recoveryCodeAt: now, sessionsValidFrom: now },
    });
    if (count !== 1) return null;
    if (helped && help) await tx.accountHelpCode.updateMany({ where: { id: help.id }, data: { usedAt: now } });
    await expireHelpCodes(tx, user.id, now);
    return code;
  });
}

/** Help codes not used yet stop working (their rows stay as the log). */
async function expireHelpCodes(tx: Prisma.TransactionClient, userId: string, now: Date) {
  await tx.accountHelpCode.updateMany({ where: { userId, usedAt: null, expiresAt: { gt: now } }, data: { expiresAt: now } });
}

export type HelpCodeRefusal = "no_password" | "is_admin" | "was_admin";
export type HelpCodeResult = { code: string; expiresAt: Date } | { error: "not_found" | HelpCodeRefusal };

/**
 * Why this account can't get a help code. Never an admin's, nor one that was
 * an admin a day ago: one stolen admin session must not take over the others
 * by taking the role away first.
 */
export function helpCodeRefusal(
  user: { password: string | null; role: UserRole; adminRemovedAt: Date | null },
  now = new Date()
): HelpCodeRefusal | null {
  if (user.role === "ADMIN") return "is_admin";
  if (user.adminRemovedAt && now.getTime() - user.adminRemovedAt.getTime() < HELP_CODE_HOURS * 3_600_000) return "was_admin";
  return user.password ? null : "no_password";
}

/** Gives or takes the admin role; a waiting help code stops working and a removal is dated. */
export async function changeRole(tx: Prisma.TransactionClient, userId: string, role: UserRole, now = new Date()) {
  const { count } = await tx.user.updateMany({
    where: { id: userId, role: role === "ADMIN" ? "USER" : "ADMIN" },
    data: role === "ADMIN" ? { role } : { role, adminRemovedAt: now },
  });
  if (count === 1) await expireHelpCodes(tx, userId, now);
}

/** A help code from an admin; an earlier unused one stops working. */
export async function issueHelpCode(prisma: PrismaClient, userId: string, adminId: string): Promise<HelpCodeResult> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { password: true, role: true, adminRemovedAt: true } });
  if (!user) return { error: "not_found" };
  const now = new Date();
  const refusal = helpCodeRefusal(user, now);
  if (refusal) return { error: refusal };

  const code = newRecoveryCode();
  const expiresAt = new Date(now.getTime() + HELP_CODE_HOURS * 3_600_000);
  await prisma.$transaction(async (tx) => {
    await expireHelpCodes(tx, userId, now);
    await tx.accountHelpCode.create({ data: { userId, adminId, codeHash: hashRecoveryCode(code), createdAt: now, expiresAt } });
  });
  return { code, expiresAt };
}

export type IssueResult = { code: string } | { error: "no_password" | "wrong_password" | "conflict" };

/** A new code for a signed-in account, after checking its current password. Cancels an admin's help code too. */
export async function issueRecoveryCode(prisma: PrismaClient, userId: string, password: string): Promise<IssueResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { password: true, recoveryCodeHash: true },
  });
  if (!user?.password) return { error: "no_password" };
  if (!(await bcrypt.compare(password, user.password))) return { error: "wrong_password" };

  const code = newRecoveryCode();
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    // Unless the password or the code changed meanwhile: the code shown last must be the one stored.
    const { count } = await tx.user.updateMany({
      where: { id: userId, password: user.password, recoveryCodeHash: user.recoveryCodeHash },
      data: { recoveryCodeHash: hashRecoveryCode(code), recoveryCodeAt: now },
    });
    if (count !== 1) return { error: "conflict" };
    await expireHelpCodes(tx, userId, now);
    return { code };
  });
}
