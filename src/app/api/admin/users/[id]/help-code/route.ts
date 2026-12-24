import { after, NextResponse } from "next/server";
import { HELP_CODE_HOURS, issueHelpCode } from "@/lib/account/recovery";
import { getAdminUser } from "@/lib/admin/session";
import { prisma } from "@/lib/db/prisma";
import { appBaseUrl } from "@/lib/discord/rest";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n/config";
import { createT } from "@/lib/i18n/translate";
import { notifyHelpCode } from "@/lib/notifications/notify";
import { rateLimit } from "@/lib/security/rate-limit-http";

const STATUS = { not_found: 404, no_password: 409, is_admin: 409, was_admin: 409 } as const;

/**
 * POST /api/admin/users/[id]/help-code — a one-time code for a player who lost
 * the password and their own backup code, with a ready message in the player's
 * language. The code is shown once and never logged.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const limited = await rateLimit("helpCode", admin.id);
  if (limited) return limited;
  const { id } = await params;

  const result = await issueHelpCode(prisma, id, admin.id);
  if ("error" in result) {
    return NextResponse.json({ error: "Could not issue a code", code: result.error }, { status: STATUS[result.error] });
  }
  console.log(`[admin] help code for user=${id} issued by=${admin.id}`);
  const user = await prisma.user.findUniqueOrThrow({ where: { id }, select: { id: true, locale: true } });
  after(() => notifyHelpCode(prisma, user)); // a slow push service must not hold back the code

  const t = createT(isLocale(user.locale) ? user.locale : DEFAULT_LOCALE);
  const base = appBaseUrl();
  return NextResponse.json(
    {
      helpCode: result.code,
      expiresAt: result.expiresAt.toISOString(),
      subject: t("admin.users.help.mailSubject"),
      message: t("admin.users.help.mailBody", { url: `${base}/recover`, code: result.code, h: HELP_CODE_HOURS }),
      // The player can't open an address of this computer: the admin is told.
      localLink: /^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(base),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
