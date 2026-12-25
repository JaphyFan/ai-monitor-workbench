import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import {
  answerMetrics,
  domainMetric,
  emptyScope,
  type Row,
  type Snapshot,
} from "@/features/workbench/model";
import { href } from "@/features/workbench/navigation";
import { WorkbenchProvider } from "@/features/workbench/WorkbenchProvider";
import { DashboardPage } from "./DashboardPage";
import { citationSources } from "./MetricDrawer";
import { attentionQuestions } from "./Questions";
import { trendPoints } from "./Trend";

function answer(asset: string, day: string, overrides: Partial<Row> = {}): Row {
  return {
    key: `${asset}|ChatGPT|${day}`,
    asset,
    brand: "B",
    day,
    platform: "ChatGPT",
    due: "2026-10-15T12:00",
    first: "2026-10-12T09:00",
    delivery: "按时交付",
    problem: "",
    action: "parse",
    state: "completed",
    capture: "newest",
    attempts: 2,
    version: 1,
    executed: true,
    collected: true,
    analyzed: true,
    effective: true,
    mentioned: true,
    recommended: false,
    past: true,
    busy: false,
    readOnly: false,
    domains: [],
    risks: [],
    warnings: [],
    ...overrides,
  };
}
function sample(rows: Row[]): Snapshot {
  const objects = [...new Set(rows.map((r) => r.asset))];
  return {
    rows,
    hasData: true,
    busy: false,
    revision: 2,
    planned: rows.length,
    attempts: 2,
    captures: 2,
    analyses: 1,
    reports: 0,
    fixtures: 0,
    at: "2026-10-15T09:00",
    moments: [],
    dates: rows.map((r) => r.day),
    sources: [],
    scan: null,
    assets: objects.map((id) => ({
      asset_id: id,
      brand_id: "B",
      brand_name: "品牌",
      asset_name: `商品${id}`,
      official_domain: "https://example.test",
      tenant_id: "tenant",
      active: true,
    })),
    intents: objects.map((id) => ({
      asset_id: id,
      intent_id: `intent-${id}`,
      question: `提问${id}`,
      intent_type: "类型",
      scenario: "场景",
    })),
  };
}
function page(initial: Snapshot, scope = { ...emptyScope, asset: "B" }, loading = false) {
  const setPlatform = vi.fn();
  const refresh = vi.fn();
  const view = (s: Snapshot, readState: "loading" | "unavailable" | "ready") => (
    <WorkbenchProvider
      value={{
        snapshot: s,
        readState,
        scope,
        setPlatform,
        tasksHref: (target) => href("/tasks", scope, s.scan ? "report" : "", target),
        taskTarget: "all",
        submit: vi.fn(),
        blocked: false,
        refresh,
      }}
    >
      <DashboardPage />
    </WorkbenchProvider>
  );
  const { rerender } = render(view(initial, loading ? "loading" : "ready"));
  return {
    setPlatform,
    refresh,
    update: (s: Snapshot, state: "ready" | "unavailable") => rerender(view(s, state)),
  };
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const d1 = "2026-10-10",
  d2 = "2026-10-11";
const todo = answer("X", d1, {
  effective: false,
  delivery: "临近截止",
  problem: "任务缺失",
  mentioned: false,
});

test("separates active recovery from tasks awaiting action", () => {
  page(sample([todo, { ...todo, key: "running", problem: "恢复中", busy: true }]));
  expect(screen.getByRole("link", { name: /待恢复\s*1/ })).toBeDefined();
  expect(screen.getByText("恢复中 1 项")).toBeDefined();
  expect(screen.getByText("1 项临近截止")).toBeDefined();
});

test("does not claim there are no late tasks while an overdue recovery is running", () => {
  page(sample([{ ...todo, problem: "恢复中", busy: true, delivery: "已逾期" }]));
  expect(screen.getByRole("link", { name: /待恢复\s*0/ })).toBeDefined();
  expect(screen.getByText("恢复中 1 项")).toBeDefined();
  expect(screen.queryByText(/逾期/)).toBeNull();
});

test("uses effective recommendation flags consistently in cards, the daily trend, platform and detail", () => {
  page(
    sample([
      answer("A", d1, { mentioned: false, recommended: true }),
      answer("B", d1),
      answer("A", d2),
      { ...todo, recommended: true },
    ]),
  );
  expect(button(/^推荐标记率\s*33.33%\s*1 \/ 3/)).toBeDefined();
  expect(button(/^提及后推荐标记率\s*0%\s*0 \/ 2/)).toBeDefined();
  expect(button(/ChatGPT 推荐标记率\s*33.33%\s*1 \/ 3/)).toBeDefined();
  fireEvent.click(button("2026-10-10 推荐标记率 50%（1 / 2）"));
  const day = within(screen.getByRole("dialog", { name: "2026-10-10 · 推荐标记率明细" }));
  expect(day.getByText("推荐标记率 50%（1 / 2）")).toBeDefined();
  expect(day.getByText(answerMetrics.recommendations.rule)).toBeDefined();
  expect(day.getByText("未提及，已标记推荐")).toBeDefined();
});

test("keeps drilldowns directly accessible without separate per-metric buttons", () => {
  page(sample([answer("A", d1), answer("A", d2, { mentioned: false })]));
  expect(screen.queryByRole("button", { name: /说明$/ })).toBeNull();
  expect(screen.queryByText(/整体提及率/)).toBeNull();
  const rate = button(/ChatGPT 提及率/);
  expect(rate.querySelector(".track")).not.toBeNull();
  expect(rate.querySelector(".track s")).toBeNull();
  fireEvent.click(button(/^提及率/));
  expect(screen.getByRole("dialog", { name: "提及率明细" })).toBeDefined();
  expect(screen.getByText(answerMetrics.mentions.rule)).toBeDefined();
});

test("sorts questions by hits, then mentioned without recommendation and id; counts valid keys only", () => {
  const data = sample([
    answer("C", d1, { mentioned: false }),
    answer("C", d2),
    answer("B", d1),
    answer("B", d2),
    answer("B", "2026-10-12", { recommended: true }),
    answer("A", d1),
    answer("A", d2),
    answer("Y", d1, { mentioned: false, recommended: true }),
    answer("Z", d2, { recommended: true }),
    todo,
  ]);
  expect(
    attentionQuestions(data).map((q) => [
      q.asset_id,
      q.valid,
      q.absent,
      q.answers.length - q.absent,
    ]),
  ).toEqual([
    ["A", 2, 0, 2],
    ["B", 3, 0, 2],
    ["C", 2, 1, 1],
    ["Y", 1, 1, 0],
  ]);
  page(data);
  expect(screen.queryByText("提问Y")).toBeNull();
  expect(screen.queryByText("监测提问")).toBeNull();
  expect(screen.getByRole("link", { name: /1 项临近截止/ }).getAttribute("href")).toBe(
    "/tasks?asset=B&tab=recovery&delivery=near",
  );
  expect(screen.getByRole("link", { name: /待恢复\s*1/ }).getAttribute("href")).toBe(
    "/tasks?asset=B&tab=recovery",
  );
  expect(screen.queryByText(/报表差异/)).toBeNull();
  fireEvent.click(button("查看全部 4 条"));
  const list = within(screen.getByRole("dialog", { name: "值得关注的提问" }));
  expect(list.getByText("按「未提及」与「提及未标记推荐」的合计次数降序排列")).toBeDefined();
  expect(list.getByText("未标记推荐不代表负面评价，请结合提问意图判断。")).toBeDefined();
  expect(list.getByText("提问Y")).toBeDefined();
  expect(list.queryByText("提问X")).toBeNull();
});

test("reads only the opened answer, retries in place and shows the capture bound to the effective version", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const latest = answer("A", d2);
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        row: latest,
        versions: [
          {
            problem: "",
            value: {
              result_version: 1,
              capture_id: "correct",
              evidence_text: "回答",
              model_mode: "mock",
            },
          },
        ],
        captures: [
          { capture_id: "newest", raw_answer: "其他原文" },
          { capture_id: "correct", raw_answer: "<i>回答</i>" },
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ row: { ...latest, version: 2 }, versions: [], captures: [] }),
    );
  vi.stubGlobal("fetch", fetch);
  const { refresh } = page(sample([answer("A", d1, { mentioned: false }), latest]));
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(button(/提问A/));
  const drawer = within(screen.getByRole("dialog", { name: "回答明细" }));
  expect((await drawer.findByRole("alert")).textContent).toContain("读取原文失败");
  expect(fetch.mock.calls[0][0]).toBe(`/api/workbench?task=${encodeURIComponent(latest.key)}`);
  fireEvent.click(drawer.getByText("重试"));
  expect(await drawer.findByText("<i>回答</i>")).toBeDefined();
  expect(drawer.getByText(/生效版本 V1 · Mock/)).toBeDefined();
  expect(drawer.queryByText("分析引用")).toBeNull();
  expect(drawer.queryByText("其他原文")).toBeNull();
  fireEvent.click(drawer.getByRole("button", { name: /10-10.*原文摘录/ }));
  expect(drawer.queryByText("<i>回答</i>")).toBeNull();
  expect((await drawer.findByRole("alert")).textContent).toContain("无法匹配当前生效版本");
  fireEvent.click(drawer.getByText("刷新工作台"));
  expect(refresh).toHaveBeenCalledOnce();
  fireEvent.click(drawer.getByText("提问列表"));
  expect(screen.getByRole("dialog", { name: "值得关注的提问" })).toBeDefined();
});

