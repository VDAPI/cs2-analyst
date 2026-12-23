import { redirect } from "next/navigation";
import { trainingHref } from "@/components/training/context";

/** Moved: the week's advice is a tab of the Training screen. */
export default async function CoachPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  redirect(trainingHref("porady", await searchParams));
}
