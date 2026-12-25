import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { type Detail, emptyScope, type Row, type Snapshot } from "@/features/workbench/model";
import type { TaskTarget } from "@/features/workbench/navigation";
import { useTaskDetail } from "@/features/workbench/useTaskDetail";
import { WorkbenchProvider } from "@/features/workbench/WorkbenchProvider";
import { TaskMonitorPage } from "./TaskMonitorPage";

const valid: Row = {
  key: "P01|Gemini|2026-10-10",
  asset: "P01",
  brand: "B01",
  platform: "Gemini",
  day: "2026-10-10",
  due: "2026-10-12T12:00",
  delivery: "按时交付",
  first: "2026-10-11T09:00",
  problem: "",
  action: "parse",
  state: "completed",
  capture: "C2",
  attempts: 2,
  version: 2,
  executed: true,
  collected: true,
  analyzed: true,
  effective: true,
  mentioned: false,
  recommended: false,
  past: true,
  busy: false,
  readOnly: false,
  domains: [],
  risks: [],
  warnings: ["引用不匹配", "引用不匹配"],
};
const near: Row = {
  ...valid,
  key: "P02|Gemini|2026-10-10",
  asset: "P02",
  version: 0,
  effective: false,
  past: false,
  delivery: "临近截止",
  first: "",
  problem: "引用不匹配",
  warnings: ["引用不匹配"],
};
const busy: Row = {
  ...near,
  key: "P03|Gemini|2026-10-10",
  asset: "P03",
  delivery: "已逾期",
  problem: "恢复中",
  state: "queued",
  busy: true,
  action: "",
  warnings: [],
};
const snapshot: Snapshot = {
  hasData: true,
  busy: true,
  revision: 4,
  planned: 3,
  attempts: 6,
  captures: 4,
  analyses: 4,
  reports: 1,
  fixtures: 0,
  at: "2026-10-12T09:00",
  moments: [],
  dates: [],
  sources: [],
  assets: [valid, near, busy].map(({ asset, brand }) => ({
    asset_id: asset,
    asset_name: `示例${asset}`,
    brand_id: brand,
    brand_name: "品牌",
    official_domain: "https://example.test",
    active: true,
    tenant_id: "T01",
  })),
  intents: [
    {
      asset_id: "P02",
      intent_id: "I02",
      intent_type: "品牌",
      scenario: "推荐",
      question: "提问二",
    },
  ],
  rows: [valid, near, busy],
  scan: {
    scope: "all",
    time: "2026-10-12T09:00",
    total: 3,
    missing: 2,
    issues: [
      {
        key: valid.key,
        problem: "",
        warnings: valid.warnings,
        attemptIds: ["A1"],
        resultIds: ["R1"],
      },
      {
        key: near.key,
        problem: near.problem,
        warnings: near.warnings,
        attemptIds: ["A2"],
        resultIds: ["R2"],
      },
      { key: busy.key, problem: busy.problem, warnings: [], attemptIds: [], resultIds: [] },
    ],
    duplicates: 0,
    evidence: 0,
    citations: 3,
    checked: 1,
    differences: [
      {
        brand: "B01",
        platform: "Gemini",
        day: "2026-10-10",
        at: "2026-10-12T09:00",
        expected: 3,
        actualExpected: 3,
        reported: 1,
        actual: 0,
        reportedRate: 0.5,
        actualRate: null,
      },
    ],
  },
};
function setup(
  taskTarget: TaskTarget = "all",
  value = snapshot,
  inspectionFailed = false,
  stopTracking?: () => void,
) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const submit = vi.fn().mockResolvedValue(true);
  const refresh = vi.fn();
  const { rerender } = render(page(value));
  function page(s: Snapshot) {
    return (
      <WorkbenchProvider
        value={{
          snapshot: s,
          scope: emptyScope,
          setPlatform: vi.fn(),
          tasksHref: vi.fn(),
          taskTarget,
          inspectionFailed,
          stopTracking,
          submit,
          refresh,
          blocked: !!stopTracking,
        }}
      >
        <TaskMonitorPage />
      </WorkbenchProvider>
    );
  }
  return { submit, refresh, update: (s: Snapshot) => rerender(page(s)) };
}
const list = () => within(screen.getByRole("region", { name: "任务列表" }));
function openHistory() {
  const trigger = screen.getByRole("button", { name: "历史记录" });
  trigger.focus();
  fireEvent.click(trigger);
  return within(screen.getByRole("dialog", { name: "巡检执行历史" }));
}
async function openRun(scan = snapshot.scan) {
  const original = fetch;
  vi.stubGlobal("fetch", async (url: string) => {
    const history = new URL(url, "http://localhost").searchParams.get("history");
    if (history === null) return original(url);
    return Response.json([
      {
        id: "run",
        time: scan?.time,
        createdAt: "2026-10-15T01:00:00Z",
        manual: true,
        total: scan?.total,
        missing: scan?.missing,
        differenceCount: scan?.differences.length,
        scan: history ? scan : null,
      },
    ]);
  });
  const history = openHistory();
  fireEvent.click(await history.findByRole("button", { name: "查看明细" }));
  await history.findByText(/巡检时待恢复/);
  return history;
}

test("reads history without a current scan and retries a failed list", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json([])),
  );
  setup("all", { ...snapshot, scan: null });
  const history = openHistory();
  fireEvent.click(await history.findByRole("button", { name: "重试" }));
  expect(await history.findByText("暂无已完成的巡检记录")).toBeTruthy();
});

