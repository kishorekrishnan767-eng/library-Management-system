import type { ReactNode } from "react";

/** Re-mounts on every navigation, so each page slides in. */
export default function AdminTemplate({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
