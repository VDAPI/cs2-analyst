import { redirect } from "next/navigation";
import { trainingHref } from "@/components/training/context";

/** Moved: progress is a tab of the Training screen. */
export default async function ProgressPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  redirect(trainingHref("postep", await searchParams));
}
