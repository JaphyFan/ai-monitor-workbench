import type { ReactNode } from "react";
import { ActionLink } from "@/shared/ui/Controls";
import { Mark } from "./Brand";
export function SystemPage({
  children,
  showHome = true,
}: {
  children: ReactNode;
  showHome?: boolean;
}) {
  return (
    <main className="board">
      <div className="before">
        <header className="systemBar">
          <Mark />
          {showHome && (
            <ActionLink href="/" variant="bare">
              返回工作台
            </ActionLink>
          )}
        </header>
        <section className="systemPanel">{children}</section>
      </div>
    </main>
  );
}