test("keeps the cited denominator while searching and drilling, preserving expanded metrics", () => {
  const data = sample([
    answer("A", d1, { domains: ["target.test", "target.test", "example.test"] }),
    answer("A", d2, { domains: ["example.test"] }),
    answer("B", d2),
  ]);
  expect(citationSources(data.rows)).toEqual([
    ["example.test", 2],
    ["target.test", 1],
  ]);
  const { setPlatform } = page(data);
  expect(screen.queryByText("引用来源")).toBeNull();
  fireEvent.click(button("筛选平台 ChatGPT"));
  expect(setPlatform).toHaveBeenCalledWith("ChatGPT");
  expect(button(/ChatGPT 推荐标记率\s*0%\s*0 \/ 3/)).toBeDefined();
  fireEvent.click(button("更多指标"));
  expect(button(/ChatGPT 推荐标记率\s*0%\s*0 \/ 3/)).toBeDefined();
  fireEvent.click(button(/^分析引用覆盖率/));
  const dialog = within(screen.getByRole("dialog", { name: "分析引用覆盖率明细" }));
  expect(dialog.getByText(answerMetrics.citations.rule)).toBeDefined();
  expect(dialog.getByText(domainMetric.rule)).toBeDefined();
  fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "target" } });
  expect(dialog.queryByRole("button", { name: /example.test/ })).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: /target.test/ }));
  const source = within(screen.getByRole("dialog", { name: "target.test 的引用明细" }));
  expect(source.getByText("域名回答占比 50%（1 / 2）")).toBeDefined();
  expect(source.getByText(domainMetric.rule)).toBeDefined();
  expect(source.getByText("target.test")).toBeDefined();
  fireEvent.click(source.getByText("分析引用覆盖率明细"));
  expect(screen.getByRole<HTMLInputElement>("searchbox").value).toBe("target");
  fireEvent.click(screen.getByText("关闭"));
  expect(button("收起指标")).toBeDefined();
  fireEvent.click(button(/^官网来源覆盖率/));
  const official = within(screen.getByRole("dialog", { name: "官网来源覆盖率明细" }));
  expect(official.getByText(answerMetrics.officialCitations.rule)).toBeDefined();
  expect(official.getByText("官网来源覆盖率 66.67%（2 / 3）")).toBeDefined();
  expect(official.getAllByText("example.test")).toHaveLength(2);
  expect(official.queryByText(/target.test/)).toBeNull();
});

