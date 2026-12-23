import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { Unlink } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { EmptyState, UserAvatar, buttonVariants } from "@/components/ui";
import { Studio, StudioHeader } from "@/components/studio";
import { AcceptInviteButton, PrivacyInfo } from "@/components/friends/friend-actions";
import { findFriendship, isFriendCode } from "@/lib/friends/load";

interface Props {
  params: Promise<{ code: string }>;
}

/** /friends/add/<code> — a friend's invite link: shows who sent it, one tap adds them (S25). A replaced or mistyped link says so. */
export default async function AddFriendPage({ params }: Props) {
  const session = await getServerSession(authOptions);
  // The middleware sends signed-out visitors to /login and back here.
  if (!session?.user?.id) redirect("/login");
  const { code } = await params;
  const { t } = await getT();
  const select = { id: true, name: true, image: true, faceitNickname: true } as const;
  const [owner, me] = await Promise.all([
    isFriendCode(code) ? prisma.user.findUnique({ where: { friendCode: code }, select }) : null,
    prisma.user.findUnique({ where: { id: session.user.id }, select }),
  ]);
  if (!owner) {
    return (
      <Studio>
        <StudioHeader title={t("friends.inviteTitle")} />
        <EmptyState
          icon={Unlink}
          title={t("friends.inviteGone")}
          className="rounded-none border-0 bg-transparent shadow-none"
          action={
            <Link href="/friends" className={buttonVariants({ variant: "cta" })}>
              {t("friends.title")}
            </Link>
          }
        />
      </Studio>
    );
  }
  if (owner.id === session.user.id) redirect("/friends");
  const existing = await findFriendship(prisma, session.user.id, owner.id);
  if (existing?.status === "accepted") redirect("/friends");
  const name = owner.name?.trim() || owner.faceitNickname || t("friends.someone");

  const myName = me?.name?.trim() || me?.faceitNickname || t("friends.me");

  return (
    <Studio>
      <StudioHeader title={t("friends.inviteTitle")} />
      <div className="flex flex-col items-center px-3 pb-12 pt-10 text-center sm:px-5 md:pt-16">
        <div className="flex w-full max-w-xs items-center" aria-hidden>
          <UserAvatar name={name} image={owner.image} size="lg" className="h-20 w-20 text-2xl shadow-[0_0_0_3px_var(--accent)]" />
          <span className="min-w-0 flex-1 border-t-2 border-dashed border-[var(--accent)]" />
          <UserAvatar name={myName} image={me?.image} size="lg" className="h-20 w-20 text-2xl shadow-[0_0_0_2px_var(--border-active)]" />
        </div>
        <p className="mt-8 max-w-full break-words font-display text-3xl font-bold text-[var(--text-primary)]">{name}</p>
        <p className="mt-1 text-base text-[var(--text-secondary)]">{t("friends.inviteFrom")}</p>
        <div className="mb-8 mt-6 max-w-sm text-balance text-sm text-[var(--text-primary)]">
          {t("friends.inviteBody")} <PrivacyInfo />
        </div>
        <AcceptInviteButton code={code} name={name} />
      </div>
    </Studio>
  );
}
