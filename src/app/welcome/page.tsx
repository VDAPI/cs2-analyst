import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { callbackParam } from "@/lib/callback-param";
import { UNSAVED_CODE_COOKIE, withCallback } from "@/lib/safe-callback";
import { AuthShell } from "@/components/auth/auth-shell";
import { FirstSteps } from "@/components/auth/first-steps";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("auth.welcomeMetaTitle") };
}

interface Props {
  searchParams: Promise<{ callbackUrl?: string }>;
}

/** The first steps after /register, and after the first Steam sign-in (NextAuth `pages.newUser`). */
export default async function WelcomePage({ searchParams }: Props) {
  const callback = await callbackParam(searchParams);
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect(withCallback("/login", callback));
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      name: true,
      password: true,
      recoveryCodeHash: true,
      teams: { where: { role: "OWNER" }, orderBy: { joinedAt: "desc" }, take: 1, select: { team: { select: { inviteCode: true } } } },
    },
  });
  if (!user) redirect("/login");
  const unsaved = (await cookies()).has(UNSAVED_CODE_COOKIE);
  return (
    <AuthShell>
      <FirstSteps
        callback={callback}
        name={user.name ?? ""}
        needsCode={Boolean(user.password) && (!user.recoveryCodeHash || unsaved)}
        squadCode={user.teams[0]?.team.inviteCode ?? null}
      />
    </AuthShell>
  );
}
