/**
 * "Side Alley 6, Mid 3"; a single one that is all of `of` goes without its
 * number. With `max`, the rest are only counted: "mezii 6, apEX 3 +2".
 */
export const counted = (xs: ReadonlyArray<readonly [name: string, n: number]>, of: number, max = xs.length) =>
  xs
    .slice(0, max)
    .map(([name, n]) => (xs.length === 1 && n === of ? name : `${name} ${n}`))
    .join(", ") + (xs.length > max ? ` +${xs.length - max}` : "");
