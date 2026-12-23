import { redirect } from "next/navigation";
import { matchesHref, matchesParams } from "@/components/match-list/format";

/** The library and the match list are one screen now: /matches. */
export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ map?: string | string[]; page?: string | string[] }>;
}) {
  redirect(matchesHref(matchesParams(await searchParams)));
}
