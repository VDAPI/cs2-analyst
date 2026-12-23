"use client";

import { useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, Globe, TriangleAlert } from "lucide-react";
import { Button, InfoPopover, Input, buttonVariants, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import type { PublicProfileShow } from "@/lib/progress/public-profile";
import { isValidSlug, normalizeSlug, profilePath } from "@/lib/sharing/share";
import { cn } from "@/lib/utils/cn";
import { useKeptState } from "./kept-state";
import { ShowPreview } from "./profile-show-preview";
import { SettingsRow, Switch } from "./settings-row";
import { useCopyLink } from "./use-copy-link";

export interface PublicProfileSettings {
  enabled: boolean;
  /** The address, a suggestion until first saved. */
  slug: string;
  /** The saved address holds the FACEIT nickname (suggested so in the past). */
  nickInAddress: boolean;
  /** What the player agreed to show on top of the basics; everything off by default. */
  show: PublicProfileShow;
  /** Steam or FACEIT is linked: without it the profile can't tell who the player is. */
  linked: boolean;
}

const SHOW_SWITCHES: Array<{ key: keyof PublicProfileShow; label: MessageKey; effect: MessageKey }> = [
  { key: "role", label: "publicProfile.showRole", effect: "publicProfile.effectRole" },
  { key: "faceit", label: "publicProfile.showFaceit", effect: "publicProfile.effectFaceit" },
  { key: "maps", label: "publicProfile.showMaps", effect: "publicProfile.effectMaps" },
  { key: "clips", label: "publicProfile.showClips", effect: "publicProfile.effectClips" },
];

interface ProfileState {
  on: boolean;
  slug: string;
  show: PublicProfileShow;
}

type ProfileChange = Partial<Omit<ProfileState, "show">> & { show?: Partial<PublicProfileShow> };

const withChange = (s: ProfileState, c: ProfileChange): ProfileState => ({ ...s, ...c, show: { ...s.show, ...c.show } });

/** Public profile at /u/<slug> (S16): on/off, its address and what else it shows. */
export function PublicProfileRow({ enabled, slug: initialSlug, nickInAddress, show, linked }: PublicProfileSettings) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const copyLink = useCopyLink();
  const [state, setState] = useKeptState<ProfileState>("profile.state", { on: enabled, slug: initialSlug, show });
  const [, setOn] = useKeptState("profile.on", enabled);
  const [slug, setSlug] = useKeptState("profile.slug", initialSlug);
  const [error, setError] = useKeptState<string | null>("profile.error", null);
  /** What the server has, and what the switches show while a write is on its way. */
  const saved = useRef(state);
  const wanted = useRef(state);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);

  /**
   * Writes go one after another, so a switch clicked while another write is
   * under way is never dropped. Once all are done the switches show what the
   * server has: a failed one flips back.
   */
  function save(change: ProfileChange) {
    setError(null);
    wanted.current = withChange(wanted.current, change);
    setState(wanted.current);
    pending.current++;
    queue.current = queue.current.then(async () => {
      const next = withChange(saved.current, change);
      let problem: MessageKey | null = null;
      try {
        const res = await fetch("/api/user/public-profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: next.on, slug: next.slug, show: next.show }),
        });
        if (!res.ok) problem = res.status === 409 ? "publicProfile.taken" : "publicProfile.failed";
      } catch {
        problem = "publicProfile.failed";
      }
      if (!problem) {
        saved.current = next;
        setOn(next.on);
        if (change.slug) setSlug(next.slug);
        toast({ title: t("publicProfile.saved"), variant: "success" });
        router.refresh();
      } else if (change.slug) setError(t(problem));
      else toast({ title: t(problem), variant: "error" });
      if (--pending.current === 0) {
        wanted.current = saved.current;
        setState(saved.current);
      }
    });
  }

  /** The typed address when it is a new, valid one; null = nothing to save, false = can't be used. */
  function typedSlug(): string | null | false {
    const s = normalizeSlug(slug);
    if (!isValidSlug(s)) {
      setError(t("publicProfile.invalid"));
      return false;
    }
    return s === wanted.current.slug ? null : s;
  }

  function toggleProfile(on: boolean) {
    // Turning it off must always work, whatever is in the address field.
    if (!on) return save({ on });
    const s = typedSlug();
    if (s !== false) save(s ? { on, slug: s } : { on });
  }

  // Typed but not saved: only the button or Enter saves it, because the old link stops working.
  const newAddress = normalizeSlug(slug) !== state.slug;
  // Until the player changes it or agrees to show the nickname.
  const nickShown = nickInAddress && !state.show.faceit && slug === initialSlug;
  const hint = error ?? (nickShown ? t("publicProfile.nickInAddress") : newAddress && state.on ? t("publicProfile.oldLink") : null);

  return (
    <SettingsRow
      id="profil-publiczny"
      icon={<Globe className="h-[18px] w-[18px]" />}
      title={t("publicProfile.title")}
      info={
        <>
          <p>{t("publicProfile.infoAlways")}</p>
          <p className="mt-1.5">{t("publicProfile.infoImage")}</p>
          <p className="mt-1.5 text-[var(--text-secondary)]">{t("publicProfile.infoStale")}</p>
        </>
      }
      openWhen={state.on || error !== null}
      action={<Switch checked={state.on} label={t("publicProfile.title")} onChange={toggleProfile} />}
      // Said before the switch is used, not after.
      note={
        (!linked || !state.on) && (
          <span className="block space-y-1.5">
            {!linked && (
              <span className="flex items-start gap-2 text-[var(--warning)]">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {t("publicProfile.unlinked")}
              </span>
            )}
            {!state.on && (
              <span className="block">
                {[t("publicProfile.willShow"), ...SHOW_SWITCHES.filter((s) => state.show[s.key]).map((s) => lowerFirst(t(s.label)))].join(", ")}
              </span>
            )}
          </span>
        )
      }
      panel={
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const s = typedSlug();
            if (s) save({ slug: s });
          }}
        >
          <div className="space-y-1.5">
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
                  aria-describedby={hint ? "public-slug-hint" : undefined}
                  className="h-11 py-0 pl-10 pr-2 font-mono md:h-9 md:text-[13px]"
                />
              </div>
              {(newAddress || state.on) && (
                <div className="flex grow gap-2 *:grow md:*:h-9">
                  {newAddress ? (
                    <Button type="submit" size="sm">
                      {t("common.save")}
                    </Button>
                  ) : (
                    <>
                      <Button type="button" variant="secondary" size="sm" onClick={() => copyLink(profilePath(state.slug), t("publicProfile.title"))}>
                        <Copy className="h-3.5 w-3.5" aria-hidden />
                        {t("shares.copy")}
                      </Button>
                      <Link href={profilePath(state.slug)} target="_blank" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        {t("common.open")}
                      </Link>
                    </>
                  )}
                </div>
              )}
            </div>
            {hint && (
              <p id="public-slug-hint" role={error ? "alert" : undefined} className={cn("text-xs", error ? "text-[var(--mistake)]" : "text-[var(--warning)]")}>
                {hint}
              </p>
            )}
          </div>
          <fieldset>
            <legend className="text-[13px] text-[var(--text-secondary)]">{t("publicProfile.show")}</legend>
            <div className="grid sm:grid-cols-2 sm:gap-x-6">
              {SHOW_SWITCHES.map(({ key, label, effect }) => {
                const name = t(label);
                return (
                  <div key={key} className="flex items-center gap-1.5 border-b border-[var(--border)] text-sm text-[var(--text-primary)]">
                    {name}
                    <InfoPopover label={t("publicProfile.effect", { name })}>
                      <ShowPreview kind={key} example={t("publicProfile.example")} roles={[t("roles.name.entry"), t("roles.name.anchor")]} won={t("profile.won")} />
                      <p className="mt-2">{t(effect)}</p>
                    </InfoPopover>
                    <span className="ml-auto">
                      <Switch checked={state.show[key]} label={name} onChange={() => save({ show: { [key]: !wanted.current.show[key] } })} />
                    </span>
                  </div>
                );
              })}
            </div>
          </fieldset>
        </form>
      }
    />
  );
}

/** "Mapy" → "mapy" inside a sentence; "FACEIT level" stays. */
const lowerFirst = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
