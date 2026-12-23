import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Plan } from "@prisma/client";
import { Card } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { formatLimit } from "@/lib/limits";
import { cn } from "@/lib/utils/cn";

const PLAN_LABEL: Record<Plan, MessageKey> = {
  FREE: "settings.planFree",
  PRO: "settings.planPro",
  TEAM: "settings.planTeam",
};

/** Plan in one line; everything else about it is on /billing. */
export async function PlanCard({ plan, used, limit }: { plan: Plan; used: number; limit: number }) {
  const { t } = await getT();
  return (
    <Card className="md:p-4" data-testid="settings-plan">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="font-display text-[15px] font-semibold text-[var(--text-primary)]">{t(PLAN_LABEL[plan])}</h2>
        <p className="text-[13px] text-[var(--text-secondary)] max-sm:order-last max-sm:w-full">
          <span className="font-mono tabular-nums">
            {used}/{formatLimit(limit)}
          </span>{" "}
          {t("settings.planMonth")}
        </p>
        <Link
          href="/billing"
          className="ml-auto inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] max-md:-my-2.5 max-md:min-h-11"
        >
          {t("settings.billingLink")}
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      {Number.isFinite(limit) && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--surface-4)]" aria-hidden>
          <div
            className={cn("h-full rounded-full", used >= limit ? "bg-[var(--warning)]" : "bg-[var(--accent)]")}
            style={{ width: `${limit > 0 ? Math.min(100, (used / limit) * 100) : 100}%` }}
          />
        </div>
      )}
    </Card>
  );
}
