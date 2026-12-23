import { Fragment } from "react";

/** A sentence with its numbers in the number font ("94 w 7 dni", "23 gru, 18:42"). */
export function MonoDigits({ children }: { children: string }) {
  return children.split(/([+\d]+(?::\d+)*)/).map((part, i) =>
    i % 2 ? (
      <span key={i} className="font-mono tabular-nums">
        {part}
      </span>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    )
  );
}
