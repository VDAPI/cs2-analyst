const VARIABLE = { sans: "--font-geist-sans", mono: "--font-geist-mono", display: "--font-chakra-petch" };

const fonts = new Map<string, string>();

/**
 * Font family for `ctx.font`. next/font gives its families generated names, so
 * the real one is only known through the CSS variable ("Geist" itself is not a
 * font of the page).
 */
export function pageFont(name: keyof typeof VARIABLE): string {
  let family = fonts.get(name);
  if (!family) {
    const loaded = getComputedStyle(document.documentElement).getPropertyValue(VARIABLE[name]).trim();
    family = [loaded, name === "mono" ? "monospace" : "sans-serif"].filter(Boolean).join(", ");
    if (loaded) fonts.set(name, family);
  }
  return family;
}
