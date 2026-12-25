import type { components } from "@/shared/api/generated/schema";

type Schema = components["schemas"];
export type Snapshot = Schema["Snapshot"];
export type Row = Schema["TaskRow"];
export type Detail = Schema["Detail"];
export type Command = Schema["Command"];
export type Receipt = Schema["Receipt"];
export type Action = Command["action"];
export type ImportPreview = Schema["ImportPreview"];
export type Upload = Pick<ImportPreview, "revision" | "digest"> & { file: string; demo: boolean };
export type Submit = (
  action: Action,
  options?: {
    task?: string;
    capture?: string;
    analysisMode?: Exclude<Command["analysisMode"], "none">;
    at?: string;
    upload?: Upload;
  },
) => Promise<boolean>;
export type Scope = Pick<Command, "asset" | "platform" | "from" | "to">;
export const emptyScope: Scope = { asset: "", platform: "", from: "", to: "" };
export const pct = (n: number, d: number) => (d ? `${Number(((n * 100) / d).toFixed(2))}%` : "—");
export const stamp = (v?: string | null) => (v ? v.replace("T", " ").slice(0, 16) : "—");
export function stages(rows: Row[]) {
  return [
    rows.length,
    rows.filter((r) => r.attempts).length,
    ...(["executed", "collected", "analyzed", "effective"] as const).map(
      (k) => rows.filter((r) => r[k]).length,
    ),
  ];
}
export function deliveryTone(status: string) {
  return status === "按时交付"
    ? "green"
    : status === "已逾期"
      ? "red"
      : status === "未到交付日"
        ? ""
        : "yellow";
}
export const states: Record<string, string> = {
  none: "未执行",
  queued: "排队中",
  running: "执行中",
  completed: "已完成",
  analysis_failed: "分析失败",
  collection_failed: "采集失败",
  collecting: "补采中",
  parsing: "解析中",
  validating: "校验中",
  failed: "处理失败",
};
export const tasks = (s: Snapshot) => s.rows.filter((r) => r.problem);
export const assetName = (s: Snapshot, id: string) =>
  s.assets.find((a) => a.asset_id === id)?.asset_name ?? id;
export function byPlatform(s: Snapshot) {
  return [...new Set(s.rows.map((r) => r.platform))]
    .map((p) => {
      const rows = s.rows.filter((r) => r.platform === p);
      const valid = rows.filter((r) => r.effective);
      const mentions = valid.filter((r) => r.mentioned);
      return {
        p,
        rows,
        n: rows.length,
        d: valid.length,
        m: mentions.length,
        recs: valid.filter((r) => r.recommended).length,
        rate: valid.length ? mentions.length / valid.length : -1,
      };
    })
    .sort((a, b) => b.rate - a.rate);
}

export const answerMetrics = {
  mentions: { name: "提及率", rule: "提及目标的有效回答 ÷ 全部有效回答" },
  recommendations: { name: "推荐率", rule: "明确推荐目标的有效回答 ÷ 全部有效回答" },
  recommendationsAfterMention: {
    name: "提及后推荐率",
    rule: "同时提及并推荐的回答 ÷ 提及目标的有效回答",
  },
  citations: { name: "引用覆盖率", rule: "含合规引用的回答 ÷ 全部有效回答" },
  officialCitations: { name: "官网引用率", rule: "至少一次引用目标官方域名的回答 ÷ 全部有效回答" },
  risks: { name: "风险标记率", rule: "带有风险标记的回答 ÷ 全部有效回答" },
};

type AnswerMetric = {
  name: string;
  rule: string;
  rows: Row[];
  den: number;
  incomplete?: boolean;
};

export function metricRows(s: Snapshot, rows: Row[]): AnswerMetric[] {
  const valid = rows.filter((r) => r.effective);
  const mentions = valid.filter((r) => r.mentioned);
  const domains = new Map(
    s.assets.map((a) => [a.asset_id, URL.parse(a.official_domain)?.hostname ?? ""]),
  );
  return [
    {
      ...answerMetrics.mentions,
      rows: mentions,
      den: valid.length,
    },
    {
      ...answerMetrics.recommendations,
      rows: valid.filter((r) => r.recommended),
      den: valid.length,
    },
    {
      ...answerMetrics.recommendationsAfterMention,
      rows: mentions.filter((r) => r.recommended),
      den: mentions.length,
    },
    {
      ...answerMetrics.citations,
      rows: valid.filter((r) => r.domains.length),
      den: valid.length,
    },
    {
      ...answerMetrics.officialCitations,
      incomplete: valid.some((r) => !domains.get(r.asset)),
      rows: valid.filter((r) => r.domains.includes(domains.get(r.asset) ?? "")),
      den: valid.length,
    },
    {
      ...answerMetrics.risks,
      rows: valid.filter((r) => r.risks.length),
      den: valid.length,
    },
  ];
}
export async function getData<T>(params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api/workbench?${new URLSearchParams(params)}`, {
    cache: "no-store",
    signal,
  });
  if (!res.ok)
    throw new Error(
      res.status === 400
        ? "筛选条件不可用，请重置后重试。"
        : "无法读取工作台，请检查本地业务服务后重试。",
    );
  return await res.json();
}
