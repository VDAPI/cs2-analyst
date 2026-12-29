"use client";

import { useEffect, useState } from "react";

const ASK_MS = 3000;

/** A press that asks once more in place: the second one within three seconds runs `run`. */
export function useAskTwice(run: () => void): { asking: boolean; press: () => void } {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => setAsking(false), ASK_MS);
    return () => clearTimeout(timer);
  }, [asking]);
  return {
    asking,
    press: () => {
      setAsking(!asking);
      if (asking) run();
    },
  };
}
