/** Breaks a line only between its facts: "z Banana 8" never leaves its 8 behind. A long one still breaks. */
export const unbroken = (line: string) => line.split(" · ").map((x) => (x.length <= 24 ? x.replaceAll(" ", "\u00a0") : x)).join(" · ");
