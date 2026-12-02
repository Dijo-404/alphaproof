import type { ReactNode } from "react";
import { Sidebar } from "@/components/sidebar";

export default function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <Sidebar />
      <main className="pane">{children}</main>
    </div>
  );
}
