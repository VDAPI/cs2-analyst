"use client";

/** What one does with a recorded clip: download, send, copy a link. Shared by the clip player and the replay's clip panel. */
import { useState, type ReactNode } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, Download, Send, X } from "lucide-react";
import { createShareLink, shareOrCopy } from "@/components/share/share-button";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import type { ClipFile } from "./use-clip-file";
import type { PlayableClip } from "./use-clip-scene";

export const TOOL =
  "flex items-center justify-center gap-2 text-sm font-semibold text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] disabled:pointer-events-none disabled:opacity-40";
const LIME = "bg-[var(--accent-2)] text-[var(--on-accent)] hover:bg-[var(--accent-2-hover)]";
const RECORDING = "relative overflow-hidden bg-[var(--surface-3)]";
const MENU_ITEM =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm text-[var(--text-primary)] outline-none data-[highlighted]:bg-[var(--surface-4)]";

/** `save`: the files are called "save", where another button sends them. */
export function FormatMenu({ children, formats, save = false, onPick }: { children: ReactNode; formats: Array<"mp4" | "gif">; save?: boolean; onPick: (f: "mp4" | "gif") => void }) {
  const t = useT();
  return (
    <Menu.Root modal={false}>
      {/* No generated id: the server and the browser can count it differently. The menu gets its name directly instead. */}
      <Menu.Trigger asChild id={undefined}>
        {children}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          aria-labelledby={undefined}
          aria-label={t("replay2d.moments.more")}
          className="z-50 min-w-40 rounded-xl border border-[var(--border-hover)] bg-[var(--surface-2)] p-1 shadow-[var(--shadow-md)]"
        >
          {formats.map((f) => (
            <Menu.Item key={f} onSelect={() => onPick(f)} className={MENU_ITEM}>
              <Download className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
              {t(save ? `replay2d.moments.save.${f}` : `replay2d.moments.${f}`)}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Inside of a button while recording: fills up with the progress, a press stops it. */
function Recording({ file, short }: { file: ClipFile; short?: boolean }) {
  const t = useT();
  return (
    <>
      <span aria-hidden className="absolute inset-0 origin-left bg-[var(--accent-2-glow)] transition-transform" style={{ transform: `scaleX(${(file.progress ?? 0) / 100})` }} />
      <X className="relative h-4 w-4 shrink-0" aria-hidden />
      {!short && <span className="relative">{t("replay2d.moments.recording")}</span>}
      <span className="relative font-mono tabular-nums">{file.progress}%</span>
    </>
  );
}

/** Computer: save an MP4, the GIF under the arrow. `beside`: it shares a narrow row with the timeline, so it gives up its icon. */
export function DownloadButton({ file, ready, beside = false, className }: { file: ClipFile; ready: boolean; beside?: boolean; className?: string }) {
  const t = useT();
  if (file.progress != null) {
    return (
      <div className={cn("flex", className)}>
        <button type="button" onClick={file.cancel} aria-label={t("replay2d.moments.cancel")} className={cn(TOOL, RECORDING, "h-10 flex-1 rounded-lg px-4")}>
          <Recording file={file} />
        </button>
      </div>
    );
  }
  return (
    <div className={cn("flex", className)}>
      <button type="button" disabled={!ready} onClick={() => void file.download("mp4")} className={cn(TOOL, LIME, "h-10 flex-1 whitespace-nowrap rounded-l-lg px-4 text-[var(--on-accent)]", beside && "@max-[600px]:px-3")}>
        <Download className={cn("h-[18px] w-[18px] shrink-0", beside && "@max-[600px]:hidden")} aria-hidden />
        {t("replay2d.moments.mp4")}
      </button>
      <FormatMenu formats={["gif"]} onPick={(f) => void file.download(f)}>
        <button
          type="button"
          disabled={!ready}
          aria-label={t("replay2d.moments.more")}
          className={cn(TOOL, LIME, "h-10 w-10 rounded-r-lg border-l border-[var(--on-accent)] text-[var(--on-accent)]", beside && "@max-[600px]:w-8")}
        >
          <ChevronDown className="h-[18px] w-[18px]" aria-hidden />
        </button>
      </FormatMenu>
    </div>
  );
}

/** Phone: hand the MP4 to the share sheet. `short`: next to other things in one row. */
export function SendButton({ file, ready, short, className }: { file: ClipFile; ready: boolean; short?: boolean; className?: string }) {
  const t = useT();
  const recording = file.progress != null;
  return (
    <button
      type="button"
      disabled={!ready}
      onClick={recording ? file.cancel : () => void file.send()}
      aria-label={recording ? t("replay2d.moments.cancel") : undefined}
      className={cn(TOOL, "h-11 rounded-lg", recording ? RECORDING : cn(LIME, "text-[var(--on-accent)]"), className)}
    >
      {recording ? (
        <Recording file={file} short={short} />
      ) : (
        <>
          {!short && <Send className="h-[18px] w-[18px]" aria-hidden />}
          <span className="truncate">{t(file.ready ? "replay2d.moments.sendReady" : "replay2d.moments.send")}</span>
        </>
      )}
    </button>
  );
}

/** Makes (or finds) the clip's public link and hands it over. */
export function useClipLink(c: PlayableClip) {
  const t = useT();
  const toast = useToast();
  const [linking, setLinking] = useState(false);

  async function copyLink() {
    setLinking(true);
    try {
      const url = await createShareLink({ kind: "clip", matchId: c.matchId, steamId: c.steamId, round: c.round, clip: c.clip });
      const result = await shareOrCopy(url, c.title);
      if (result === "sheet") return;
      toast(
        result
          ? { title: t("replay2d.moments.linkCopied"), description: t("replay2d.moments.linkBody"), variant: "success" }
          : { title: url, variant: "info", duration: 15000 }
      );
    } catch {
      toast({ title: t("replay2d.moments.linkFailed"), variant: "error" });
    } finally {
      setLinking(false);
    }
  }
  return { linking, copyLink };
}
