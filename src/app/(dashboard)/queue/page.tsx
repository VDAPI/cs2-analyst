import { redirect } from "next/navigation";

/** The analysis queue is the top of /matches; old links and notifications still land there. */
export default function QueuePage() {
  redirect("/matches");
}
