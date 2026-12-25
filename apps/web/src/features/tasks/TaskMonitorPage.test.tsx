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
  simulateFailure = false,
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
          simulateFailure,
          submit,
          refresh,
          blocked: false,
        }}
      >
        <TaskMonitorPage />
      </WorkbenchProvider>
    );
  }
  return { submit, refresh, update: (s: Snapshot) => rerender(page(s)) };
}
const list = () => within(screen.getByRole("region", { name: "任务列表" }));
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
  ["overdue", "已逾期", "P03"],
] as const)(
  "opens %s within recovery without shrinking the denominator",
  async (target, delivery, asset) => {
    setup(target);
    expect(list().getByRole("button", { name: "待恢复 2", pressed: true })).toBeTruthy();
    expect(list().getByText(asset)).toBeTruthy();
    expect(list().getByText("共 1 项，每页 10 项")).toBeTruthy();
    expect(pick().textContent).toBe(`${delivery} · 1`);
    fireEvent.click(pick());
    fireEvent.click(await screen.findByRole("option", { name: /问题 \/ 交付状态$/ }));
    expect(await list().findByText("共 2 项，每页 10 项")).toBeTruthy();
    expect(list().getByText("恢复中")).toBeTruthy();
    expect(screen.getByText("33.33%")).toBeTruthy();
  },
);

test("keeps current causes separate from historical warnings and clears only the empty search", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "引用不匹配 1" }));
  expect(list().queryByText("P01")).toBeNull();
  expect(list().getByText("P02")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "引用不匹配 3" }));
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
  fireEvent.click(list().getByRole("button", { name: "待恢复 2" }));
  update({ ...snapshot, rows: [valid], busy: false });
  expect(list().getByText("当前范围没有待恢复任务")).toBeTruthy();
  expect(screen.getByText("100%")).toBeTruthy();
  fireEvent.click(list().getByRole("button", { name: "查看全部任务" }));
  expect(list().getByText("P01")).toBeTruthy();
});

test("retains the original problems and identifiers after the live tasks recover", async () => {
  const { update } = setup();
  const history = within(screen.getByRole("region", { name: "巡检结果" }));
  fireEvent.click(history.getByRole("button", { name: /巡检时待恢复 2 项/ }));
  expect(await history.findByText(near.key)).toBeTruthy();
  expect(history.getByText("A2")).toBeTruthy();
  expect(history.getByText("R2")).toBeTruthy();
  expect(history.getByText("无需恢复")).toBeTruthy();
  update({ ...snapshot, rows: [valid], busy: false });
  expect(history.getByText(near.key)).toBeTruthy();
  expect(history.getByRole("button", { name: /巡检时待恢复 2 项/ })).toBeTruthy();
  expect(history.getByText(/当时记录了.*引用不匹配 3 条/)).toBeTruthy();
  fireEvent.click(history.getByRole("button", { name: "当前待恢复 0" }));
  expect(list().getByText("当前范围没有待恢复任务")).toBeTruthy();
  expect(history.getByRole("button", { name: "引用不匹配 2" })).toBeTruthy();
});

test("distinguishes a legacy summary from a scan with no issues", () => {
  if (!snapshot.scan) throw new Error("Missing scan fixture");
  const { update } = setup("all", { ...snapshot, scan: { ...snapshot.scan, issues: null } });
  expect(screen.getByText(/巡检时待恢复 2 项。.*此次巡检仅保留摘要/)).toBeTruthy();
  update({ ...snapshot, scan: { ...snapshot.scan, missing: 0, citations: 0, issues: [] } });
  expect(screen.getByText("巡检时待恢复 0 项")).toBeTruthy();
  expect(screen.queryByText(/仅保留摘要/)).toBeNull();
  expect(screen.queryByRole("button", { name: /查看问题和告警/ })).toBeNull();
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
});

