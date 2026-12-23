import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { passwordSchema, resetPassword } from "@/lib/account/recovery";
import { normalizeEmail } from "@/lib/email";
import { clearRateLimit, clientIp } from "@/lib/security/rate-limit";
import { rateLimit } from "@/lib/security/rate-limit-http";

const schema = z.object({
  email: z.string().trim().min(1).max(254).transform(normalizeEmail),
  code: z.string().min(1).max(64),
  password: passwordSchema,
});

/**
 * POST /api/auth/recover — a new password with the backup code (signed out).
 * One answer for a wrong code, a used one and an unknown address.
 */
export async function POST(req: Request) {
  const byIp = await rateLimit("recoverIp", clientIp(req.headers));
  if (byIp) return byIp;

  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const byEmail = await rateLimit("recoverEmail", body.data.email);
  if (byEmail) return byEmail;

  const recoveryCode = await resetPassword(prisma, body.data);
  if (!recoveryCode) return NextResponse.json({ error: "Wrong or used code", code: "invalid_code" }, { status: 403 });
  // Wrong guesses of the forgotten password must not lock out the new one.
  await clearRateLimit("loginEmail", body.data.email);
  return NextResponse.json({ recoveryCode }, { headers: { "Cache-Control": "no-store" } });
}