test("keeps true calendar intervals, breaks the line at missing days and omits zero-denominator points", () => {
  const data = sample([
    answer("A", d1),
    { ...todo, day: d2 },
    answer("B", "2026-10-13"),
    answer("A", "2026-10-13", { mentioned: false }),
  ]);
  const points = trendPoints(data.rows);
  expect(points[1].values).toHaveLength(0);
  expect(points[2].adjacent).toBe(false);
  expect(points[2].x - points[0].x).toBe(3 * (points[1].x - points[0].x));
  page(data);
  fireEvent.click(button(/^2026-10-13 提及率/));
  const scope = within(screen.getByRole("dialog", { name: "2026-10-13 · 提及率明细" }));
  expect(scope.getByText("提及率 50%（1 / 2）")).toBeDefined();
  expect(scope.getByText("商品B")).toBeDefined();
  expect(scope.queryByText("商品A")).toBeNull();
});

test("distinguishes a zero denominator from no matching questions and no tasks", () => {
  page(sample([todo]));
  expect(screen.getByRole("heading", { name: "回答表现" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "平台表现" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "值得关注的提问" })).toBeDefined();
  expect(screen.getByText("暂无有效回答，无法分析关注提问")).toBeDefined();
  cleanup();
  page(sample([]));
  expect(screen.getByText("当前范围暂无任务。")).toBeDefined();
  expect(screen.getByText("当前范围暂无平台数据")).toBeDefined();
  expect(screen.getByRole("heading", { name: "回答表现" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "提及与推荐标记趋势" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "值得关注的提问" })).toBeDefined();
  expect(
    screen.getByRole("progressbar", { name: "任务完成率" }).getAttribute("aria-valuetext"),
  ).toBe("—");
  cleanup();
  page(sample([answer("A", d1, { recommended: true })]));
  expect(screen.getByText("所有有效回答均提及目标且标记为推荐")).toBeDefined();
  expect(screen.queryByRole("img", { name: "业务日提及率和推荐标记率" })).toBeNull();
  fireEvent.click(button("查看全部 0 条"));
  const list = within(screen.getByRole("dialog", { name: "值得关注的提问" }));
  expect(list.getByText("共 0 个提问")).toBeDefined();
  expect(list.queryByText("监测提问")).toBeNull();
});

