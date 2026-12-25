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
const percentage = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });
export const formatRate = (rate: number | null) => (rate === null ? "—" : percentage.format(rate));
export const pct = (n: number, d: number) => formatRate(d ? n / d : null);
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
export const recovering = (r: Row) => r.problem === "恢复中";
export const tasks = (s: Snapshot) => s.rows.filter((r) => r.problem && !recovering(r));
export const assetName = (s: Snapshot, id: string) =>
  s.assets.find((a) => a.asset_id === id)?.asset_name ?? id;

// The same effective answers feed cards, platform comparisons, daily points and drilldowns.
export function answerGroups(rows: Row[]) {
  const valid = rows.filter((r) => r.effective);
  return {
    valid,
    mentions: valid.filter((r) => r.mentioned),
    recommendations: valid.filter((r) => r.recommended),
  };
}

export function byPlatform(s: Snapshot) {
  return [...Map.groupBy(s.rows, (r) => r.platform)]
    .map(([p, rows]) => {
      const { valid, mentions, recommendations } = answerGroups(rows);
      return {
        p,
        rows,
        n: rows.length,
        d: valid.length,
        m: mentions.length,
        recs: recommendations.length,
        rate: valid.length ? mentions.length / valid.length : -1,
      };
    })
    .sort((a, b) => b.rate - a.rate);
}

export const answerMetrics = {
  mentions: { name: "提及率", rule: "提及目标的有效回答数 ÷ 全部有效回答数" },
  recommendations: {
    name: "推荐标记率",
    rule: "生效分析标记为推荐的回答数 ÷ 全部有效回答数。标记不一定代表原文明示推荐。",
  },
  recommendationsAfterMention: {
    name: "提及后推荐标记率",
    rule: "同时提及目标且标记为推荐的有效回答数 ÷ 提及目标的有效回答数",
  },
  citations: {
    name: "分析引用覆盖率",
    rule: "生效分析含至少一条合规引用的回答数 ÷ 全部有效回答数。引用可来自采集地址，原文未必包含该链接。",
  },
  officialCitations: {
    name: "官网来源覆盖率",
    rule: "分析引用含目标官网来源的有效回答数 ÷ 全部有效回答数。按任务目标的官网主机名精确匹配，无需提及目标或在正文中列出链接。",
  },
  risks: {
    name: "需核验回答占比",
    rule: "生效分析标记为需人工核验的回答数 ÷ 全部有效回答数。按整条回答统计，提示可能涉及通用场景或其他对象，不代表产品有缺陷。",
  },
};

export const domainMetric = {
  name: "域名回答占比",
  rule: "分析引用含该域名的有效回答数 ÷ 含分析引用的有效回答数。同一域名每条回答只计一次，多个域名的占比之和可能超过 100%。",
};

export const questionMetrics = ["有效回答", "未提及", "提及未标记推荐"];
export const questionRanking = `按「${questionMetrics[1]}」与「${questionMetrics[2]}」的合计次数降序排列`;
export const questionCaution = "未标记推荐不代表负面评价，请结合提问意图判断。";

type AnswerMetric = {
  name: string;
  rule: string;
  rows: Row[];
  den: number;
  incomplete?: boolean;
};

export function officialHosts(s: Snapshot) {
  return new Map(
    s.assets.map(({ asset_id, official_domain }) => {
      const value = official_domain.trim();
      const url = URL.parse(value.includes("://") ? value : `https://${value}`);
      const valid =
        url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
      return [asset_id, valid ? url.hostname : ""];
    }),
  );
}

export function metricRows(s: Snapshot, rows: Row[]): AnswerMetric[] {
  const { valid, mentions, recommendations } = answerGroups(rows);
  const domains = officialHosts(s);
  return [
    {
      ...answerMetrics.mentions,
      rows: mentions,
      den: valid.length,
    },
    {
      ...answerMetrics.recommendations,
      rows: recommendations,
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
      rows: valid.filter((r) => r.risks.includes("needs_verification")),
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
