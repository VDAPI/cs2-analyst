"use client";

import { createContext, useContext, useMemo, useState } from "react";

interface MatchFocus {
  /** Index of the match pointed at, in the board or among the places. */
  match: number | null;
  setMatch: (match: number | null) => void;
}

const Context = createContext<MatchFocus>({ match: null, setMatch: () => {} });

/** Pointing at a match anywhere on the overview marks it everywhere. */
export function MatchFocusProvider({ children }: { children: React.ReactNode }) {
  const [match, setMatch] = useState<number | null>(null);
  return <Context.Provider value={useMemo(() => ({ match, setMatch }), [match])}>{children}</Context.Provider>;
}

export const useMatchFocus = () => useContext(Context);
