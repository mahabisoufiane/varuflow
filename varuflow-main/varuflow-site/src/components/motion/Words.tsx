import { Fragment, type CSSProperties } from "react";

/** A title whose words are put down one after the other, like cartons. The text itself is ordinary text. */
export function Words({ children }: { children: string }) {
  return children.split(" ").map((word, i) => (
    <Fragment key={i}>{i > 0 && " "}<span className="w" style={{ "--i": i } as CSSProperties}>{word}</span></Fragment>
  ));
}