const pick = () => screen.getByRole("combobox", { name: "问题或交付状态" });
const search = () => screen.getByLabelText<HTMLInputElement>("搜索任务");
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("keeps progress and reason filters free of individual help buttons", () => {
  setup();
  expect(screen.queryByRole("button", { name: /说明$/ })).toBeNull();
  expect(
    screen.getByRole("progressbar", { name: "有效完成占比" }).getAttribute("aria-valuetext"),
  ).toBe("33.33%");
  const recovering = screen.getByRole("button", { name: "恢复中 1" });
  expect(recovering.getAttribute("data-quiet")).toBe("false");
  fireEvent.click(recovering);
  expect(list().getByText("P03")).toBeTruthy();
});

test.each([
  ["near", "临近截止", "P02"],
  ["overdue", "已逾期", "P02"],
] as const)(
  "opens %s within recovery without shrinking the denominator",
  async (target, delivery, asset) => {
    setup(target, { ...snapshot, rows: [valid, { ...near, delivery }] });
    expect(list().getByRole("button", { name: "待恢复 1", pressed: true })).toBeTruthy();
    expect(list().getByText(asset)).toBeTruthy();
    expect(list().getByText("共 1 项，每页 10 项")).toBeTruthy();
    expect(pick().textContent).toBe(`${delivery} · 1`);
    fireEvent.click(pick());
    fireEvent.click(await screen.findByRole("option", { name: /问题 \/ 交付状态$/ }));
    expect(await list().findByText("共 1 项，每页 10 项")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
  },
);

test("keeps current causes separate from historical warnings and clears only the empty search", async () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "引用不匹配 1" }));
  expect(list().queryByText("P01")).toBeNull();
  expect(list().getByText("P02")).toBeTruthy();
  fireEvent.click(pick());
  fireEvent.click(await screen.findByRole("option", { name: /引用不匹配 · 2/ }));
  expect(list().getByText("共 2 项，每页 10 项")).toBeTruthy();
  expect(pick().textContent).toBe("引用不匹配 · 2");
  for (const text of ["P02|Gemini|2026-10-10", "i02", "提问二"]) {
    fireEvent.change(search(), { target: { value: text } });
    expect(list().getByText("P02")).toBeTruthy();
    expect(list().queryByText("P01")).toBeNull();
  }
  fireEvent.change(search(), { target: { value: "没有的提问" } });
  fireEvent.click(list().getByRole("button", { name: "清空搜索" }));
  expect(list().getByText("共 2 项，每页 10 项")).toBeTruthy();
  fireEvent.click(list().getByRole("button", { name: "历史异常 1" }));
  expect(list().getByText("P01")).toBeTruthy();
  expect(list().queryByText("P02")).toBeNull();
});

test("moves a duplicate execution from pending to history only after a valid result", () => {
  const stalled = { ...near, past: true, problem: "执行卡住", warnings: ["重复执行"] };
  const { update } = setup("all", {
    ...snapshot,
    rows: [valid, stalled, { ...busy, past: true }],
  });
  fireEvent.click(list().getByRole("button", { name: "待恢复 1" }));
  expect(list().getByText("P02")).toBeTruthy();
  fireEvent.click(list().getByRole("button", { name: "历史异常 1" }));
  expect(list().getByText("P01")).toBeTruthy();
  expect(list().queryByText("P02")).toBeNull();
  expect(list().queryByText("P03")).toBeNull();

  const recovered = { ...valid, key: near.key, asset: near.asset, delivery: "逾期恢复" };
  update({ ...snapshot, rows: [valid, recovered], busy: false });
  expect(list().getByRole("button", { name: "待恢复 0" })).toBeTruthy();
  expect(list().getByRole("button", { name: "历史异常 2", pressed: true })).toBeTruthy();
  expect(list().getByText("P02")).toBeTruthy();
});

test("shows missing recovery data without suggesting an import and keeps warning filtering", async () => {
  const row = { ...valid, warnings: ["缺少离线补采样本"] };
  vi.stubGlobal("fetch", async () => Response.json({ ...versionedDetail(), row }));
  setup("all", { ...snapshot, rows: [row, near] });
  expect(list().getByText("缺少补采数据")).toBeTruthy();
  fireEvent.click(pick());
  fireEvent.click(await screen.findByRole("option", { name: /缺少补采数据 · 1/ }));
  expect(list().getByText("P01")).toBeTruthy();
  expect(list().queryByText("P02")).toBeNull();
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  expect(await drawer.findByText("暂无可用的补采数据。")).toBeTruthy();
  expect(drawer.queryByText(/导入.*补采样本/)).toBeNull();
});

test("shows historical report differences without turning them into pending work", () => {
  const { update } = setup("differences");
  expect(screen.getByText(/已核对 1 组快照/)).toBeTruthy();
  expect(screen.getByText(/50%/).textContent).toContain("—");
  fireEvent.click(screen.getByRole("button", { name: "报表差异 1 组" }));
  expect(screen.queryByText(/已核对/)).toBeNull();
  fireEvent.click(list().getByRole("button", { name: "待恢复 1" }));
  update({ ...snapshot, rows: [valid], busy: false });
  expect(list().getByText("当前范围没有待恢复任务")).toBeTruthy();
  expect(screen.getByText("100%")).toBeTruthy();
  fireEvent.click(list().getByRole("button", { name: "查看全部任务" }));
  expect(list().getByText("P01")).toBeTruthy();
});

