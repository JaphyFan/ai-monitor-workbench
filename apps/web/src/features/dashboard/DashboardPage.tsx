"use client";

import {
  IconAlertCircle,
  IconChevronDown,
  IconChevronRight,
  IconClockStroked,
} from "@douyinfe/semi-icons";
import Progress from "@douyinfe/semi-ui/lib/es/progress";
import Link from "next/link";
import { useState } from "react";
import { Platform } from "@/features/workbench/Common";
import { byPlatform, metricRows, pct, recovering, stamp, tasks } from "@/features/workbench/model";
import { useWorkbench } from "@/features/workbench/WorkbenchProvider";
import { Button } from "@/shared/ui/Controls";
import { DataPlaceholder } from "@/shared/ui/Feedback";
import { GridHeader } from "@/shared/ui/GridHeader";
import { ReadPlaceholder } from "@/shared/ui/skeleton";
import { type Drill, MetricDrawer, type Selection } from "./MetricDrawer";
import { Questions } from "./Questions";
import { Trend } from "./Trend";
import "./dashboard.css";

function Delivery({ done }: { done: number }) {
  const { snapshot: s, scope, tasksHref } = useWorkbench();
  const todo = tasks(s);
  const running = s.rows.filter(recovering).length;
  const near = todo.filter((r) => r.delivery === "临近截止");
  const overdue = todo.filter((r) => r.delivery === "已逾期").length;
  const total = s.rows.length;
  const product = s.assets.some((a) => a.asset_id === scope.asset && a.brand_id !== a.asset_id);
  return (
    <section className="deliverySummary" aria-label="任务交付">
      <div className="panelHead">
        <h2>任务交付</h2>
        <span className="completed">
          有效完成 <b>{s.hasData ? done : "—"}</b>
        </span>
      </div>
      <div className="completion">
        <strong className={!total ? "missingValue" : undefined}>{pct(done, total)}</strong>
        <span>完成率</span>
      </div>
      <Progress
        aria-label="任务完成率"
        percent={total ? (100 * done) / total : 0}
        aria-valuetext={pct(done, total)}
        size="large"
        motion={false}
      />
      <div className="deliveryCounts">
        <Link href={tasksHref()}>
          应有任务 <b>{s.hasData ? total : "—"}</b>
          <IconChevronRight aria-hidden="true" />
        </Link>
        <Link href={tasksHref("recovery")}>
          待恢复 <b>{s.hasData ? todo.length : "—"}</b>
          <IconChevronRight aria-hidden="true" />
        </Link>
      </div>
      <div className="exceptionBar">
        {s.hasData && running > 0 && <span>恢复中 {running} 项</span>}
        {(!s.hasData || near.length > 0) && (
          <Link className={s.hasData ? "urgent" : "soft"} href={tasksHref("near")}>
            <IconClockStroked aria-hidden="true" />
            <b>{s.hasData ? `${near.length} 项临近截止` : "临近截止 —"}</b>
            {s.hasData && stamp(near[0].due).slice(5)}
            <IconChevronRight aria-hidden="true" />
          </Link>
        )}
        {(!s.hasData || overdue > 0) && (
          <Link className={s.hasData ? "late" : "soft"} href={tasksHref("overdue")}>
            <IconAlertCircle aria-hidden="true" />
            <b>{s.hasData ? `${overdue} 项已逾期` : "已逾期 —"}</b>
            <IconChevronRight aria-hidden="true" />
          </Link>
        )}
        {s.hasData && !running && !near.length && !overdue && (
          <small>{total ? "待恢复任务中暂无临期或逾期项" : "当前范围暂无交付计划"}</small>
        )}
      </div>
      <div className="scanStatus">
        {s.scan && <span>上次巡检 {stamp(s.scan.time).slice(5)}</span>}
        {product ? (
          "单品无独立报表快照"
        ) : s.scan ? (
          s.scan.checked ? (
            <Link className="link" href={tasksHref("differences")}>
              报表差异 {s.scan.differences.length} 组<IconChevronRight aria-hidden="true" />
            </Link>
          ) : (
            "暂无报表快照"
          )
        ) : (
          <>
            {s.hasData ? (
              "当前时点尚未巡检"
            ) : (
              <>
                <span>上次巡检 —</span>
                <span>报表差异 —</span>
              </>
            )}
            <Link className="link" href={tasksHref()}>
              前往巡检
              <IconChevronRight aria-hidden="true" />
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

function Platforms({
  expanded,
  drill,
  metrics,
}: {
  expanded: boolean;
  drill: Drill;
  metrics: ReturnType<typeof metricRows>;
}) {
  const { snapshot: s, setPlatform, scope, readState = "ready" } = useWorkbench();
  const platforms = byPlatform(s);
  // Configuration supplies labels only. Counts always come from the scoped task rows.
  const represented = new Set(platforms.map(({ p }) => p));
  for (const { enabled, platform } of s.rows.length ? s.sources : []) {
    if (!enabled || represented.has(platform) || (scope.platform && scope.platform !== platform))
      continue;
    platforms.push({ p: platform, rows: [], n: 0, d: 0, m: 0, recs: 0, rate: -1 });
    represented.add(platform);
  }
  const ratio = (count: number, base: number) => (s.hasData ? `${count} / ${base}` : "— / —");
  const rowClass = expanded ? "comparisonRow" : "barRow";
  return (
    <section className={expanded ? "compareTable" : "comparison"}>
      <div className="panelHead">
        <h2>平台表现</h2>
        <small>按{metrics[0].name}降序</small>
      </div>
      <div className="barList">
        <GridHeader
          className={rowClass}
          columns={[
            "平台",
            "有效 / 应有",
            ...(expanded ? metrics : metrics.slice(0, 2)).map((m) => m.name),
          ]}
        />
        {platforms.map(({ p, rows, n, d, m, recs }) => (
          <div className={rowClass} data-missing={!d || undefined} key={p}>
            <Button variant="link" aria-label={`筛选平台 ${p}`} onClick={() => setPlatform(p)}>
              <Platform name={p} />
            </Button>
            <span>
              {expanded && <small className="mobileMetric">有效 / 应有</small>}
              {s.hasData ? d : "—"} <em>/ {s.hasData ? n : "—"}</em>
            </span>
            {expanded ? (
              metricRows(s, rows).map((metric, index) => (
                <Button
                  key={metric.name}
                  disabled={metric.incomplete}
                  onClick={() => drill({ index, platform: p })}
                >
                  <span className="sr-only">
                    {p} {metric.name}
                  </span>
                  <small aria-hidden="true" className="mobileMetric">
                    {metric.name}
                  </small>
                  <b>{metric.incomplete ? "配置不全" : pct(metric.rows.length, metric.den)}</b>
                  {!metric.incomplete && <small>{ratio(metric.rows.length, metric.den)}</small>}
                </Button>
              ))
            ) : (
              <>
                <Button className="rate" onClick={() => drill({ index: 0, platform: p })}>
                  <span className="sr-only">
                    {p} {metrics[0].name}
                  </span>
                  <span className="track" aria-hidden="true">
                    <Progress
                      percent={d ? (100 * m) / d : 0}
                      size="large"
                      stroke="var(--plot)"
                      motion={false}
                    />
                  </span>
                  <span className="rateValue">
                    <b>{pct(m, d)}</b>
                    <em>{ratio(m, d)}</em>
                  </span>
                </Button>
                <Button className="recScore" onClick={() => drill({ index: 1, platform: p })}>
                  <span className="sr-only">
                    {p} {metrics[1].name}
                  </span>
                  <b>{pct(recs, d)}</b>
                  <em>{ratio(recs, d)}</em>
                </Button>
              </>
            )}
          </div>
        ))}
        {!platforms.length && (
          <div className="platformEmpty">
            {readState !== "ready" ? (
              <ReadPlaceholder state={readState} />
            ) : (
              <DataPlaceholder kind="platform">
                {s.hasData ? "当前范围暂无平台数据" : "暂无平台数据"}
              </DataPlaceholder>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function DashboardPage() {
  const { snapshot: s, tasksHref } = useWorkbench();
  const [expanded, expand] = useState(false);
  const [selection, drill] = useState<Selection | null>(null);
  const metrics = metricRows(s, s.rows);
  const done = metrics[0].den;
  const single = new Set(s.rows.map((r) => r.day)).size === 1;
  const comparison = <Platforms expanded={expanded} drill={drill} metrics={metrics} />;
  const sideBySide = !single && !expanded;
  return (
    <>
      <div className="overviewGrid">
        <section className="performance">
          <div className="reportHead">
            <h2>回答表现</h2>
            <small>
              {!s.hasData
                ? "有效回答 —"
                : done
                  ? `${single ? "单个业务日 · " : ""}基于 ${done} 条有效回答`
                  : "暂无有效回答"}
            </small>
            <Button variant="link" aria-expanded={expanded} onClick={() => expand(!expanded)}>
              {expanded ? "收起指标" : "更多指标"}
              <IconChevronDown aria-hidden="true" />
            </Button>
          </div>
          <div className="scoreBand">
            {metrics.slice(0, expanded ? 6 : 3).map((m, index) => (
              <Button
                key={m.name}
                className="score"
                disabled={m.incomplete}
                onClick={() => drill({ index })}
              >
                <span>
                  {m.name}
                  {!m.incomplete && <IconChevronRight aria-hidden="true" />}
                </span>
                <strong className={!m.den ? "missingValue" : undefined}>
                  {m.incomplete ? "配置不全" : pct(m.rows.length, m.den)}
                </strong>
                <small>
                  {!s.hasData
                    ? index === 2
                      ? "— / — 条提及回答"
                      : "— / —"
                    : m.incomplete
                      ? "缺少官方域名"
                      : !m.den
                        ? index === 2 && done
                          ? "暂无提及回答"
                          : "暂无有效回答"
                        : `${m.rows.length} / ${m.den}${index === 2 ? " 条提及回答" : ""}`}
                </small>
              </Button>
            ))}
          </div>
          {single && !done && (
            <p className="soft">
              当前任务还没有通过校验的结果。
              {tasks(s).length > 0 && (
                <Link className="link" href={tasksHref("recovery")}>
                  查看待恢复任务
                </Link>
              )}
            </p>
          )}
          {!single && <Trend rows={s.rows} drill={drill} />}
          {single && !expanded && comparison}
        </section>
        <Delivery done={done} />
      </div>
      <div className={sideBySide ? "report paired" : "report"}>
        {(!single || expanded) && comparison}
        <Questions compact={sideBySide} />
      </div>
      {selection && <MetricDrawer selection={selection} close={() => drill(null)} />}
    </>
  );
}
