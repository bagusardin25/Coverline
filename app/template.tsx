import { ViewTransition, type ReactNode } from "react";

/** Pages hand over with a slow lift, the way a new look walks on. */
export default function Template({ children }: { children: ReactNode }) {
  return <ViewTransition enter="page" exit="page" default="none"><div>{children}</div></ViewTransition>;
}