test("rounds report rates half up consistently in the list and detail", async () => {
  if (!snapshot.scan) throw new Error("Missing scan fixture");
  const difference = {
    ...snapshot.scan.differences[0],
    reported: 3,
    actual: 3,
    reportedRate: 0.66675,
    actualRate: 0.6667,
  };
  const entries = snapshot.rows.map((row, index) => ({
    task: row.key,
    question: `提问${index}`,
    result: `R${index}`,
    version: 2,
    analyzedAt: valid.first,
    mentioned: index < 2,
    exclusion: "",
  }));
  entries.push({ ...entries[0], result: "R3", version: 1, exclusion: "已有更新的有效版本" });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(
        Response.json({ difference, entries, history: [], rule: 2, preview: "" }),
      ),
  );
  setup("differences", { ...snapshot, scan: { ...snapshot.scan, differences: [difference] } });
  expect(screen.getByText("目标提及率")).toBeTruthy();
  expect(screen.getByText("66.68%").textContent).toContain("66.67%");
  fireEvent.click(await screen.findByRole("button", { name: "查看明细" }));
  const dialog = within(await screen.findByRole("dialog", { name: "报表差异明细" }));
  await dialog.findByText(/品牌及旗下产品任务按各自的监测目标/);
  expect(dialog.getByText(/计入 3 项，其中 2 项提及目标/)).toBeTruthy();
  expect(dialog.getByText("66.68%")).toBeTruthy();
  expect(dialog.getByText("66.67%").tagName).toBe("STRONG");
});

test("shows no rate change when only the reported counts differ at comparison precision", async () => {
  if (!snapshot.scan) throw new Error("Missing scan fixture");
  const difference = {
    ...snapshot.scan.differences[0],
    expected: 4,
    reported: 3,
    actual: 3,
    reportedRate: 0.66665,
    actualRate: 0.6667,
  };
  vi.stubGlobal("fetch", async () => Response.json([]));
  setup("differences", { ...snapshot, scan: { ...snapshot.scan, differences: [difference] } });
  await screen.findByText("待核对");
  expect(screen.getByText("66.67%").textContent).toBe("66.67%");
  expect(screen.getAllByLabelText("变为")).toHaveLength(1);
});

test("filters the original inspection and opens the current task from its key", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ ...versionedDetail(), row: near }));
  setup();
  const summary = within(screen.getByRole("region", { name: "巡检结果" }));
  expect(summary.queryByRole("grid")).toBeNull();
  expect(summary.queryByText(/当前待恢复|重复执行|证据不符|引用不匹配|巡检时待恢复/)).toBeNull();
  const history = await openRun();
  expect(history.getByText(/巡检时待恢复 1 项 · 恢复中 1 项/)).toBeTruthy();
  expect(history.getByText(/证据.*引用.*按结果版本计/)).toBeTruthy();
  const causes = within(await history.findByRole("group", { name: "按巡检时的问题筛选" }));
  fireEvent.click(causes.getByRole("button", { name: "告警 · 引用不匹配 2" }));
  expect(history.getByText(valid.key)).toBeTruthy();
  expect(history.getByText(near.key)).toBeTruthy();
  expect(history.queryByText(busy.key)).toBeNull();
  fireEvent.click(causes.getByRole("button", { name: "引用不匹配 1" }));
  expect(history.queryByText(busy.key)).toBeNull();
  expect(history.queryByText(valid.key)).toBeNull();
  fireEvent.click(history.getByRole("button", { name: near.key }));
  expect(await screen.findByRole("dialog", { name: "任务详情" })).toBeTruthy();
  expect(screen.queryByRole("dialog", { name: "巡检执行历史" })).toBeNull();
});

test("matches current recovery status by task key without rewriting the inspection", async () => {
  const { update } = setup();
  const history = await openRun();
  const status = (key: string) => {
    const column = history.getByText("当前状态").closest("th");
    const row = history.getByText(key).closest("tr");
    if (!column || !row) throw new Error("Missing inspection status cell");
    return row.cells[column.cellIndex].textContent;
  };
  expect(status(near.key)).toBe("仍待恢复");
  expect(status(busy.key)).toBe("恢复中");
  expect(status(valid.key)).toBe("—");

  const recovered = { ...valid, key: near.key, asset: near.asset };
  update({ ...snapshot, rows: [recovered, valid], busy: false });
  expect(status(near.key)).toBe("已恢复");
  expect(status(busy.key)).toBe("—");
  expect(history.queryByText(/待确认 1 项/)).toBeNull();
  expect(history.getByText("已恢复 1 项")).toBeTruthy();
  expect(status(valid.key)).toBe("—");
  expect(history.getByText(/巡检时待恢复 1 项 · 恢复中 1 项/)).toBeTruthy();
  expect(history.getByText("A2")).toBeTruthy();

  update({ ...snapshot, rows: [{ ...near, problem: "" }], busy: false });
  expect(status(near.key)).toBe("待确认");
});

test("shows the original inspection without recovery totals or statuses before it took place", async () => {
  setup("all", { ...snapshot, at: "2026-10-11T12:00", scan: null });
  const history = await openRun();
  expect(history.getByText(/暂不对比恢复状态/)).toBeTruthy();
  expect(history.getByText(near.key)).toBeTruthy();
  expect(history.queryByRole("button", { name: near.key })).toBeNull();
  expect(history.queryByText(/当前进度|当前状态|待确认|已恢复|仍待恢复/)).toBeNull();
});

test("omits incomparable progress when only tasks with historical warnings are visible", async () => {
  setup("all", { ...snapshot, rows: [valid] });
  const history = await openRun();
  expect(history.getByRole("button", { name: valid.key })).toBeTruthy();
  expect(history.getByText(near.key)).toBeTruthy();
  expect(history.queryByText(/当前进度|待确认|已恢复|仍待恢复/)).toBeNull();
});

