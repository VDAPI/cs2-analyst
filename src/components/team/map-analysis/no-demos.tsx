import Link from "next/link";
import { buttonVariants } from "@/components/ui";
import { getT } from "@/lib/i18n/server";

export async function NoDemos({ shared }: { shared?: boolean }) {
  const { t } = await getT();
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
      <p className="text-[var(--text-secondary)]">{t("teamMap.noDemos")}</p>
      {!shared && (
        <Link href="/upload" className={buttonVariants({ variant: "cta" })}>
          {t("teamMap.upload")}
        </Link>
      )}
    </div>
  );
}
