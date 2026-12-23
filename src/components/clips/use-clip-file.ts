"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui";
import { clipFileName, type ClipFormat } from "@/lib/clips/clip";
import { useT } from "@/lib/i18n/client";
import type { PlayableClip, RenderClip } from "./use-clip-scene";

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/** Records the clip to a file, then saves it or hands it to the phone's share sheet. */
export function useClipFile(c: PlayableClip, makeRender: (() => RenderClip) | null) {
  const t = useT();
  const toast = useToast();
  /** Whole percent while recording. */
  const [progress, setProgress] = useState<number | null>(null);
  /** Recorded, waiting for the tap the share sheet asks for. */
  const [ready, setReady] = useState<File | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    setReady(null);
    return () => abort.current?.abort();
  }, [c]);

  const record = useCallback(
    async (format: ClipFormat): Promise<File | null> => {
      if (!makeRender || abort.current) return null;
      const ctrl = new AbortController();
      abort.current = ctrl;
      setProgress(0);
      try {
        const { exportClip } = await import("@/lib/clips/export");
        const { blob, ext } = await exportClip({
          format,
          segments: c.clip.segments,
          render: makeRender(),
          signal: ctrl.signal,
          onProgress: (p) => setProgress(Math.floor(p * 100)),
        });
        return new File([blob], clipFileName({ map: c.mapName, round: c.round, label: c.title }, ext), { type: blob.type });
      } catch (err) {
        if (!isAbort(err)) {
          console.warn("[clip export]", err);
          toast({ title: t(format === "mp4" ? "replay2d.moments.failedVideo" : "replay2d.moments.failed"), variant: "error" });
        }
        return null;
      } finally {
        abort.current = null;
        setProgress(null);
      }
    },
    [c, makeRender, t, toast]
  );

  const save = useCallback(
    async (file: File) => {
      const { downloadBlob } = await import("@/lib/clips/export");
      downloadBlob(file, file.name);
      toast({
        title: t("replay2d.moments.downloaded"),
        description: file.name.endsWith(".webm") ? t("replay2d.moments.webm") : undefined,
        variant: "success",
      });
    },
    [t, toast]
  );

  const download = useCallback(
    async (format: ClipFormat) => {
      const file = await record(format);
      if (file) await save(file);
    },
    [record, save]
  );

  /** MP4 to the share sheet; saved where there is none. */
  const send = useCallback(async () => {
    const file = ready ?? (await record("mp4"));
    if (!file) return;
    if (!navigator.canShare?.({ files: [file] })) return save(file);
    try {
      await navigator.share({ files: [file] });
      setReady(null);
    } catch (err) {
      // Recording took longer than the browser trusts a tap: the next one sends at once.
      if (!isAbort(err) && ready) await save(file);
      else setReady(file);
    }
  }, [ready, record, save]);

  const cancel = useCallback(() => abort.current?.abort(), []);
  return { progress, ready: ready != null, download, send, cancel };
}
