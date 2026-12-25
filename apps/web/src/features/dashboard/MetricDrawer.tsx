import { IconArrowLeft, IconChevronRight } from "@douyinfe/semi-icons";
import Progress from "@douyinfe/semi-ui/lib/es/progress";
import { useState } from "react";
import { assetName, metricRows, pct, type Row } from "@/features/workbench/model";
import { useWorkbench } from "@/features/workbench/WorkbenchProvider";
import { Button, SearchInput } from "@/shared/ui/Controls";
import { Dialog } from "@/shared/ui/Dialog";
import { Callout, EmptyState } from "@/shared/ui/Feedback";
import { GridHeader } from "@/shared/ui/GridHeader";
import { Pagination, PaginationPlaceholder } from "@/shared/ui/Pagination";
import { ReadPlaceholder } from "@/shared/ui/skeleton";
import { AnswerText } from "./AnswerText";
import "./details.css";

export type Selection = { index: number; platform?: string; day?: string };
export type Drill = (selection: Selection) => void;

export function citationSources(rows: Row[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const domain of new Set(row.domains)) {
      counts.set(domain, (counts.get(domain) ?? 0) + 1);
    }
  }
  return [...counts].sort(([a, n], [b, m]) => m - n || a.localeCompare(b));
}

function Sources({
  rows,
  select,
  query,
  search,
}: {
  rows: Row[];
  select: (domain: string) => void;
  query: string;
  search: (query: string) => void;
}) {
  const { readState = "ready" } = useWorkbench();
  const matches = citationSources(rows).filter(([name]) =>
    name.includes(query.trim().toLowerCase()),
  );
  const line = ([name, n]: [string, number]) => (
    <Button className="domainLine" key={name} onClick={() => select(name)}>
      <span>{name}</span>
      <span className="domainShare" aria-hidden="true">
        <Progress percent={(100 * n) / rows.length} stroke="var(--plot)" motion={false} />
      </span>
      <b>{pct(n, rows.length)}</b>
      <small>{n} 条</small>
    </Button>
  );
  return (
    <>
      <section className="domainPanel">
        <div className="panelHead">
          <h2>引用来源</h2>
        </div>
        <small>
          同一回答引用同一域名只计一次。占比以含引用的有效回答数为分母，各域名占比之和可能超过
          100%。
        </small>
        <SearchInput
          aria-label="搜索引用域名"
          placeholder="搜索引用域名"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <GridHeader className="domainHeading" columns={["引用域名", "回答占比", "回答数"]} />
        {matches.length > 10 ? (
          <Pagination key={query} items={matches}>
            {line}
          </Pagination>
        ) : (
          matches.map(line)
        )}
        {!matches.length && (
          <div role="status" className="domainEmpty">
            {readState !== "ready" ? (
              <ReadPlaceholder state={readState} />
            ) : query.trim() ? (
              "未找到匹配域名"
            ) : (
              "暂无引用域名"
            )}
            {query.trim() && (
              <Button variant="link" onClick={() => search("")}>
                清空搜索
              </Button>
            )}
          </div>
        )}
      </section>
      <h3>含引用的回答</h3>
    </>
  );
}

function reason(r: Row, index: number) {
  if (index === 5)
    return r.risks.map((risk) => (risk === "needs_verification" ? "需人工核验" : risk)).join("、");
  if (index === 3 || index === 4) return r.domains.join("、");
  return `${r.mentioned ? "已提及" : "未提及"}，${r.recommended ? "已推荐" : "未推荐"}`;
}

