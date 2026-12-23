import { headers } from "next/headers";
import { requestOrigin } from "@/lib/request-origin";
import { safeCallbackPath } from "@/lib/safe-callback";

/** `?callbackUrl=` of a server page as a safe path on this site, or null. */
export async function callbackParam(searchParams: Promise<{ callbackUrl?: string | string[] }>): Promise<string | null> {
  const { callbackUrl } = await searchParams;
  return safeCallbackPath(callbackUrl, requestOrigin(await headers()));
}
