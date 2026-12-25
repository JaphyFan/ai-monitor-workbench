"use client";

import { createContext, useContext } from "react";
import type { Scope, Snapshot, Submit } from "./model";
import type { TaskTarget } from "./navigation";

type WorkbenchState = {
  snapshot: Snapshot;
  readState?: "loading" | "unavailable" | "ready";
  scope: Scope;
  setPlatform: (platform: string) => void;
  tasksHref: (target?: TaskTarget) => string;
  taskTarget: TaskTarget;
  submit: Submit;
  refresh: () => void;
  blocked: boolean;
  simulateFailure?: boolean;
  commandFailure?: string;
  inspectionFailed?: boolean;
};

export const WorkbenchProvider = createContext<WorkbenchState | null>(null);

export function useWorkbench() {
  const state = useContext(WorkbenchProvider);
  if (!state) throw new Error("工作台页面缺少共享数据");
  return state;
}
