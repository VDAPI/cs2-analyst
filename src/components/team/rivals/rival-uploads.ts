"use client";

/**
 * Demo files on their way to a rival. They live outside React, so the coach
 * can open the prep sheet after the first demo while the others are still
 * being sent; whichever screen shows that rival picks them up here.
 */
import { useSyncExternalStore } from "react";
import { unpackedName } from "@/lib/uploads/packing";

export type SendError = "failed" | "notDemo" | "limit";

export interface SendItem {
  key: number;
  rivalId: string;
  teamId: string;
  file: File;
  status: "waiting" | "sending" | "sent" | "error";
  /** 0–100 while sending. */
  pct: number;
  error?: SendError;
  /** Set once stored: the queue from the server shows it from then on. */
  uploadId?: string;
}

const NONE: SendItem[] = [];
let items: SendItem[] = NONE;
let running = false;
let nextKey = 1;
const listeners = new Set<() => void>();

function set(next: SendItem[]) {
  items = next;
  for (const l of listeners) l();
}
const patch = (key: number, p: Partial<SendItem>) => set(items.map((it) => (it.key === key ? { ...it, ...p } : it)));

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useRivalUploads(): SendItem[] {
  return useSyncExternalStore(subscribe, () => items, () => NONE);
}

/** The drop zone's file dialog, opened for one rival from anywhere on the screen ("add demos" in the list). */
let picker: ((rivalId: string) => void) | null = null;
export const setPicker = (open: typeof picker) => void (picker = open);
export const pickDemosFor = (rivalId: string) => picker?.(rivalId);

const warnBeforeLeaving = (e: BeforeUnloadEvent) => e.preventDefault();

/** POST /api/uploads with progress (fetch can't report it). */
function send(item: SendItem): Promise<{ status: number; uploadId?: string; code?: string; linked?: boolean }> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", item.file);
    form.append("fileDate", String(item.file.lastModified));
    form.append("kind", "TEAM");
    form.append("rivalId", item.rivalId);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) patch(item.key, { pct: Math.floor((e.loaded / e.total) * 100) });
    };
    xhr.onload = () => {
      let data: { uploadId?: string; code?: string; linked?: boolean } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        // an error page, not JSON
      }
      resolve({ status: xhr.status, ...data });
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(form);
  });
}

/** Links a demo the user already has; also after its rival was merged into another one mid-upload. */
async function link(item: SendItem): Promise<boolean> {
  const res = await fetch(`/api/teams/${item.teamId}/rivals/${item.rivalId}/demos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ files: [{ name: unpackedName(item.file.name), size: item.file.size }] }),
  });
  return res.ok && ((await res.json()) as { linked: number[] }).linked.length > 0;
}

async function sendOne(item: SendItem): Promise<Partial<SendItem>> {
  const res = await send(item);
  const now = items.find((it) => it.key === item.key) ?? item;
  if (res.status === 409 && res.code === "duplicate") return res.linked || (await link(now)) ? { status: "sent" } : { status: "error", error: "failed" };
  if (res.status === 201) {
    if (now.rivalId !== item.rivalId) await link(now);
    return { status: "sent", uploadId: res.uploadId };
  }
  return { status: "error", error: res.status === 403 ? "limit" : res.status === 400 ? "notDemo" : "failed" };
}

/** One file after another: demos are big and parallel uploads only share the same bandwidth. */
async function run() {
  if (running) return;
  running = true;
  window.addEventListener("beforeunload", warnBeforeLeaving);
  for (let item = items.find((it) => it.status === "waiting"); item; item = items.find((it) => it.status === "waiting")) {
    patch(item.key, { status: "sending", pct: 0, error: undefined });
    const result = await sendOne(item).catch((): Partial<SendItem> => ({ status: "error", error: "failed" }));
    patch(item.key, result);
    // The month is used up: the files behind this one would only be refused too.
    if (result.error === "limit") set(items.map((it) => (it.status === "waiting" ? { ...it, status: "error", error: "limit" } : it)));
  }
  window.removeEventListener("beforeunload", warnBeforeLeaving);
  running = false;
}

export function sendDemos(teamId: string, rivalId: string, files: File[]) {
  set([...items, ...files.map((file): SendItem => ({ key: nextKey++, teamId, rivalId, file, status: "waiting", pct: 0 }))]);
  void run();
}

export function resend(key: number) {
  patch(key, { status: "waiting", pct: 0, error: undefined });
  void run();
}

export const forget = (keys: number[]) => set(items.filter((it) => !keys.includes(it.key)));

/** The rival turned out to be one the team already has: files still waiting go there. */
export const moveUploads = (from: string, to: string) => set(items.map((it) => (it.rivalId === from ? { ...it, rivalId: to } : it)));

/** The rival was deleted: nothing more is sent for it (a file already on its way finishes). */
export const dropUploads = (rivalId: string) => set(items.filter((it) => it.rivalId !== rivalId || it.status === "sending"));
