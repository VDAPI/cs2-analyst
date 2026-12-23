"use client";

import { useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Camera, Pencil } from "lucide-react";
import { Button, Card, Input, UserAvatar, useToast } from "@/components/ui";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { useT } from "@/lib/i18n/client";

const AVATAR_PX = 128;
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

/** Center-cropped square WebP, small enough to keep in the user row. */
async function toAvatar(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = AVATAR_PX;
  const side = Math.min(img.width, img.height);
  canvas
    .getContext("2d")!
    .drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, AVATAR_PX, AVATAR_PX);
  return canvas.toDataURL("image/webp", 0.85);
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Avatar, display name, e-mail and language. */
export function ProfileCard({ name, email, image }: { name: string | null; email: string | null; image: string | null }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { update } = useSession();
  const fileInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(url: string, init: RequestInit): Promise<boolean> {
    setBusy(true);
    try {
      const res = await fetch(url, init);
      if (!res.ok) throw new Error(String(res.status));
      await update();
      router.refresh();
      toast({ title: t("common.saved"), variant: "success" });
      return true;
    } catch {
      toast({ title: t("common.error"), variant: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again
    if (!file) return;
    if (file.size > AVATAR_MAX_BYTES) return toast({ title: t("settings.avatarTooBig"), variant: "warning" });
    try {
      await save("/api/user/avatar", json("POST", { image: await toAvatar(file) }));
    } catch {
      toast({ title: t("settings.imageLoadFailed"), variant: "error" });
    }
  }

  async function onName(e: React.FormEvent) {
    e.preventDefault();
    const next = draft?.trim();
    if (!next) return;
    if (next === name || (await save("/api/user/profile", json("PATCH", { name: next })))) setDraft(null);
  }

  return (
    <Card className="md:p-4">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={busy}
          aria-label={t("settings.changeAvatar")}
          title={t("settings.changeAvatar")}
          className="relative shrink-0 rounded-full focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-60"
        >
          <UserAvatar name={name ?? "?"} image={image} size="lg" />
          <span className="absolute -bottom-1 -right-1 grid h-[22px] w-[22px] place-items-center rounded-full border-2 border-[var(--surface-1)] bg-[var(--accent)] text-[var(--on-accent)]">
            <Camera className="h-[11px] w-[11px]" aria-hidden />
          </span>
        </button>
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={onFile} className="hidden" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center">
            <p className="truncate font-display text-base sm:text-[17px] font-semibold text-[var(--text-primary)]">
              {name ?? t("common.noName")}
            </p>
            <button
              type="button"
              aria-label={t("settings.editProfile")}
              aria-expanded={draft !== null}
              onClick={() => setDraft(draft === null ? (name ?? "") : null)}
              className="-my-3 grid h-11 w-9 shrink-0 place-items-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
          <p className="truncate text-[13px] text-[var(--text-tertiary)]">{email ?? t("common.noEmail")}</p>
        </div>
        <LanguageSwitcher className="shrink-0 max-sm:*:px-2" />
      </div>

      {draft !== null && (
        <form onSubmit={onName} className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border)] pt-4">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={50}
            autoFocus
            aria-label={t("settings.displayName")}
            className="min-w-0 flex-1 basis-40"
          />
          <Button type="submit" disabled={busy || !draft.trim()}>
            {t("common.save")}
          </Button>
          {image && (
            <Button
              type="button"
              variant="danger"
              disabled={busy}
              onClick={() => void save("/api/user/avatar", { method: "DELETE" })}
            >
              {t("settings.removeAvatar")}
            </Button>
          )}
        </form>
      )}
    </Card>
  );
}
