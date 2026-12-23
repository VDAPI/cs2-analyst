"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, Globe } from "lucide-react";
import { Button, Input, buttonVariants, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { isValidSlug, normalizeSlug, profilePath } from "@/lib/sharing/share";
import { useKeptState } from "./kept-state";
import { SettingsRow, Switch } from "./settings-row";
import { useCopyLink } from "./use-copy-link";

/** Public profile at /u/<slug> (S16): on/off and its address. */
export function PublicProfileRow({ enabled, slug: savedSlug }: { enabled: boolean; slug: string }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const copyLink = useCopyLink();
  const [on, setOn] = useKeptState("profile.on", enabled);
  const [saved, setSaved] = useKeptState("profile.saved", savedSlug);
  const [slug, setSlug] = useKeptState("profile.slug", savedSlug);
  const [error, setError] = useKeptState<string | null>("profile.error", null);
  const [busy, setBusy] = useState(false);

  async function save(nextOn: boolean) {
    const next = normalizeSlug(slug);
    if (!isValidSlug(next)) return setError(t("publicProfile.invalid"));
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/user/public-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextOn, slug: next }),
      });
      if (res.status === 409) return setError(t("publicProfile.taken"));
      if (res.status === 400) return setError(t("publicProfile.invalid"));
      if (!res.ok) throw new Error(String(res.status));
      setOn(nextOn);
      setSlug(next);
      setSaved(next);
      toast({ title: t("publicProfile.saved"), variant: "success" });
      router.refresh();
    } catch {
      toast({ title: t("common.error"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsRow
      id="profil-publiczny"
      icon={<Globe className="h-[18px] w-[18px]" />}
      title={t("publicProfile.title")}
      info={t("publicProfile.description")}
      openWhen={on || error !== null}
      action={<Switch checked={on} disabled={busy} label={t("publicProfile.title")} onChange={save} />}
      panel={
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save(on);
          }}
        >
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-0 grow-[99] basis-44">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center font-mono text-[13px] text-[var(--text-tertiary)]">
                /u/
              </span>
              <Input
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
                maxLength={40}
                autoComplete="off"
                spellCheck={false}
                aria-label={t("publicProfile.address")}
                aria-invalid={error ? true : undefined}
                className="h-11 py-0 pl-10 pr-2 font-mono md:h-9 md:text-[13px]"
              />
            </div>
            {(slug !== saved || on) && (
              <div className="flex grow gap-2 *:grow md:*:h-9">
                {slug !== saved ? (
                  <Button type="submit" size="sm" disabled={busy}>
                    {t("common.save")}
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => copyLink(profilePath(saved), t("publicProfile.title"))}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden />
                      {t("shares.copy")}
                    </Button>
                    <Link href={profilePath(saved)} target="_blank" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                      {t("common.open")}
                    </Link>
                  </>
                )}
              </div>
            )}
          </div>
          {error && (
            <p role="alert" className="text-xs text-[var(--mistake)]">
              {error}
            </p>
          )}
        </form>
      }
    />
  );
}
