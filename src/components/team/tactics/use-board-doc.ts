"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fitBoard, type BoardData, type BoardSide, type BoardStep } from "@/lib/team/board";
import { BoardSaver, type SaveState, type SendResult } from "./board-saver";

/** Everything about a tactic that can be edited, undone and saved. */
export interface BoardDoc {
  name: string;
  map: string;
  side: BoardSide | null;
  rivalId: string | null;
  data: BoardData;
}

const HISTORY = 80;
/** Edits with one key this close together are one step of the history (typing, nudging). */
const MERGE_MS = 1500;

interface History {
  doc: BoardDoc;
  past: BoardDoc[];
  future: BoardDoc[];
}

async function send(url: string, doc: BoardDoc, baseUpdatedAt: string): Promise<SendResult<BoardDoc>> {
  const body = JSON.stringify({ ...doc, baseUpdatedAt });
  // keepalive lets the last save outlive the page; browsers cap it at 64 KB.
  const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body, keepalive: body.length < 50_000 });
  if (res.ok) return { kind: "ok", updatedAt: ((await res.json()) as { updatedAt: string }).updatedAt };
  if (res.status === 409) {
    const { board, updatedAt } = (await res.json()) as { board: Omit<BoardDoc, "rivalId" | "data"> & { data: BoardData | null }; updatedAt: string };
    return { kind: "conflict", updatedAt, theirs: board.data ? { ...board, data: board.data, rivalId: doc.rivalId } : null };
  }
  return { kind: res.status === 404 || res.status === 403 ? "gone" : "error" };
}

/** The board being edited: its history and its autosave. */
export function useBoardDoc({ url, initial, updatedAt, canEdit, onTooBig }: { url: string; initial: BoardDoc; updatedAt: string; canEdit: boolean; onTooBig: () => void }) {
  const [history, setHistory] = useState<History>({ doc: initial, past: [], future: [] });
  const [save, setSave] = useState<SaveState>("saved");
  const [saver] = useState(() => new BoardSaver<BoardDoc>({ base: updatedAt, send: (doc, base) => send(url, doc, base), onState: setSave }));
  const live = useRef(history);
  const merge = useRef({ key: "", at: 0 });

  const put = useCallback(
    (next: History) => {
      live.current = next;
      setHistory(next);
      if (canEdit) saver.change(next.doc);
    },
    [canEdit, saver]
  );

  /** `before`: the state to undo to, when a drag has already shown the change. */
  const change = useCallback(
    (patch: Partial<BoardDoc>, opts: { key?: string; before?: BoardDoc } = {}) => {
      const { doc, past } = live.current;
      const next = { ...doc, ...patch };
      const data = fitBoard(next.data);
      if (!data) {
        if (opts.before) setHistory((live.current = { ...live.current, doc: opts.before }));
        onTooBig();
        return false;
      }
      const now = Date.now();
      const merged = !!opts.key && opts.key === merge.current.key && now - merge.current.at < MERGE_MS && past.length > 0;
      merge.current = { key: opts.key ?? "", at: now };
      put({ doc: { ...next, data }, past: merged ? past : [...past.slice(-HISTORY + 1), opts.before ?? doc], future: [] });
      return true;
    },
    [onTooBig, put]
  );

  /** Shown while a drag is on; `change` with `before` keeps it. */
  const preview = useCallback((steps: BoardStep[]) => {
    const { doc } = live.current;
    setHistory((live.current = { ...live.current, doc: { ...doc, data: { ...doc.data, steps } } }));
  }, []);

  const undo = useCallback(() => {
    const { doc, past, future } = live.current;
    const prev = past[past.length - 1];
    merge.current.key = "";
    if (prev) put({ doc: prev, past: past.slice(0, -1), future: [doc, ...future] });
  }, [put]);

  const redo = useCallback(() => {
    const { doc, past, future } = live.current;
    merge.current.key = "";
    if (future[0]) put({ doc: future[0], past: [...past, doc], future: future.slice(1) });
  }, [put]);

  /** Conflict: drop our changes and go on from the version that is stored. */
  const takeTheirs = useCallback(() => {
    const theirs = saver.theirs;
    if (!theirs?.doc) return window.location.reload();
    live.current = { doc: theirs.doc, past: [], future: [] };
    setHistory(live.current);
    saver.accept(theirs.updatedAt);
  }, [saver]);

  // Leaving the screen inside the app sends what is left; closing the tab asks while something is.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (saver.state === "saved") return;
      saver.flush();
      e.preventDefault();
    };
    const onHide = () => document.visibilityState === "hidden" && saver.flush();
    window.addEventListener("beforeunload", onLeave);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      document.removeEventListener("visibilitychange", onHide);
      saver.flush();
    };
  }, [saver]);

  return {
    doc: history.doc,
    current: useCallback(() => live.current.doc, []),
    change,
    preview,
    undo: history.past.length > 0 ? undo : null,
    redo: history.future.length > 0 ? redo : null,
    save,
    flush: useCallback(() => saver.flush(), [saver]),
    takeTheirs,
    /** Stop saving: the board is about to be deleted. */
    forget: useCallback(() => saver.accept(updatedAt), [saver, updatedAt]),
  };
}