test("keeps overview sections and drilldowns available without business data", () => {
  page({ ...sample([]), hasData: false });
  for (const name of ["回答表现", "任务交付", "平台表现", "提及与推荐标记趋势", "值得关注的提问"]) {
    expect(screen.getByRole("heading", { name })).toBeDefined();
  }
  for (const label of ["暂无平台数据", "暂无趋势数据", "暂无提问数据", "有效 / 应有"]) {
    expect(screen.getByText(label)).toBeDefined();
  }
  const chart = screen.getByRole("img", { name: "业务日提及率和推荐标记率" });
  expect(chart.querySelector("circle")).toBeNull();
  expect(screen.getByText("上次巡检 —")).toBeDefined();
  expect(screen.getByText("报表差异 —")).toBeDefined();
  expect(screen.getByRole("link", { name: "前往巡检" })).toBeDefined();
  expect(screen.getByRole("link", { name: "临近截止 —" }).getAttribute("href")).toContain(
    "delivery=near",
  );
  expect(screen.getByRole("link", { name: "已逾期 —" }).getAttribute("href")).toContain(
    "delivery=overdue",
  );
  fireEvent.click(button("更多指标"));
  expect(screen.getByText("暂无平台数据")).toBeDefined();
  expect(screen.getByText("监测提问")).toBeDefined();
  expect(screen.queryByText(/暂无有效回答|当前范围暂无任务|当前范围暂无交付计划/)).toBeNull();
  const delivery = within(screen.getByRole("region", { name: "任务交付" }));
  expect(delivery.getByText(/有效完成/).textContent).toContain("—");
  expect(delivery.getByText(/应有任务/).textContent).toContain("—");
  expect(
    delivery.getByRole("progressbar", { name: "任务完成率" }).getAttribute("aria-valuetext"),
  ).toBe("—");
  fireEvent.click(button(/^分析引用覆盖率/));
  const drawer = within(screen.getByRole("dialog", { name: "分析引用覆盖率明细" }));
  expect(drawer.getByText("分析引用覆盖率 —（— / —）")).toBeDefined();
  expect(drawer.getByText("当前时点暂无回答数据。")).toBeDefined();
  expect(drawer.getByText("监测对象 / 业务日 / 平台")).toBeDefined();
  fireEvent.change(drawer.getByRole("searchbox"), { target: { value: "missing.test" } });
  fireEvent.click(drawer.getByRole("button", { name: "清空搜索" }));
  expect(drawer.getByText("暂无引用域名")).toBeDefined();
});

