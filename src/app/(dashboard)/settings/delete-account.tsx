"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { Trash2 } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { DialogActions, SettingsDialog } from "./settings-dialog";

/** Account deletion (S29): asks for the confirmation word and, when there is one, the password. */
export function DeleteAccount({ hasPassword }: { hasPassword: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const ready = confirm.trim().toUpperCase() === t("settings.deleteConfirmWord") && (!hasPassword || password.length > 0);

  function close() {
    if (deleting) return;
    setOpen(false);
    setConfirm("");
    setPassword("");
    setError("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || deleting) return;
    setDeleting(true);
    setError("");
    try {
      const res = await fetch("/api/user/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm, password: hasPassword ? password : undefined }),
      });
      if (res.ok) return void (await signOut({ callbackUrl: "/" }));
      setError(
        t(res.status === 403 ? "settings.deleteWrongPassword" : res.status === 429 ? "settings.tooMany" : "settings.deleteFailed")
      );
    } catch {
      setError(t("settings.deleteFailed"));
    }
    setDeleting(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ml-auto inline-flex min-h-11 items-center gap-1.5 font-semibold text-[var(--mistake)] transition-opacity hover:opacity-80"
      >
        <Trash2 className="h-4 w-4" aria-hidden />
        {t("settings.deleteTitle")}
      </button>
      <SettingsDialog open={open} onClose={close} title={t("settings.deleteDialogTitle")} body={t("settings.deleteDialogBody")}>
        <form onSubmit={submit}>
          <label htmlFor="delete-confirm" className="mt-4 block text-sm font-medium text-[var(--text-secondary)]">
            {t("settings.deleteConfirmLabel")}
          </label>
          <Input
            id="delete-confirm"
            className="mt-1.5"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="off"
          />
          {hasPassword && (
            <>
              <label htmlFor="delete-password" className="mt-3 block text-sm font-medium text-[var(--text-secondary)]">
                {t("settings.deletePasswordLabel")}
              </label>
              <Input
                id="delete-password"
                type="password"
                className="mt-1.5"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </>
          )}
          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-[var(--mistake-muted)] px-3 py-2 text-sm text-[var(--mistake)]">
              {error}
            </p>
          )}
          <DialogActions>
            <Button type="button" variant="secondary" size="sm" onClick={close} disabled={deleting}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="danger" size="sm" disabled={!ready || deleting}>
              {t(deleting ? "settings.deleting" : "settings.deleteConfirm")}
            </Button>
          </DialogActions>
        </form>
      </SettingsDialog>
    </>
  );
}
