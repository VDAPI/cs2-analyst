import { redirect } from "next/navigation";

/** Premier matches live in "Add matches"; old links keep working. */
export default function PremierPage() {
  redirect("/upload?tab=premier");
}