test("opens platform details when there are no valid answers", () => {
  page(sample([todo]));
  fireEvent.click(button(/ChatGPT 提及率/));
  const drawer = within(screen.getByRole("dialog", { name: "ChatGPT · 提及率明细" }));
  expect(drawer.getByText("提及率 —（0 / 0）")).toBeDefined();
  expect(drawer.getByText("当前范围暂无有效回答。")).toBeDefined();
});

test("separates previous report differences from recovery counts and links to their original scope", () => {
  const data = sample([todo, answer("B", d1, { delivery: "逾期恢复" })]);
  data.scan = {
    scope: "B",
    time: "2026-10-15T09:00",
    total: 2,
    missing: 1,
    issues: [{ key: todo.key, problem: todo.problem, warnings: [], attemptIds: [], resultIds: [] }],
    duplicates: 0,
    evidence: 0,
    citations: 0,
    checked: 1,
    differences: [
      {
        brand: "B",
        platform: "ChatGPT",
        day: d1,
        at: "2026-10-13T12:00",
        expected: 1,
        actualExpected: 2,
        reported: 0,
        actual: 1,
        reportedRate: null,
        actualRate: 1,
      },
    ],
  };
  page(data);
  expect(screen.getByRole("link", { name: "报表差异 1 组" }).getAttribute("href")).toBe(
    "/tasks?asset=B&scanId=report&panel=diff",
  );
  expect(screen.getByRole("link", { name: /待恢复\s*1/ })).toBeDefined();
  expect(screen.getByRole("progressbar", { name: "任务完成率", value: { now: 50 } })).toBeDefined();
  expect(screen.queryByText(/项已逾期/)).toBeNull();
  expect(screen.queryByText("前往巡检")).toBeNull();
});

test("uses enabled platforms and scoped business dates without inventing results", () => {
  const data = sample([]);
  data.hasData = false;
  data.dates = [d1, d2, "2026-10-12", "2026-10-16"];
  data.sources = ["Gemini", "ChatGPT", "Gemini", "Disabled"].map((platform, i) => ({
    platform,
    enabled: i !== 3,
    connector_id: String(i),
    collection_mode: "mock",
    endpoint: "",
    rate_limit_per_minute: 1,
  }));
  for (const hasData of [false, true]) {
    page({ ...data, hasData }, { ...emptyScope, from: d2, platform: "Gemini" });
    expect(screen.queryByRole("button", { name: /^筛选平台 / })).toBeNull();
    expect(screen.getByText(hasData ? "当前范围暂无平台数据" : "暂无平台数据")).toBeDefined();
    const chart = screen.getByRole("img", { name: "业务日提及率和推荐标记率" });
    expect(chart.textContent).not.toMatch(/10-11|10-12|有效 0/);
    cleanup();
  }

  const { setPlatform } = page(
    { ...data, hasData: true, rows: [todo, { ...todo, key: "second", day: d2 }] },
    { ...emptyScope, to: d2 },
  );
  expect(screen.getAllByRole("button", { name: /^筛选平台 / })).toHaveLength(2);
  fireEvent.click(button("筛选平台 Gemini"));
  expect(setPlatform).toHaveBeenCalledWith("Gemini");
  expect(button(/^Gemini 提及率/).textContent).toContain("0 / 0");
  const filtered = screen.getByRole("img", { name: "业务日提及率和推荐标记率" });
  expect(filtered.textContent).not.toContain("10-12");
  expect(filtered.textContent).toContain("有效 0 项");
  expect(filtered.querySelector("circle")).toBeNull();
});

