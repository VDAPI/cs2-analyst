import type { AdapterAccount } from "next-auth/adapters";

/**
 * next-auth-steam puts `steamId` among the tokens, which the Account table has
 * no column for (the id is already providerAccountId). Without this the very
 * first Steam sign-in of a new player creates the user, then ends on an error.
 */
export function accountRow(account: AdapterAccount): AdapterAccount {
  const row: AdapterAccount & { steamId?: string } = { ...account };
  delete row.steamId;
  return row;
}
