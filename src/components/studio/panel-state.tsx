"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { isPanelId, PANELS_COOKIE, serializePanels, togglePanel } from "@/lib/studio/panels";

interface PanelState {
  shut: readonly string[];
  toggle: (id: string, columns?: readonly (readonly string[])[]) => void;
}

const PanelStateContext = createContext<PanelState | null>(null);

const ONE_YEAR = 60 * 60 * 24 * 365;

function remember(shut: readonly string[]) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${PANELS_COOKIE}=${serializePanels(shut)}; path=/; max-age=${ONE_YEAR}; samesite=lax${secure}`;
}

/** Set once in the root layout from the cookie; every `Panel` below reads it. */
export function PanelStateProvider({ initialShut, children }: { initialShut: readonly string[]; children: React.ReactNode }) {
  const [shut, setShut] = useState<readonly string[]>(initialShut);
  const toggle = useCallback<PanelState["toggle"]>(
    (id, columns) => {
      const next = togglePanel(shut, id, columns);
      setShut(next);
      remember(next);
    },
    [shut]
  );
  const value = useMemo(() => ({ shut, toggle }), [shut, toggle]);
  return <PanelStateContext.Provider value={value}>{children}</PanelStateContext.Provider>;
}

export function usePanelState(): PanelState {
  const value = useContext(PanelStateContext);
  if (!value) throw new Error("usePanelState needs PanelStateProvider (root layout)");
  return value;
}

/** Ids of the panels in each column of the surrounding `StudioColumns`. */
export const ColumnsContext = createContext<{ columns: readonly (readonly string[])[] }>({ columns: [] });

/** Open state of one panel plus the actions a screen may need ("click a round → open the preview"). */
export function usePanel(id: string) {
  const { shut, toggle } = usePanelState();
  const { columns } = useContext(ColumnsContext);
  if (process.env.NODE_ENV !== "production" && !isPanelId(id)) {
    throw new Error(`Panel id "${id}" can't be remembered: use lower case "<screen>.<section>", at most 48 characters`);
  }
  const open = !shut.includes(id);
  return {
    open,
    toggle: () => toggle(id, columns),
    show: () => {
      if (!open) toggle(id);
    },
  };
}
