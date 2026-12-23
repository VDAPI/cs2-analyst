/** Shared shape of a row on /matches; the columns are added per kind of row. */
export const ROW =
  "relative grid min-h-[62px] items-center gap-x-3 border-t border-[var(--divider)] py-2 pl-3 pr-1.5 first:border-t-0 md:gap-x-3.5 md:pl-3.5 md:pr-2";

/** map · name · score · rating · ADR · actions; on a phone map · name · score · menu. */
export const MATCH_COLUMNS =
  "grid-cols-[40px_minmax(0,1fr)_auto_44px] md:grid-cols-[40px_minmax(0,1fr)_72px_60px_60px_176px]";
