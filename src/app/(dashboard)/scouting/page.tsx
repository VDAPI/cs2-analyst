import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { ScoutingView } from "./scouting-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("scouting.title") };
}

export default async function ScoutingPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  const { room } = await searchParams;
  return <ScoutingView initialRoom={room ?? ""} />;
}
