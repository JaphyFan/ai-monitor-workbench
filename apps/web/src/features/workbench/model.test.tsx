import { expect, test } from "vitest";
import { matches, validDetail } from "@/shared/api/validation";
import type { Detail } from "./model";
import {
  byPlatform,
  formatRate,
  metricRows,
  pct,
  type Row,
  type Snapshot,
  stages,
  tasks,
} from "./model";

const base: Row = {
  key: "B001|ChatGPT|2026-10-10",
  asset: "B001",
  brand: "B001",
  platform: "ChatGPT",
  day: "2026-10-10",
  due: "2026-10-12T12:00",
  first: "2026-10-11T09:00",
  delivery: "按时交付",
  problem: "",
  action: "parse",
  state: "completed",
  capture: "c1",
  attempts: 2,
  version: 2,
  executed: true,
  collected: true,
  analyzed: true,
  effective: true,
  mentioned: true,
  recommended: true,
  past: true,
  busy: false,
  readOnly: false,
  domains: ["example.test", "other.test"],
  risks: ["needs_verification"],
  warnings: ["证据不符"],
};
const snapshot: Snapshot = {
  hasData: true,
  busy: false,
  revision: 1,
  planned: 4,
  attempts: 4,
  captures: 3,
  analyses: 3,
  reports: 0,
  fixtures: 0,
  at: "2026-10-15T09:00",
  moments: [],
  dates: [],
  sources: [],
  intents: [],
  scan: null,
  assets: [
    {
      asset_id: "B001",
      brand_id: "B001",
      brand_name: "示例",
      asset_name: "示例",
      official_domain: "https://example.test",
      tenant_id: "T1",
      active: true,
    },
  ],
  rows: [
    base,
    {
      ...base,
      key: "B001|ChatGPT|2026-10-11",
      day: "2026-10-11",
      attempts: 1,
      mentioned: false,
      recommended: false,
      risks: [],
      domains: [],
    },
    {
      ...base,
      key: "B001|Gemini|2026-10-10",
      platform: "Gemini",
      recommended: false,
      risks: [],
      domains: ["other.test"],
    },
    {
      ...base,
      key: "B001|Perplexity|2026-10-10",
      platform: "Perplexity",
      state: "none",
      action: "collect",
      attempts: 0,
      executed: false,
      collected: false,
      analyzed: false,
      effective: false,
      problem: "任务缺失",
      mentioned: false,
      recommended: false,
      domains: [],
      risks: [],
    },
  ],
};

test("counts tasks once across dates, including zero attempts and platforms without usable results", () => {
  expect(stages(snapshot.rows)).toEqual([4, 3, 3, 3, 3, 3]);
  expect(tasks(snapshot).map((r) => r.problem)).toEqual(["任务缺失"]);
  expect(byPlatform(snapshot).map(({ p, d, m, n }) => [p, d, m, n])).toEqual([
    ["Gemini", 1, 1, 1],
    ["ChatGPT", 2, 1, 2],
    ["Perplexity", 0, 0, 1],
  ]);
  expect(pct(0, 0)).toBe("—");
  expect(pct(0, 1)).toBe("0%");
  expect(pct(2, 3)).toBe("66.67%");
  expect(formatRate(null)).toBe("—");
  expect(formatRate(0.67285)).toBe("67.29%");
  expect(pct(13457, 20000)).toBe("67.29%");
});

test("uses combined denominators, counts one cited answer per task, and separates recommendations from mentions", () => {
  const rows = snapshot.rows.map((r, i) => (i === 1 ? { ...r, recommended: true } : r));
  expect(metricRows(snapshot, rows).map((m) => [m.name, m.rows.length, m.den])).toEqual([
    ["提及率", 2, 3],
    ["推荐标记率", 2, 3],
    ["提及后推荐标记率", 1, 2],
    ["分析引用覆盖率", 2, 3],
    ["官网来源覆盖率", 1, 3],
    ["需核验回答占比", 1, 3],
  ]);
  expect(metricRows(snapshot, []).every((m) => m.den === 0 && m.rows.length === 0)).toBe(true);
});

test("counts a decision warning once, independently of mention, recommendation and review", () => {
  const general = { ...base, mentioned: false, recommended: false };
  const rows = [
    general,
    { ...base, key: "second", risks: ["review_required"] },
    { ...base, key: "third", risks: ["unrecognized"] },
    { ...base, key: "pending", effective: false, risks: ["review_required", "needs_verification"] },
  ];
  expect(metricRows(snapshot, rows)[5]).toMatchObject({ den: 3, rows: [general] });
});

