import type { Scope } from "./model";

export type TaskTarget = "all" | "recovery" | "near" | "overdue" | "differences";
type Params = Pick<URLSearchParams, "get">;

export function readScope(search: Params): Scope {
  return {
    asset: search.get("asset") ?? "",
    platform: search.get("platform") ?? "",
    from: search.get("from") ?? "",
    to: search.get("to") ?? "",
  };
}

export function taskTarget(search: Params): TaskTarget {
  if (search.get("panel") === "diff" && search.get("scanId")) return "differences";
  if (search.get("tab") !== "recovery") return "all";
  const delivery = search.get("delivery");
  return delivery === "near" || delivery === "overdue" ? delivery : "recovery";
}

export function href(path: string, scope: Scope, scanId = "", target: TaskTarget = "all") {
  const params = new URLSearchParams();
  const { asset, platform, from, to } = scope;
  for (const [key, value] of Object.entries({ asset, platform, from, to, scanId })) {
    if (value) params.set(key, value);
  }
  if (path === "/tasks") {
    if (target === "differences" && scanId) params.set("panel", "diff");
    if (target === "recovery" || target === "near" || target === "overdue") {
      params.set("tab", "recovery");
      if (target !== "recovery") params.set("delivery", target);
    }
  }
  return params.size ? `${path}?${params}` : path;
}
