"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * What Ctrl+P prints instead of the screen: one A4 page, black on white. Kept
 * next to the app in <body>, so nothing of the app frame (fixed height, its
 * own scrolling) cuts the page. The play maps follow the tokens set here.
 */
const CSS = `
.rival-sheet { display: none }
@media print {
  @page { size: A4; margin: 10mm }
  html, body { background: white !important; overflow: visible !important; height: auto !important }
  body > *:not(.rival-sheet) { display: none !important }
  .rival-sheet {
    display: block; color: black; font-size: 11px; line-height: 1.35;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
    --canvas: white; --text-primary: black; --text-secondary: black; --on-accent: black;
    --t-gold: color-mix(in srgb, var(--warning) 80%, black); --flash: color-mix(in srgb, var(--warning) 65%, black);
  }
  .rival-sheet image { filter: grayscale(1) brightness(0.7) invert(1) !important; opacity: 0.55 }
}`;

export function PrintSheet({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready
    ? createPortal(
        <div className="rival-sheet">
          <style>{CSS}</style>
          {children}
        </div>,
        document.body
      )
    : null;
}