test("matches the exact official host of each task even without mention and excludes ineffective citations", () => {
  const official = { ...base, mentioned: false, domains: ["example.test", "example.test"] };
  const product = { ...base, key: "product", asset: "P001", domains: ["example.test"] };
  const rows = [
    official,
    product,
    { ...base, key: "subdomain", domains: ["support.example.test"] },
    { ...base, key: "pending", effective: false },
    { ...base, key: "none", domains: [] },
  ];
  const assets = [
    ...snapshot.assets,
    { ...snapshot.assets[0], asset_id: "P001", official_domain: "https://product.test" },
  ];
  const metrics = metricRows({ ...snapshot, assets }, rows);
  expect(metrics[3]).toMatchObject({ den: 4, rows: rows.slice(0, 3) });
  expect(metrics[4]).toMatchObject({ den: 4, rows: [official], incomplete: false });
  expect(metricRows(snapshot, rows)[4].incomplete).toBe(true);
  expect(metricRows(snapshot, [{ ...product, effective: false }])[4].incomplete).toBe(false);
});

test("matches bare and URL official domains by exact hostname, never by suffix or credentials", () => {
  const official = (official_domain: string) =>
    metricRows({ ...snapshot, assets: [{ ...snapshot.assets[0], official_domain }] }, [base])[4];
  expect(official("EXAMPLE.test")).toMatchObject({ rows: [base], incomplete: false });
  expect(official("https://Example.test/path").rows).toEqual([base]);
  expect(official("www.example.test").rows).toEqual([]);
  expect(official("https://user@example.test").incomplete).toBe(true);
  expect(official("").incomplete).toBe(true);
});

test("detail must bind attempts, captures and analysis versions to the same task", () => {
  const capture: Detail["captures"][number] = {
    capture_id: "c1",
    task_key: base.key,
    asset_id: base.asset,
    platform: base.platform,
    business_date: base.day,
    intent_id: "I001",
    question: "离线提问",
    raw_answer: "示例回答",
    source_url: "https://example.test/1",
    captured_at: "2026-10-10T08:00",
    http_status: 200,
    payload_valid: true,
  };
  const value: Detail["versions"][number]["value"] = {
    result_id: "r1",
    task_key: base.key,
    capture_id: capture.capture_id,
    model_mode: "mock",
    summary: "提及示例",
    analyzed_at: base.first,
    evidence_text: "示例",
    brand_mentioned: true,
    recommended: true,
    citation_urls: [capture.source_url],
    risk_flags: [],
    result_version: 1,
  };
  const attempt: Detail["attempts"][number] = {
    attempt_id: "a1",
    attempt_code: "ATT-0001-01",
    task_key: base.key,
    attempt_no: 1,
    state: "completed",
    queued_at: "2026-10-11T08:00",
    finished_at: base.first,
    error_code: "",
    action: "parse",
    before_state: "",
    after_state: "有效完成",
    capture_id: capture.capture_id,
    result_version: 1,
  };
  const detail: Detail = {
    row: { ...base, version: 1, attempts: 1 },
    attempts: [attempt],
    captures: [capture],
    versions: [{ value, problem: "" }],
    liveOptions: [{ captureId: capture.capture_id, allowed: true, reason: "" }],
    invocations: [{ attemptId: attempt.attempt_id, mode: "mock", model: null, durationMs: 0 }],
  };
  const other = "B001|ChatGPT|2026-10-11";
  expect(validDetail(detail)).toBe(true);
  expect(matches("Detail", detail)).toBe(true);
  const option = detail.liveOptions[0];
  const call = detail.invocations[0];
  expect(matches("Detail", { ...detail, liveOptions: undefined })).toBe(false);
  expect(matches("Detail", { ...detail, invocations: [{ ...call, durationMs: -1 }] })).toBe(false);
  expect(matches("Detail", { ...detail, invocations: [{ ...call, apiKey: "hidden" }] })).toBe(
    false,
  );
  expect(validDetail({ ...detail, liveOptions: [] })).toBe(false);
  expect(validDetail({ ...detail, liveOptions: [{ ...option, captureId: "other" }] })).toBe(false);
  expect(validDetail({ ...detail, liveOptions: [{ ...option, allowed: false }] })).toBe(false);
  expect(validDetail({ ...detail, liveOptions: [{ ...option, reason: "已关闭" }] })).toBe(false);
  expect(validDetail({ ...detail, invocations: [] })).toBe(true);
  expect(validDetail({ ...detail, invocations: [call, call] })).toBe(false);
  expect(validDetail({ ...detail, invocations: [{ ...call, attemptId: "other" }] })).toBe(false);
  expect(validDetail({ ...detail, invocations: [{ ...call, mode: "live" }] })).toBe(false);
  expect(
    validDetail({
      ...detail,
      attempts: [{ ...attempt, state: "failed", result_version: null }],
      invocations: [{ ...call, mode: "live" }],
    }),
  ).toBe(true);
  expect(validDetail({ ...detail, attempts: [{ ...attempt, attempt_code: "ATT-0001-02" }] })).toBe(
    false,
  );
  expect(validDetail({ ...detail, attempts: [{ ...attempt, task_key: other }] })).toBe(false);
  expect(validDetail({ ...detail, captures: [{ ...capture, task_key: other }] })).toBe(false);
  expect(
    validDetail({ ...detail, versions: [{ problem: "", value: { ...value, task_key: other } }] }),
  ).toBe(false);
  expect(
    validDetail({ ...detail, versions: [{ problem: "", value: { ...value, capture_id: "c2" } }] }),
  ).toBe(false);
});
