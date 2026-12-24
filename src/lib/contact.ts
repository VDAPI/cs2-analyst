/**
 * Where players write to a person: `CONTACT_EMAIL`, the only place the address
 * is kept (this repository is public). Null when unset or not an address; the
 * screens then leave the line out.
 */
export function contactEmail(env: Record<string, string | undefined> = process.env): string | null {
  const value = env.CONTACT_EMAIL?.trim() ?? "";
  return /^[^\s@<>"?&]+@[^\s@<>"?&]+\.[^\s@<>"?&]+$/.test(value) ? value : null;
}