test.each([0, 2])(
  "distinguishes no reports from checked reports with zero differences (%i checked)",
  async (checked) => {
    if (!snapshot.scan) throw new Error("Missing scan fixture");
    setup("all", { ...snapshot, scan: null });
    const history = await openRun({ ...snapshot.scan, checked, differences: [] });
    expect(
      history.getByText(checked ? /已核对 2 组快照.*报表差异 0 组/ : /无可核对报表/),
    ).toBeTruthy();
    fireEvent.click(history.getByRole("button", { name: "返回执行列表" }));
    expect(history.getByText(/待恢复及恢复中 2 项/)).toBeTruthy();
    expect(history.queryByText(/报表差异 0 组/)).toBeNull();
  },
);

test("retains the original problems and identifiers after the live tasks recover", async () => {
  const { update } = setup();
  const history = await openRun();
  expect(await history.findByText(near.key)).toBeTruthy();
  expect(history.getByText("A2")).toBeTruthy();
  expect(history.getByText("R2")).toBeTruthy();
  expect(history.getByText("无需恢复")).toBeTruthy();
  update({ ...snapshot, rows: [valid], busy: false });
  expect(history.getByText(near.key)).toBeTruthy();
  expect(history.getByText(/巡检时待恢复 1 项/)).toBeTruthy();
  expect(history.getByText(/当时记录了.*引用不匹配 3 条/)).toBeTruthy();
  fireEvent.click(history.getByRole("button", { name: "关闭" }));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "历史记录" }));
  fireEvent.click(list().getByRole("button", { name: "待恢复 0" }));
  expect(list().getByText("当前范围没有待恢复任务")).toBeTruthy();
});

test("shows zero recovery count for an empty issue list", async () => {
  if (!snapshot.scan) throw new Error("Missing scan fixture");
  setup();
  const history = await openRun({ ...snapshot.scan, missing: 0, citations: 0, issues: [] });
  expect(history.getByText(/巡检时待恢复 0 项/)).toBeTruthy();
  expect(history.queryByRole("grid")).toBeNull();
});

test("waiting is separate from empty scope and completed work", () => {
  const { update } = setup("all", { ...snapshot, scan: null, rows: [] });
  expect(
    screen.getByRole("progressbar", { name: "有效完成占比" }).getAttribute("aria-valuetext"),
  ).toBe("—");
  update({
    ...snapshot,
    scan: null,
    rows: [{ ...near, delivery: "未到交付日", problem: "", warnings: [], action: "" }],
  });
  expect(screen.getByText(/尚未到交付日/)).toBeTruthy();
  expect(screen.getByText("正常等待")).toBeTruthy();
  expect(list().getByRole("button", { name: "待恢复 0" })).toBeTruthy();

  update({ ...snapshot, scan: null, rows: [{ ...busy, problem: "" }] });
  expect(screen.getByText("已逾期")).toBeTruthy();
  expect(screen.queryByText(/尚未到交付日/)).toBeNull();
  expect(screen.getByText("当前范围暂无待恢复任务。")).toBeTruthy();
});

test("keeps task monitoring visible and distinguishes no data from zero matching tasks", () => {
  const { update } = setup("all", {
    ...snapshot,
    hasData: false,
    at: "",
    scan: null,
    rows: [],
  });
  expect(screen.getByRole("heading", { name: "任务交付进度" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "当前问题" })).toBeTruthy();
  expect(screen.getByText("当前时点尚未巡检")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "历史记录" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "报表差异 —" }));
  expect(screen.getByText(/运行巡检后可查看报表/)).toBeTruthy();
  expect(screen.getByText("品牌 / 平台")).toBeTruthy();
  expect(list().getByRole("status").textContent).toBe("当前范围暂无任务");
  expect(list().getByText("共 — 项，每页 10 项")).toBeTruthy();
  expect(list().getByRole("button", { name: "全部 —", pressed: true })).toBeTruthy();
  fireEvent.click(list().getByRole("button", { name: "历史异常 —" }));
  expect(list().getByRole("button", { name: "历史异常 —", pressed: true })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "采集失败 —" }));
  expect(pick().textContent).toBe("采集失败 · —");
  fireEvent.click(list().getByRole("button", { name: "清除问题筛选" }));
  fireEvent.change(search(), { target: { value: "P01" } });
  expect(list().getByText("没有符合条件的任务")).toBeTruthy();
  fireEvent.click(list().getByRole("button", { name: "清空搜索" }));
  expect(search().value).toBe("");
  expect(list().getByText("监测提问 / 监测对象")).toBeTruthy();
  expect(list().getByText("当前范围暂无任务")).toBeTruthy();
  update({ ...snapshot, hasData: true, scan: null, rows: [] });
  expect(list().getByRole("button", { name: "全部 0", pressed: true })).toBeTruthy();
  expect(list().getByText("当前范围暂无任务")).toBeTruthy();
  expect(screen.getByText("当前时点尚未巡检")).toBeTruthy();
  expect(list().getByText("共 0 项，每页 10 项")).toBeTruthy();
  const cause = screen.getByRole("button", { name: "采集失败 0" });
  expect(cause.getAttribute("data-quiet")).toBe("true");
  expect(cause.hasAttribute("disabled")).toBe(false);
  expect(search().disabled).toBe(false);
  expect(pick().getAttribute("aria-disabled")).not.toBe("true");
  update({ ...snapshot, hasData: true, scan: null, rows: [valid] });
  expect(list().getByRole("button", { name: "全部 1", pressed: true })).toBeTruthy();
  expect(list().getByText("P01")).toBeTruthy();
});