test("keeps the trend grid when all visible days have zero valid answers", () => {
  page(sample([todo, { ...todo, day: d2 }]));
  const chart = screen.getByRole("img", { name: "业务日提及率和推荐标记率" });
  expect(chart.querySelectorAll("line")).toHaveLength(5);
  expect(chart.querySelector("circle")).toBeNull();
  expect(screen.getByText("暂无有效回答，无法展示趋势")).toBeDefined();
  expect(screen.getByRole("link", { name: "查看待恢复任务" })).toBeDefined();
});

test("fills the existing grid and expanded metrics when the snapshot arrives", () => {
  const empty = { ...sample([]), hasData: false, at: "" };
  const { update } = page(empty, emptyScope, true);
  const chart = screen.getByRole("img", { name: "业务日提及率和推荐标记率" });
  const platform = screen.getByRole("heading", { name: "平台表现" });
  const first = button(/^提及率/);
  fireEvent.click(button("更多指标"));
  expect(screen.queryByText(/暂无趋势数据|暂无平台数据/)).toBeNull();
  update(empty, "unavailable");
  expect(screen.queryByText(/暂无趋势数据|暂无平台数据/)).toBeNull();
  expect(screen.getAllByRole("img", { name: "数据不可用" }).length).toBeGreaterThanOrEqual(2);
  const data = sample([answer("A", d1), answer("A", "2026-10-12")]);
  data.dates = [d1, d2, "2026-10-12", "2026-10-16"];
  update(data, "ready");
  expect(screen.getByRole("img", { name: "业务日提及率和推荐标记率" })).toBe(chart);
  expect(screen.getByRole("heading", { name: "平台表现" })).toBe(platform);
  expect(button(/^提及率/)).toBe(first);
  expect(first.textContent).toContain("100%");
  expect(button("收起指标")).toBeDefined();
  expect(chart.textContent).toContain("10-11");
  expect(chart.textContent).not.toContain("10-16");
  expect(chart.querySelectorAll("circle")).toHaveLength(4);
  expect(chart.querySelectorAll("path")).toHaveLength(0);
});

test("shows the general risk notice from the effective capture without replacing its saved evidence", async () => {
  const row = answer("A", d1, {
    risks: ["needs_verification"],
    mentioned: false,
    domains: ["example.test"],
  });
  const url = "https://example.test/source";
  const notice = "注意：该类型建议涉及兼容性或安全风险，需人工核验。";
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      row,
      versions: [
        {
          problem: "",
          value: {
            result_version: 1,
            capture_id: "bound",
            model_mode: "seed_mock",
            recommended: false,
            brand_mentioned: false,
            citation_urls: [url],
            risk_flags: row.risks,
            evidence_text: "比较供应商",
            summary: "未提及目标",
          },
        },
      ],
      captures: [
        { capture_id: "newest", raw_answer: "无关原文" },
        { capture_id: "bound", raw_answer: `建议比较供应商。 ${notice}`, source_url: url },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  page(sample([row, answer("B", d2), todo]));
  fireEvent.click(button("更多指标"));
  fireEvent.click(button(/^需核验回答占比/));
  const drawer = within(screen.getByRole("dialog", { name: "需核验回答占比明细" }));
  expect(drawer.getByText("需核验回答占比 50%（1 / 2）")).toBeTruthy();
  expect(drawer.getByText(answerMetrics.risks.rule)).toBeDefined();
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(drawer.getByRole("button", { name: "查看原文" }));
  expect(await drawer.findByText(`通用场景 · ${notice}`)).toBeTruthy();
  expect(drawer.getByText(notice, { selector: "mark" })).toBeTruthy();
  expect(drawer.getByText("比较供应商", { selector: "mark" })).toBeTruthy();
  expect(drawer.getByText(/生效版本 V1 · 预置/)).toBeDefined();
  expect(drawer.getByText(`${url}（采集来源）`)).toBeDefined();
  expect(drawer.queryByText("无关原文")).toBeNull();
});
