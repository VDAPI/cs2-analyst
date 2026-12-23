"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

interface KeptState {
  values: Readonly<Record<string, unknown>>;
  set: (key: string, value: unknown) => void;
}

const KeptContext = createContext<KeptState | null>(null);

/**
 * Holds what must survive folding: a `Panel` unmounts its body, and a
 * half-typed address or a one-time Discord code must not go with it.
 */
export function KeptStateProvider({ children }: { children: React.ReactNode }) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const set = useCallback((key: string, value: unknown) => setValues((v) => ({ ...v, [key]: value })), []);
  const state = useMemo(() => ({ values, set }), [values, set]);
  return <KeptContext.Provider value={state}>{children}</KeptContext.Provider>;
}

/** `useState` kept above the panels under `key`; `initial` applies until the first change. */
export function useKeptState<T>(key: string, initial: T): [T, (value: T) => void] {
  const state = useContext(KeptContext);
  if (!state) throw new Error("useKeptState needs KeptStateProvider");
  const { values, set } = state;
  return [key in values ? (values[key] as T) : initial, useCallback((value: T) => set(key, value), [key, set])];
}
