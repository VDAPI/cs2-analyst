/** Route-handler side of live sessions. */
import { NextResponse } from "next/server";
import { LiveUnavailableError } from "./redis";

export const liveNotFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** Redis down → 503 "unavailable": the replay goes on, only the session doesn't. */
export async function liveAnswer(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof LiveUnavailableError) return NextResponse.json({ error: "unavailable" }, { status: 503 });
    throw err;
  }
}
