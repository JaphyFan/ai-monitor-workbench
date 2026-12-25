import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { TaskMonitorPage } from "@/features/tasks/TaskMonitorPage";
import { Workbench } from "./Workbench";

vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
  useRouter: () => ({}),
}));
vi.mock("@/features/status/queryStatus", () => ({ queryStatus: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

function page(path: string, rows: object[] = []) {
  history.replaceState(null, "", path);
  vi.stubGlobal("fetch", async () =>
    Response.json({
      rows,
      hasData: !!rows.length,
      assets: [],
      intents: [],
      dates: [],
      sources: [],
      moments: [],
      at: "2026-10-12T09:00",
      busy: false,
      revision: 1,
    }),
  );
  render(<Workbench>{path === "/" ? <DashboardPage /> : <TaskMonitorPage />}</Workbench>);
}

function openHelp() {
  const trigger = screen.getByRole("button", { name: "指标说明" });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "指标说明" });
  expect(dialog.textContent).not.toMatch(/[0-9%=]/);
  const help = within(dialog);
  expect(document.activeElement).toBe(help.getByRole("region", { name: "指标定义与计算方式" }));
  return help;
}

test("lists all six rules even with no data and keeps expanded metrics on Escape", async () => {
  page("/");
  await screen.findByText("暂无趋势数据");
  fireEvent.click(screen.getByRole("button", { name: "更多指标" }));
  const help = openHelp();
  for (const name of [
    "提及率",
    "推荐率",
    "提及后推荐率",
    "引用覆盖率",
    "官网引用率",
    "风险标记率",
  ]) {
    expect(help.getByText(name)).toBeTruthy();
  }
  fireEvent.keyDown(help.getByRole("button", { name: "关闭" }), { key: "Escape", keyCode: 27 });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", { name: "收起指标" })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "指标说明" }));
});

test("shows only definitions in the guide while keeping the scoped results on the dashboard", async () => {
  const item = {
    asset: "A",
    day: "2026-10-10",
    platform: "Gemini",
    effective: true,
    domains: [],
    risks: [],
    mentioned: true,
    recommended: true,
  };
  page("/", [item, { ...item, day: "2026-10-11", mentioned: false, recommended: false }]);
  await screen.findByText("基于 2 条有效回答");
  expect(screen.getByRole("button", { name: /^提及率.*50%/ })).toBeTruthy();
  const help = openHelp();
  expect(help.getByText("提及目标的有效回答 ÷ 全部有效回答")).toBeTruthy();
  expect(help.getByText("同时提及并推荐的回答 ÷ 提及目标的有效回答")).toBeTruthy();
  expect(help.getByText("有效完成任务数 ÷ 应有任务数")).toBeTruthy();
  expect(help.queryByText("缺少官方域名")).toBeNull();
});

test("shows only task rules on the monitor and preserves the list filter", async () => {
  page("/tasks");
  await screen.findByText("当前范围暂无任务");
  fireEvent.click(screen.getByRole("button", { name: "历史异常 —" }));
  const help = openHelp();
  expect(help.queryByText("回答表现")).toBeNull();
  for (const name of [
    "已调度",
    "已执行",
    "已采集",
    "已分析",
    "有效完成",
    "巡检待恢复",
    "报表差异",
  ]) {
    expect(help.getByText(name)).toBeTruthy();
  }
  fireEvent.click(help.getByRole("button", { name: "关闭" }));
  expect(screen.getByRole("button", { name: "历史异常 —", pressed: true })).toBeTruthy();
});
