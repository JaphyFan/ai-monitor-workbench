import "@/features/workbench/workbench.css";
import type { ReactNode } from "react";
import { Workbench } from "@/features/workbench/Workbench";

export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: ReactNode }) {
  return <Workbench>{children}</Workbench>;
}
