import { expect, test } from "vitest";
import { matches, validDetail } from "@/shared/api/validation";
import type { Detail } from "./model";
import { byPlatform, metricRows, pct, type Row, type Snapshot, stages, tasks } from "./model";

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
  risks: ["review"],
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
});

test("uses combined denominators, counts one cited answer per task, and separates recommendations from mentions", () => {
  const rows = snapshot.rows.map((r, i) => (i === 1 ? { ...r, recommended: true } : r));
  expect(metricRows(snapshot, rows).map((m) => [m.name, m.rows.length, m.den])).toEqual([
    ["提及率", 2, 3],
    ["推荐率", 2, 3],
    ["提及后推荐率", 1, 2],
    ["引用覆盖率", 2, 3],
    ["官网引用率", 1, 3],
    ["风险标记率", 1, 3],
  ]);
  expect(metricRows(snapshot, []).every((m) => m.den === 0 && m.rows.length === 0)).toBe(true);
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
  expect(validDetail({ ...detail, attempts: [{ ...attempt, task_key: other }] })).toBe(false);
  expect(validDetail({ ...detail, captures: [{ ...capture, task_key: other }] })).toBe(false);
  expect(
    validDetail({ ...detail, versions: [{ problem: "", value: { ...value, task_key: other } }] }),
  ).toBe(false);
  expect(
    validDetail({ ...detail, versions: [{ problem: "", value: { ...value, capture_id: "c2" } }] }),
  ).toBe(false);
});