test("keeps report columns visible and distinguishes no comparison from zero differences", () => {
  if (!snapshot.scan) throw new Error("Missing scan fixture");
  const { update } = setup("differences", {
    ...snapshot,
    scan: { ...snapshot.scan, checked: 0, differences: [] },
  });
  expect(screen.getByText("当前范围暂无独立快照")).toBeTruthy();
  expect(screen.getByRole("button", { name: "报表差异 —", expanded: true })).toBeTruthy();
  expect(screen.getByText("品牌 / 平台")).toBeTruthy();
  update({ ...snapshot, scan: { ...snapshot.scan, differences: [] } });
  expect(screen.getByRole("button", { name: "报表差异 0 组", expanded: true })).toBeTruthy();
  expect(screen.getByText("品牌 / 平台")).toBeTruthy();
  expect(screen.getByText("报表与明细一致。")).toBeTruthy();
});

test("labels the previous report after a failed inspection without announcing a new result", () => {
  const { update } = setup("differences", snapshot, true);
  const report = within(screen.getByRole("region", { name: "巡检结果" }));
  expect(report.getByText("本次巡检失败")).toBeTruthy();
  expect(report.getByText("上次巡检 3 项")).toBeTruthy();
  expect(report.getByText(/已核对 1 组快照/)).toBeTruthy();
  update({ ...snapshot, scan: null });
  expect(report.queryByText(/上次巡检/)).toBeNull();
  expect(report.getByText("请重新运行巡检")).toBeTruthy();
  expect(report.getByText("巡检失败，暂无核对结果。")).toBeTruthy();
});

test("keeps zero-count reasons interactive and clears each list filter independently", () => {
  setup("all", { ...snapshot, rows: [{ ...valid, past: false }], scan: null });
  fireEvent.click(screen.getByRole("button", { name: "采集失败 0" }));
  expect(list().getByText("共 0 项，每页 10 项")).toBeTruthy();
  fireEvent.click(list().getByRole("button", { name: "清除问题筛选" }));
  expect(list().getByText("P01")).toBeTruthy();
  fireEvent.click(list().getByRole("button", { name: "历史异常 0" }));
  expect(list().getByText("当前范围没有历史异常")).toBeTruthy();
  fireEvent.click(list().getByRole("button", { name: "查看全部任务" }));
  expect(list().getByText("P01")).toBeTruthy();
});

function versionedDetail(): Detail {
  const captures = [1, 2].map((n) => ({
    capture_id: `C${n}`,
    task_key: valid.key,
    asset_id: valid.asset,
    platform: valid.platform,
    business_date: valid.day,
    intent_id: "I01",
    question: "提问一",
    raw_answer: `回答${n}`,
    source_url: `https://example.test/${n}`,
    captured_at: `${valid.day}T08:00`,
    http_status: 200,
    payload_valid: true,
  }));
  return {
    row: valid,
    captures,
    attempts: [],
    liveOptions: [
      { captureId: "C2", allowed: true, reason: "" },
      { captureId: "C1", allowed: false, reason: "回答内容不合格。" },
    ],
    invocations: [],
    versions: captures.map((cap, i) => ({
      problem: i === 0 ? "引用不匹配" : "",
      value: {
        capture_id: cap.capture_id,
        task_key: valid.key,
        result_id: `R${i}`,
        result_version: i + 1,
        summary: `摘要${i}`,
        brand_mentioned: false,
        recommended: false,
        risk_flags: [],
        model_mode: "seed_mock",
        citation_urls: i === 0 ? ["https://other.test/"] : [],
        evidence_text: cap.raw_answer,
        analyzed_at: valid.first,
      },
    })),
  };
}

test("switching tasks hides the previous detail immediately", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(versionedDetail()))
      .mockResolvedValueOnce(Response.error()),
  );
  const { result, rerender } = renderHook((task) => useTaskDetail(task, snapshot.revision), {
    initialProps: valid.key,
  });
  await waitFor(() => expect(result.current.detail?.row.key).toBe(valid.key));
  rerender(near.key);
  expect(result.current.loading).toBe(true);
  expect(result.current.detail).toBeNull();
  expect(result.current.previousDetail).toBeNull();
  await waitFor(() => expect(result.current.error).toBeTruthy());
});

const recovered = {
  attempt_id: "A2",
  attempt_code: "ATT-0133-02",
  task_key: valid.key,
  attempt_no: 2,
  state: "completed",
  action: "parse",
  queued_at: valid.first,
  finished_at: valid.first,
  before_state: "引用不匹配",
  after_state: "有效完成",
  capture_id: "C2",
  error_code: "",
  result_version: 2,
};

test("a review draft stays separate from the effective version and risk flags", async () => {
  const detail = versionedDetail();
  detail.versions.push({
    problem: "待复核",
    value: {
      ...detail.versions[1].value,
      result_id: "R3",
      result_version: 3,
      model_mode: "live",
      risk_flags: ["needs_verification", "review_required"],
    },
  });
  detail.attempts = [{ ...recovered, result_version: 3, after_state: "待复核" }];
  vi.stubGlobal("fetch", async () => Response.json(detail));
  setup();
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  await drawer.findByText(/V3 待复核，未计入统计/);
  fireEvent.click(drawer.getByRole("button", { name: /V3/ }));
  expect(drawer.getByText(/V2 仍生效/)).toBeTruthy();
  expect(drawer.getByText("需人工核验")).toBeTruthy();
  expect(drawer.queryByText(/review_required|复核成功|恢复成功/)).toBeNull();
});

