/** Browser calls shared by the entry screens. */

async function post(url: string, body: unknown): Promise<Response | null> {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
}

export type CodeError = "wrong_password" | "limited" | "failed";

/** A new backup code of the signed-in account. */
export async function makeRecoveryCode(password: string): Promise<{ code: string } | { error: CodeError }> {
  const res = await post("/api/user/recovery-code", { password });
  if (res?.ok) return { code: ((await res.json()) as { recoveryCode: string }).recoveryCode };
  return { error: res?.status === 403 ? "wrong_password" : res?.status === 429 ? "limited" : "failed" };
}

/** Joins the team; its address, or null (full, link replaced…: the invite page says which). */
export async function joinTeam(code: string, steamId?: string | null): Promise<string | null> {
  const res = await post("/api/teams/join", { code, ...(steamId ? { steamId } : {}) });
  if (!res?.ok) return null;
  return `/team/${((await res.json()) as { id: string }).id}`;
}

/**
 * The password typed on /register, kept in this tab's memory only (gone on a
 * reload) so /welcome can make the backup code without asking for it again.
 */
let typedPassword: string | null = null;
export const keepPassword = (password: string | null) => {
  typedPassword = password;
};
export const keptPassword = () => typedPassword;
