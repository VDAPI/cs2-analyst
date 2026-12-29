import type { MechanicsCell, MechanicsRow } from "@/lib/findings/mechanics-view";
import { pl } from "@/lib/i18n/messages/pl";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { localNumbers } from "@/components/match/situation-metric";
import { formatNormValue } from "@/lib/norms/view";

const METRIC = pl.raport.mechanika.metric;
const OF = pl.raport.mechanika.of;

/** Our short name and definition; a metric this screen doesn't know keeps the analysis' own label. */
export const copyOf = ({ key, label, hint }: MechanicsRow["metric"], t: TFunction) =>
  key in METRIC
    ? { name: t(`raport.mechanika.metric.${key as keyof typeof METRIC}.name`), info: t(`raport.mechanika.metric.${key as keyof typeof METRIC}.info`) }
    : { name: label, info: hint };

/** What the tries of a rate are: "pojedynków". */
export const triesOf = (key: string, t: TFunction) => (key in OF ? t(`raport.mechanika.of.${key as keyof typeof OF}`) : "");

export const valueText = (v: number | null, unit: string, locale: Locale) => localNumbers(formatNormValue(v, unit), locale);

/** A rate over a handful of tries reads as "2/9", not as a percentage. */
export const cellText = (c: MechanicsCell, unit: string, locale: Locale) =>
  c.small && c.value != null && c.part != null ? `${c.part}/${c.samples}` : valueText(c.value, unit, locale);
