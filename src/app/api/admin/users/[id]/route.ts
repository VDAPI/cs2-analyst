import { NextResponse } from "next/server";
import { z } from "zod";
import { changeRole } from "@/lib/account/recovery";
import { prisma } from "@/lib/db/prisma";
import { GRANTING_STATUSES } from "@/lib/billing/state";
import { getAdminUser } from "@/lib/admin/session";

const patchSchema = z
  .object({
    plan: z.enum(["FREE", "PRO", "TEAM"]).optional(),
    role: z.enum(["USER", "ADMIN"]).optional(),
    /** Per-user monthly demo limit; null goes back to the plan default. */
    monthlyDemoLimit: z.number().int().min(0).max(100_000).nullable().optional(),
  })
  .strict();

/** PATCH /api/admin/users/[id] — change a player's plan, role or monthly limit. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const data = parsed.data;
  if (id === admin.id && data.role === "USER") {
    return NextResponse.json({ error: "Nie możesz odebrać admina samemu sobie" }, { status: 409 });
  }

  const exists = await prisma.user.findUnique({ where: { id }, select: { plan: true } });
  if (!exists) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // A live subscription sets the plan: a change by hand would vanish on the next Stripe sync.
  if (data.plan && data.plan !== exists.plan) {
    const live = await prisma.billingSubscription.count({ where: { userId: id, status: { in: [...GRANTING_STATUSES] } } });
    if (live > 0) return NextResponse.json({ error: "Plan ustawia Stripe" }, { status: 409 });
  }

  const { role, ...rest } = data;
  const user = await prisma.$transaction(async (tx) => {
    if (role) await changeRole(tx, id, role);
    return tx.user.update({
      where: { id },
      data: rest,
      select: { id: true, plan: true, role: true, monthlyDemoLimit: true },
    });
  });
  console.log(`[admin] user=${id} updated by=${admin.id}: ${JSON.stringify(data)}`);
  return NextResponse.json({ user });
}
