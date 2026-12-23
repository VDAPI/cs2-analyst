import { redirect } from "next/navigation";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The norms live on "Ty vs pro" now; old links keep their map, side and rank. */
export default async function ProNormsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const next = new URLSearchParams();
  for (const key of ["map", "side", "rank"]) {
    const value = sp[key];
    if (typeof value === "string" && value) next.set(key, value);
  }
  next.set("tab", "normy");
  redirect(`/play-like-pro?${next}`);
}
