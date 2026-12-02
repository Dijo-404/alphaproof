import type { ReactNode } from "react";
import { Frame } from "@/components/sidebar";

export default function Shell({ children }: { children: ReactNode }) {
  return <Frame>{children}</Frame>;
}
