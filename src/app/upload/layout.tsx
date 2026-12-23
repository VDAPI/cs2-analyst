import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { AppShell } from "@/components/layout/app-shell";
import { currentUserIsAdmin } from "@/lib/admin/session";

// /upload lives outside the (dashboard) group but shares its navigation shell.
export default async function UploadLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The middleware only checks the cookie's signature; a deleted account or a
  // session from before a password reset has no user and must sign in again.
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  return <AppShell isAdmin={await currentUserIsAdmin()}>{children}</AppShell>;
}