test("keeps task monitoring visible and distinguishes no data from zero matching tasks", () => {
  const { update } = setup("all", {
    ...snapshot,
    hasData: false,
    scan: null,
    rows: [],
  });
  expect(screen.getByRole("heading", { name: "任务交付进度" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "待恢复原因" })).toBeTruthy();
  expect(screen.getByText("尚未巡检")).toBeTruthy();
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
  expect(screen.getByText("尚未巡检")).toBeTruthy();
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
      { captureId: "C1", allowed: false, reason: "该回答未获授权。" },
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

test("reparsing keeps the drawer mounted across progress and completion reads", async () => {
  const detail = versionedDetail();
  const parsing = { ...detail, row: { ...valid, busy: true, state: "parsing" } };
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(detail))
      .mockResolvedValueOnce(Response.json(parsing))
      .mockResolvedValueOnce(Response.json(detail)),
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
  update({ ...snapshot, revision: 6, busy: false });
  expect(scroll.isConnected).toBe(true);
  await drawer.findByRole("button", { name: "重新解析" });
  expect(drawer.getByText("回答2", { selector: "mark" }).closest(".drawerScroll")).toBe(scroll);
  expect(scroll.scrollTop).toBe(120);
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

test("Live authorization follows the selected capture rather than its position in the list", async () => {
  vi.stubGlobal("fetch", async () => Response.json(versionedDetail()));
  const { submit } = setup();
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  fireEvent.click(await drawer.findByLabelText("解析模式"));
  fireEvent.click(await screen.findByRole("option", { name: /Live$/ }));
  expect(await drawer.findByText(/可能产生费用/)).toBeTruthy();
  const parse = drawer.getByRole("button", { name: "重新解析" });
  fireEvent.click(drawer.getByRole("button", { name: /V1/ }));
  expect(drawer.getByText(/该回答未获授权/)).toBeTruthy();
  expect(parse.hasAttribute("disabled")).toBe(true);
  fireEvent.click(drawer.getByRole("button", { name: /V2/ }));
  expect(parse.hasAttribute("disabled")).toBe(false);
  fireEvent.click(parse);
  await waitFor(() =>
    expect(submit).toHaveBeenCalledExactlyOnceWith("parse", {
      task: valid.key,
      capture: "C2",
      analysisMode: "live",
    }),
  );
});

test("Live cannot consume an armed simulated failure", async () => {
  vi.stubGlobal("fetch", async () => Response.json(versionedDetail()));
  const { submit } = setup("all", snapshot, false, true);
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  fireEvent.click(await drawer.findByLabelText("解析模式"));
  fireEvent.click(await screen.findByRole("option", { name: /Live$/ }));
  expect(await drawer.findByText(/关闭「下次操作模拟失败」/)).toBeTruthy();
  expect(drawer.getByRole("button", { name: "重新解析" }).hasAttribute("disabled")).toBe(true);
  expect(submit).not.toHaveBeenCalled();
});

test("Live metadata follows the selected version and a failed attempt remains visible without a version", async () => {
  const detail = versionedDetail();
  detail.versions[1].value.model_mode = "live";
  const success = {
    attempt_id: "A2",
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
  detail.attempts = [
    success,
    {
      ...success,
      attempt_id: "A3",
      attempt_no: 3,
      state: "failed",
      error_code: "OUTCOME_UNKNOWN",
      result_version: null,
    },
  ];
  detail.invocations = [
    { attemptId: "A3", mode: "live", model: "model-b", durationMs: null },
    { attemptId: "A2", mode: "live", model: "model-a", durationMs: 0 },
  ];
  vi.stubGlobal("fetch", async () => Response.json(detail));
  setup();
  fireEvent.click(list().getByRole("button", { name: /P01/ }));
  const drawer = within(screen.getByRole("dialog", { name: "任务详情" }));
  expect(await drawer.findByText(/V2 · Live/)).toBeTruthy();
  expect(drawer.getByText("模型 model-a")).toBeTruthy();
  expect(drawer.getByText("耗时 0 ms")).toBeTruthy();
  expect(drawer.getByText("Live · model-b")).toBeTruthy();
  expect(drawer.getByText(/避免重复计费/)).toBeTruthy();
  fireEvent.click(drawer.getByRole("button", { name: /V1/ }));
  expect(drawer.getByText(/V1 · 预置/)).toBeTruthy();
  expect(drawer.queryByText("模型 model-a")).toBeNull();
});