function Answers({ rows, index, empty }: { rows: Row[]; index: number; empty: string }) {
  const { snapshot: s, readState = "ready" } = useWorkbench();
  const [expanded, open] = useState("");
  if (!rows.length)
    return (
      <>
        {readState === "ready" ? (
          <EmptyState>{empty}</EmptyState>
        ) : (
          <ReadPlaceholder state={readState} />
        )}
        <PaginationPlaceholder missing={!s.hasData} />
      </>
    );
  return (
    <Pagination items={rows}>
      {(row) => {
        const visible = expanded === row.key;
        return (
          <div className="metricAnswer" key={row.key}>
            <div className="riskRow">
              <div>
                <b>{assetName(s, row.asset)}</b>
                <small>
                  {row.day} · {row.platform} · {row.asset}
                </small>
              </div>
              <span>{reason(row, index)}</span>
              <Button
                variant="link"
                aria-expanded={visible}
                onClick={() => open(visible ? "" : row.key)}
              >
                {visible ? "收起原文" : "查看原文"}
                <IconChevronRight aria-hidden="true" />
              </Button>
            </div>
            {visible && <AnswerText row={row} />}
          </div>
        );
      }}
    </Pagination>
  );
}

export function MetricDrawer({ selection, close }: { selection: Selection; close: () => void }) {
  const { snapshot: s, scope: filters } = useWorkbench();
  const [query, search] = useState("");
  const [domain, select] = useState("");
  const { index, platform, day } = selection;
  const scope = s.rows.filter(
    (r) => (!day || r.day === day) && (!platform || r.platform === platform),
  );
  const metric = metricRows(s, scope)[index];
  const rows = domain ? metric.rows.filter((r) => r.domains.includes(domain)) : metric.rows;
  const den = domain ? metric.rows.length : metric.den;
  const name = domain ? "域名回答占比" : metric.name;
  const empty = !s.hasData
    ? "当前时点暂无回答数据。"
    : !scope.length
      ? "当前范围暂无任务。"
      : !scope.some((row) => row.effective)
        ? "当前范围暂无有效回答。"
        : !den && index === 2
          ? "当前范围暂无提及目标的回答。"
          : "当前范围没有命中该指标的回答。";
  const period =
    filters.from || filters.to
      ? [filters.from || s.dates[0] || "不限", filters.to || s.dates.at(-1) || "不限"].join(" 至 ")
      : "全部业务日";
  const context = [platform, day, domain ? `${domain} 的引用明细` : `${name}明细`]
    .filter(Boolean)
    .join(" · ");
  return (
    <Dialog key={context} kind="drawer metricDrawer" title={context} close={close}>
      <div className="drawerScroll">
        <small className="metricScope">
          {assetName(s, filters.asset) || "全部监测对象"} ·{" "}
          {platform || filters.platform || "全部平台"} · {day || period}
        </small>
        <Callout tone={index === 5 ? "warning" : "info"}>
          <div>
            <b>
              {name}{" "}
              {!s.hasData
                ? "—（— / —）"
                : metric.incomplete
                  ? "配置不全"
                  : `${pct(rows.length, den)}（${rows.length} / ${den}）`}
            </b>
            <div>{domain ? "引用该域名的回答数 ÷ 含引用的有效回答数" : metric.rule}</div>
          </div>
        </Callout>
        {index === 3 && !domain && (
          <Sources rows={rows} select={select} query={query} search={search} />
        )}
        <GridHeader
          className="answerHeadingRow"
          columns={[
            "监测对象 / 业务日 / 平台",
            index === 5 ? "风险标记" : index === 3 || index === 4 ? "引用域名" : "回答表现",
            "原文",
          ]}
        />
        {metric.incomplete ? (
          <EmptyState>缺少官方域名，无法核对官网引用。</EmptyState>
        ) : (
          <Answers rows={rows} index={index} empty={empty} />
        )}
      </div>
      <div className="foot">
        {domain ? (
          <Button variant="link" onClick={() => select("")}>
            <IconArrowLeft aria-hidden="true" />
            引用覆盖率明细
          </Button>
        ) : (
          <small>{index === 5 ? "风险标记需结合原文复核。" : "仅统计当前范围的有效回答。"}</small>
        )}
        <Button variant="default" onClick={close}>
          关闭
        </Button>
      </div>
    </Dialog>
  );
}
