import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { issueRecoveryCode } from "@/lib/account/recovery";
import { rateLimit } from "@/lib/security/rate-limit-http";

const schema = z.object({ password: z.string().min(1).max(200) });
const STATUS = { wrong_password: 403, no_password: 409, conflict: 409 } as const;

/** POST /api/user/recovery-code — a new backup code (the old one stops working); asks for the password. */
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("recoveryCode", session.user.id);
  if (limited) return limited;

  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const result = await issueRecoveryCode(prisma, session.user.id, body.data.password);
  if ("error" in result) {
    return NextResponse.json({ error: "Could not make a code", code: result.error }, { status: STATUS[result.error] });
  }
  return NextResponse.json({ recoveryCode: result.code }, { headers: { "Cache-Control": "no-store" } });
}
