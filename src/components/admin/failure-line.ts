import type { TFunction } from "@/lib/i18n/translate";
import { failureReason } from "@/lib/uploads/failure";

/** Why an analysis failed, for the admin: the first sentence is the reason, the second is advice for the player. */
export function failureLine(t: TFunction, error: string | null): string {
  return t(`queue.failure.${failureReason(error)}`).split(". ")[0].replace(/\.$/, "");
}