test("mock results show validated mention, recommendation and risk", async () => {
  const detail = versionedDetail();
  detail.versions[1].value = {
    ...detail.versions[1].value,
    model_mode: "mock",
    brand_mentioned: true,
    recommended: true,
    risk_flags: ["needs_verification"],
  };
  vi.stubGlobal("fetch", async () => Response.json(detail));
  setup();
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  await drawer.findByText("校验通过");
  expect(drawer.getByText("提及目标")).toBeTruthy();
  expect(drawer.getByText("推荐标记")).toBeTruthy();
  expect(drawer.getByText("需核验提示")).toBeTruthy();
  expect(drawer.getAllByText("是")).toHaveLength(2);
  expect(drawer.getByText("需人工核验")).toBeTruthy();
  expect(drawer.getByText(/若摘要未说明风险归属/)).toBeTruthy();
});

test("missing tasks show the recovery action without empty trace fields", async () => {
  const row = { ...near, attempts: 0, capture: "", problem: "任务缺失", action: "collect" };
  vi.stubGlobal("fetch", async () =>
    Response.json({ ...versionedDetail(), row, versions: [], captures: [] }),
  );
  setup("all", { ...snapshot, rows: [row] });
  fireEvent.click(list().getByRole("button", { name: /P02/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  expect(await drawer.findByRole("button", { name: "补采" })).toBeTruthy();
  fireEvent.click(drawer.getByText("技术信息"));
  expect(drawer.queryByText(/采集编号|HTTP|首次有效|生效版本|执行历史/)).toBeNull();
});

test("read-only historical tasks stay counted without suggesting a recovery", async () => {
  const row = { ...near, readOnly: true, problem: "分析失败", action: "" };
  vi.stubGlobal("fetch", async () => Response.json({ ...versionedDetail(), row, versions: [] }));
  setup("all", { ...snapshot, rows: [row, { ...valid, problem: "采集失败", effective: false }] });
  fireEvent.click(list().getByRole("button", { name: "待恢复 2" }));
  expect(list().getAllByRole("button", { name: /P0/ })[0].textContent).toContain("P01");
  fireEvent.click(list().getByRole("button", { name: /回看只读/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  expect(await drawer.findByText(/分析失败.*回看时只读/)).toBeTruthy();
  expect(drawer.queryByText(/重新解析/)).toBeNull();
  expect(drawer.queryByRole("combobox", { name: "解析模式" })).toBeNull();
  expect(drawer.queryByText(/执行历史/)).toBeNull();
});

test("capture source follows the selected capture's attempt even without an HTTP status", async () => {
  const detail = versionedDetail();
  for (const capture of detail.captures) capture.http_status = null;
  detail.attempts = [{ ...recovered, action: "collect" }];
  vi.stubGlobal("fetch", async () => Response.json(detail));
  setup();
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  await drawer.findByText("校验通过");
  expect(drawer.queryByText("C2")).toBeNull();
  expect(drawer.queryByText(valid.key)).toBeNull();
  fireEvent.click(drawer.getByText("技术信息"));
  expect(drawer.getByText(valid.key)).toBeTruthy();
  expect(drawer.getByText("C2")).toBeTruthy();
  await drawer.findByText(/离线补采/);
  fireEvent.click(drawer.getByRole("button", { name: /V1/ }));
  expect(drawer.getByText("C1")).toBeTruthy();
  expect(drawer.getByText(/离线回放/)).toBeTruthy();
  expect(drawer.getByText("HTTP 不适用")).toBeTruthy();
});

test("only new recoveries notify, even when polling skips the busy state", async () => {
  const detail = versionedDetail();
  detail.attempts = [recovered];
  vi.stubGlobal("fetch", async () => Response.json(detail));
  const { update } = setup();
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  await drawer.findByRole("button", { name: "重新解析" });
  expect(drawer.queryByText(/恢复成功/)).toBeNull();
  detail.attempts.push({
    ...recovered,
    attempt_id: "A3",
    attempt_no: 3,
    attempt_code: "ATT-0133-03",
  });
  update({ ...snapshot, revision: 5 });
  await drawer.findByText("恢复成功，V2 已生效，已计入有效完成。");
  fireEvent.click(drawer.getByRole("button", { name: "关闭提示" }));
  update({ ...snapshot, revision: 6 });
  await waitFor(() =>
    expect(drawer.getByRole("button", { name: "重新解析" }).hasAttribute("disabled")).toBe(false),
  );
  expect(drawer.queryByText(/恢复成功/)).toBeNull();
});

test("reparsing keeps the drawer mounted across progress and completion reads", async () => {
  const detail = versionedDetail();
  const completed = { ...recovered, before_state: "有效完成" };
  const parsing = {
    ...detail,
    attempts: [{ ...completed, state: "parsing" }],
    row: { ...valid, busy: true, state: "parsing" },
  };
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(detail))
      .mockResolvedValueOnce(Response.json(parsing))
      .mockResolvedValueOnce(Response.json({ ...detail, attempts: [completed] })),
  );
  const { update, submit } = setup();
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  expect(drawer.getByText("正在读取任务详情…")).toBeTruthy();
  const parse = await drawer.findByRole("button", { name: "重新解析" });
  const scroll = drawer.getByText("回答2", { selector: "mark" }).closest(".drawerScroll");
  if (!scroll) throw new Error("Missing drawer scroll container");
  scroll.scrollTop = 120;
  fireEvent.click(parse);
  await waitFor(() => expect(parse.hasAttribute("disabled")).toBe(false));
  expect(submit).toHaveBeenCalledExactlyOnceWith("parse", {
    task: valid.key,
    capture: "C2",
    analysisMode: "mock",
  });
  update({ ...snapshot, revision: 5 });
  expect(drawer.queryByText("正在读取任务详情…")).toBeNull();
  expect(parse.hasAttribute("disabled")).toBe(true);
  await drawer.findByRole("button", { name: "解析中" });
  expect(drawer.getByLabelText("处理进度").closest(".foot")).toBeTruthy();
  expect(drawer.getByText(/关闭详情后仍会继续/).closest(".foot")).toBeTruthy();
  update({ ...snapshot, revision: 6, busy: false });
  expect(scroll.isConnected).toBe(true);
  await drawer.findByRole("button", { name: "重新解析" });
  expect(drawer.getByText("回答2", { selector: "mark" }).closest(".drawerScroll")).toBe(scroll);
  expect(scroll.scrollTop).toBe(120);
  expect(drawer.queryByLabelText("处理进度")).toBeNull();
  const notice = drawer.getByText("复核成功，V2 已生效，完成数不变。");
  expect(notice.closest('[role="status"]')).toBeTruthy();
  expect(scroll.contains(notice)).toBe(false);
  await waitFor(() => expect(notice.isConnected).toBe(false), { timeout: 4000 });
});

test("reading a failed detail can be retried, review targets the selected capture and an unknown submission is not replayed", async () => {
  const detail = versionedDetail();
  const fetchDetail = vi
    .fn()
    .mockResolvedValueOnce(Response.error())
    .mockImplementation(() => Promise.resolve(Response.json(detail)));
  vi.stubGlobal("fetch", fetchDetail);
  const { submit, refresh } = setup();
  submit.mockResolvedValue(false);
  fireEvent.click(list().getByRole("button", { name: "历史异常 1" }));
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  fireEvent.click(await screen.findByRole("button", { name: "重新读取" }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  await drawer.findByRole("button", { name: /V1/, pressed: true });
  expect(drawer.getByText("回答1", { selector: "mark" })).toBeTruthy();
  expect(drawer.getByText("https://example.test/1")).toBeTruthy();
  expect(drawer.getByText("https://other.test/").classList.contains("invalidText")).toBe(true);
  fireEvent.click(drawer.getByRole("button", { name: /V2/ }));
  expect(drawer.getByText("回答2", { selector: "mark" })).toBeTruthy();
  expect(drawer.getByText("无引用")).toBeTruthy();
  fireEvent.click(drawer.getByRole("button", { name: /V1/ }));
  const mode = drawer.getByLabelText("解析模式");
  fireEvent.click(mode);
  fireEvent.click(await screen.findByRole("option", { name: /Live$/ }));
  const parse = drawer.getByRole("button", { name: "重新解析" });
  await waitFor(() => expect(parse.hasAttribute("disabled")).toBe(true));
  fireEvent.click(mode);
  fireEvent.click(await screen.findByRole("option", { name: /Mock$/ }));
  await waitFor(() => expect(parse.hasAttribute("disabled")).toBe(false));
  fireEvent.click(parse);
  fireEvent.click(await drawer.findByRole("button", { name: "查询操作状态" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  await drawer.findByRole("button", { name: "重新解析" });
  expect(submit).toHaveBeenCalledExactlyOnceWith("parse", {
    task: valid.key,
    capture: "C1",
    analysisMode: "mock",
  });
});

test("an unresolved operation can be released from the drawer without resubmitting", async () => {
  vi.stubGlobal("fetch", async () => Response.json(versionedDetail()));
  const stop = vi.fn();
  const { submit } = setup("all", snapshot, false, stop);
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  expect(await drawer.findByRole("button", { name: "查询操作状态" })).toBeTruthy();
  fireEvent.click(drawer.getByRole("button", { name: "结束跟踪并刷新" }));
  expect(stop).toHaveBeenCalledOnce();
  expect(submit).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog", { name: "任务详情" })).toBeNull();
});

test("Live is scoped to the selected capture and resets on capture change and acceptance", async () => {
  vi.stubGlobal("fetch", async () => Response.json(versionedDetail()));
  const { submit } = setup();
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  const mode = await drawer.findByLabelText("解析模式");
  const selectLive = async () => {
    fireEvent.click(mode);
    fireEvent.click(await screen.findByRole("option", { name: /Live$/ }));
  };
  await selectLive();
  expect(
    await drawer.findByText(
      /本机用户.*导入.*目标名称、问题、回答原文和来源地址.*可能产生费用.*请勿发送真实数据/,
    ),
  ).toBeTruthy();
  const parse = drawer.getByRole("button", { name: "重新解析" });
  fireEvent.click(drawer.getByRole("button", { name: /V1/ }));
  expect(mode.textContent).toContain("Mock");
  await selectLive();
  expect(drawer.getByText(/回答内容不合格/)).toBeTruthy();
  expect(parse.hasAttribute("disabled")).toBe(true);
  fireEvent.click(drawer.getByRole("button", { name: /V2/ }));
  expect(mode.textContent).toContain("Mock");
  await selectLive();
  expect(parse.hasAttribute("disabled")).toBe(false);
  fireEvent.click(parse);
  await waitFor(() =>
    expect(submit).toHaveBeenCalledExactlyOnceWith("parse", {
      task: valid.key,
      capture: "C2",
      analysisMode: "live",
    }),
  );
  await waitFor(() => expect(mode.textContent).toContain("Mock"));
});

test.each([
  { durationMs: 0, duration: "0 秒" },
  { durationMs: 125, duration: "0.125 秒" },
  { durationMs: 1234, duration: "1.234 秒" },
])("Live duration by version ($durationMs ms)", async ({ durationMs, duration }) => {
  const detail = versionedDetail();
  detail.versions[1].value.model_mode = "live";
  const success = recovered;
  detail.attempts = [
    success,
    {
      ...success,
      attempt_id: "A3",
      attempt_code: "ATT-0133-03",
      attempt_no: 3,
      state: "failed",
      error_code: "OUTCOME_UNKNOWN",
      result_version: null,
    },
  ];
  detail.invocations = [
    { attemptId: "A3", mode: "live", model: "model-b", durationMs: null },
    { attemptId: "A2", mode: "live", model: "model-a", durationMs },
  ];
  vi.stubGlobal("fetch", async () => Response.json(detail));
  setup();
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  expect(await drawer.findByText(/V2 · Live/)).toBeTruthy();
  fireEvent.click(drawer.getByText("技术信息"));
  fireEvent.click(drawer.getByText(/执行历史/));
  expect(drawer.getByText("模型 model-a")).toBeTruthy();
  expect(drawer.getByText(`耗时 ${duration}`)).toBeTruthy();
  expect(drawer.getByText(`Live · model-a · ${duration}`)).toBeTruthy();
  expect(drawer.getByText("ATT-0133-03").title).toBe("A3");
  expect(drawer.getByText("ATT-0133-02").title).toBe("A2");
  expect(drawer.getByText("Live · model-b")).toBeTruthy();
  expect(drawer.getByText(/避免重复计费/)).toBeTruthy();
  fireEvent.click(drawer.getByRole("button", { name: /V1/ }));
  expect(drawer.getByText(/V1 · 预置/)).toBeTruthy();
  expect(drawer.queryByText("模型 model-a")).toBeNull();
});

test("saved reports open their history without requesting a new preview", async () => {
  const difference = snapshot.scan?.differences[0];
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json([difference]))
    .mockResolvedValueOnce(
      Response.json({
        difference,
        entries: [],
        rule: 2,
        preview: "",
        history: [
          {
            rule: 2,
            id: "8",
            difference,
            reason: "按快照生成时的有效明细重新计算",
            correctedAt: "2026-12-25T01:00:00Z",
          },
        ],
      }),
    );
  vi.stubGlobal("fetch", fetcher);
  setup("differences");
  fireEvent.click(await screen.findByRole("button", { name: "修正记录" }));
  expect(await screen.findByText(/修正版 #8/)).toBeTruthy();
  expect(JSON.parse(fetcher.mock.calls[1][1].body).action).toBe("detail");
  expect(screen.queryByRole("button", { name: "确认修正" })).toBeNull();
});

test("previews a report correction and queries history after an uncertain confirmation", async () => {
  const difference = snapshot.scan?.differences[0];
  const detail = { difference, entries: [], rule: 2, preview: "", history: [] };
  const preview = "a".repeat(64);
  const reason = "按快照生成时的有效明细重新计算";
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ ...detail, preview }))
    .mockRejectedValueOnce(new Error("lost confirmation"))
    .mockResolvedValueOnce(
      Response.json({
        ...detail,
        history: [{ rule: 2, id: "7", difference, reason, correctedAt: "2026-12-25T01:00:00Z" }],
      }),
    );
  vi.stubGlobal("fetch", fetcher);
  setup("differences");
  fireEvent.click(await screen.findByRole("button", { name: "查看明细" }));
  const dialog = within(await screen.findByRole("dialog", { name: "报表差异明细" }));
  await dialog.findByText("快照生成时没有匹配的任务计划。");
  expect(dialog.getByText("目标提及率")).toBeTruthy();
  expect(dialog.getByText(/计入 0 项，其中 0 项提及目标/)).toBeTruthy();
  expect(dialog.queryByRole("button", { name: "重新计算" })).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
  const confirm = await dialog.findByRole<HTMLButtonElement>("button", { name: "确认修正" });
  expect(dialog.queryByRole("textbox")).toBeNull();
  expect(confirm.disabled).toBe(false);
  fireEvent.click(confirm);
  fireEvent.click(await dialog.findByRole("button", { name: "重新查询" }));
  expect(await dialog.findByText(/修正版 #7/)).toBeTruthy();
  expect(dialog.getByText(`修正依据：${reason}`)).toBeTruthy();
  expect(dialog.queryByRole("button", { name: "确认修正" })).toBeNull();
  expect(screen.getByRole("button", { name: "修正记录" })).toBeTruthy();
  expect(fetcher.mock.calls.slice(1).map(([, init]) => JSON.parse(init.body).action)).toEqual([
    "recalculate",
    "confirm",
    "recalculate",
  ]);
  expect(JSON.parse(fetcher.mock.calls[2][1].body)).toEqual({
    key: expect.any(Object),
    action: "confirm",
    preview,
  });
});

test.each(["seed_mock", "mock"] as const)(
  "keeps the %s risk quote bound to the selected analysis version",
  async (mode) => {
    const detail = versionedDetail();
    const note = "注意：此类产品有安全隐患，需人工核验。";
    detail.captures[1].raw_answer += `。${note}`;
    detail.versions[1].value.risk_flags = ["needs_verification"];
    detail.versions[1].value.model_mode = mode;
    vi.stubGlobal("fetch", async () => Response.json(detail));
    setup();
    fireEvent.click(list().getByRole("button", { name: /P01/ }));
    const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
    const mark = await drawer.findByText(note, { selector: "mark" });
    mark.scrollIntoView = vi.fn();
    fireEvent.click(drawer.getByRole("button", { name: "定位风险原句" }));
    expect(mark.scrollIntoView).toHaveBeenCalledOnce();
    fireEvent.click(drawer.getByRole("button", { name: /V1/ }));
    expect(drawer.queryByText("需人工核验")).toBeNull();
    expect(drawer.queryByText(/通用场景/)).toBeNull();
    expect(drawer.queryByRole("button", { name: "定位风险原句" })).toBeNull();
  },
);
