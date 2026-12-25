"use client";

import {
  IconCheckCircleStroked,
  IconChevronDown,
  IconChevronRight,
  IconHistory,
} from "@douyinfe/semi-icons";
import SemiButton from "@douyinfe/semi-ui/lib/es/button";
import ButtonGroup from "@douyinfe/semi-ui/lib/es/button/buttonGroup";
import Progress from "@douyinfe/semi-ui/lib/es/progress";
import Table from "@douyinfe/semi-ui/lib/es/table";
import { useEffect, useRef, useState } from "react";
import { Platform } from "@/features/workbench/Common";
import {
  assetName,
  deliveryTone,
  getData,
  pct,
  type Row,
  recovering,
  type Snapshot,
  stages,
  stamp,
  states,
  tasks,
} from "@/features/workbench/model";
import { useWorkbench } from "@/features/workbench/WorkbenchProvider";
import type { components } from "@/shared/api/generated/schema";
import { Badge, Button, SearchInput, Select } from "@/shared/ui/Controls";
import { Dialog } from "@/shared/ui/Dialog";
import { DataPlaceholder } from "@/shared/ui/Feedback";
import { GridHeader } from "@/shared/ui/GridHeader";
import { Pagination, PaginationPlaceholder } from "@/shared/ui/Pagination";
import { ReadPlaceholder } from "@/shared/ui/skeleton";
import { ReportRows } from "./ReportRows";
import { TaskDetail } from "./TaskDetail";
import "./tasks.css";

function warningLabel(warning: string) {
  return warning === "缺少离线补采样本" ? "缺少补采数据" : warning;
}

type View = "全部" | "待恢复" | "历史异常";
const conditions = {
  当前问题: (r: Row) => (r.problem ? [r.problem] : []),
  历史告警: (r: Row) => [...new Set(r.warnings)],
  交付状态: (r: Row) => [r.delivery],
};
type Condition = { group: keyof typeof conditions; name: string };
type Filters = { view: View; condition?: Condition; query: string };
type Filter = (view: View, condition?: Condition) => void;

function counts(rows: Row[], group: Condition["group"]) {
  const totals = new Map<string, number>();
  for (const r of rows)
    for (const name of conditions[group](r)) totals.set(name, (totals.get(name) ?? 0) + 1);
  return totals;
}

const stageNames = ["应有", "已调度", "已执行", "已采集", "已分析", "有效完成"];
const causeOrder = [
  "任务缺失",
  "采集失败",
  "分析失败",
  "排队超时",
  "执行卡住",
  "缺少结果",
  "引用不匹配",
  "恢复中",
];

function TaskSummary({
  rows,
  recovery,
  hasData,
  filter,
}: {
  rows: Row[];
  recovery: Row[];
  hasData: boolean;
  filter: Filter;
}) {
  const values = stages(rows);
  const total = rows.length;
  const causes = counts(rows, "当前问题");
  return (
    <div className="metrics taskSummary">
      <section className="delivery">
        <div className="panelHead">
          <h2>任务交付进度</h2>
          <span>
            完成率 <b>{pct(values[5], total)}</b>
          </span>
        </div>
        <div className="stages" data-missing={!hasData}>
          {stageNames.map((name, i) => (
            <div key={name}>
              <small>{name}</small>
              <b>{hasData ? values[i] : "—"}</b>
              <Progress
                aria-label={`${name}占比`}
                percent={total ? (100 * values[i]) / total : 0}
                aria-valuetext={pct(values[i], total)}
                stroke={
                  i === 5 ? "var(--semi-color-primary)" : "var(--semi-color-primary-light-active)"
                }
                size="large"
                motion={false}
              />
            </div>
          ))}
        </div>
      </section>
      <section>
        <div className="panelHead">
          <h2>当前问题</h2>
          <Button variant="link" onClick={() => filter("待恢复")}>
            待恢复 <b>{hasData ? recovery.length : "—"}</b>
            <IconChevronRight aria-hidden="true" />
          </Button>
        </div>
        <div className="causes">
          {[...new Set([...causeOrder, ...causes.keys()])].map((name) => (
            <Button
              key={name}
              variant="link"
              data-quiet={!hasData || !causes.has(name)}
              onClick={() => filter("全部", { group: "当前问题", name })}
            >
              {name} <b>{hasData ? (causes.get(name) ?? 0) : "—"}</b>
            </Button>
          ))}
        </div>
        {hasData && total > 0 && !recovery.length && !rows.some(recovering) && (
          <p className="noIssues">
            {total === values[5]
              ? "当前范围已全部交付。"
              : rows.every((row) => row.effective || row.delivery === "未到交付日")
                ? "尚未到交付日，任务正常等待。"
                : "当前范围暂无待恢复任务。"}
          </p>
        )}
      </section>
    </div>
  );
}

type TaskSelection = { task: string; issue: string; returnTo?: HTMLButtonElement };

const recoveryTones = { 已恢复: "green", 仍待恢复: "yellow", 恢复中: "blue", 待确认: "" };

function recoveryStatus(row: Row): keyof typeof recoveryTones {
  if (recovering(row)) return "恢复中";
  if (row.problem) return "仍待恢复";
  return row.effective ? "已恢复" : "待确认";
}

type Run = components["schemas"]["InspectionRun"];

function ExecutionHistory({
  snapshot,
  openTask,
}: {
  snapshot: Snapshot;
  openTask: (task: string, issue: string) => void;
}) {
  const [selected, select] = useState<{ id: string; trigger: HTMLButtonElement }>();
  const [list, setList] = useState<Run[]>();
  const [scan, setScan] = useState<Run["scan"]>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (failed || (!selected && list)) return;
    const controller = new AbortController();
    getData<Run[]>({ history: selected?.id ?? "" }, controller.signal).then(
      (runs) => {
        if (controller.signal.aborted) return;
        if (selected) setScan(runs[0].scan);
        else setList(runs);
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [selected, list, failed]);
  const later = scan && scan.time > snapshot.at;
  return (
    <>
      <div hidden={!!selected}>
        <p>已完成的全量巡检按执行时间从新到旧排列，不受当前筛选和业务观察时点限制。</p>
        <Pagination items={list ?? []}>
          {(run) => (
            <article key={run.id} className="executionRow">
              <div>
                <strong>
                  {run.manual ? "手动巡检" : "自动巡检"} ·{" "}
                  {new Date(run.createdAt).toLocaleString("zh-CN", { hour12: false })}
                </strong>
                <p>业务观察时点 {stamp(run.time)}</p>
                <span>
                  已巡检 {run.total} 项 · 待恢复及恢复中 {run.missing} 项
                  {run.differenceCount > 0 && ` · 报表差异 ${run.differenceCount} 组`}
                </span>
              </div>
              <Button
                variant="link"
                onClick={(event) => {
                  select({ id: run.id, trigger: event.currentTarget });
                }}
              >
                查看明细
              </Button>
            </article>
          )}
        </Pagination>
      </div>
      {selected && (
        <Button
          variant="link"
          onClick={() => {
            setScan(null);
            setFailed(false);
            select(undefined);
            requestAnimationFrame(() => selected.trigger.focus());
          }}
        >
          返回执行列表
        </Button>
      )}
      {failed ? (
        <div role="alert">
          巡检记录读取失败。
          <Button variant="link" onClick={() => setFailed(false)}>
            重试
          </Button>
        </div>
      ) : !list || (selected && !scan) ? (
        <p role="status">正在读取巡检记录…</p>
      ) : !list.length ? (
        <p role="status">暂无已完成的巡检记录</p>
      ) : (
        scan && (
          <>
            <p>
              业务观察时点 {stamp(scan.time)} · 已巡检 {scan.total} 项 ·{" "}
              {scan.checked
                ? `已核对 ${scan.checked} 组快照 · 报表差异 ${scan.differences.length} 组`
                : "无可核对报表"}
            </p>
            {later ? (
              <p>当前观察时点早于该次巡检，暂不对比恢复状态。</p>
            ) : (
              <p>仅对比当前筛选范围内可见的问题任务。点击可用编号查看当前详情。</p>
            )}
            <ScanHistory scan={scan} rows={later ? [] : snapshot.rows} openTask={openTask} />
          </>
        )
      )}
    </>
  );
}

function ScanHistory({
  scan,
  rows,
  openTask,
}: {
  scan: NonNullable<Snapshot["scan"]>;
  rows: Row[];
  openTask: (task: string, issue: string) => void;
}) {
  const [selected, select] = useState("");
  const { issues, missing } = scan;
  const warnings = `当时记录了重复执行 ${scan.duplicates} 项、证据不符 ${scan.evidence} 条、引用不匹配 ${scan.citations} 条。`;
  if (!issues.length)
    return (
      <>
        <h3>巡检时待恢复 0 项</h3>
        <p>本次巡检未发现任务问题或告警。</p>
      </>
    );
  const current = new Map(rows.map((row) => [row.key, row]));
  const totals = { 已恢复: 0, 仍待恢复: 0, 恢复中: 0, 待确认: 0 };
  const records = issues.map((issue) => {
    const row = current.get(issue.key);
    const status = issue.problem && row ? recoveryStatus(row) : null;
    if (status) totals[status]++;
    return { ...issue, status };
  });
  const comparable = records.some((record) => record.status !== null);
  const causes = new Map<string, number>();
  const warningCategory = (name: string) => `告警 · ${warningLabel(name)}`;
  const categories = (issue: (typeof issues)[number]) => [
    issue.problem,
    ...new Set(issue.warnings.map(warningCategory)),
  ];
  for (const issue of records) {
    for (const name of categories(issue)) {
      if (name) causes.set(name, (causes.get(name) ?? 0) + 1);
    }
  }
  const running = causes.get("恢复中") ?? 0;
  const active = causes.has(selected) ? selected : "";
  const filtered = active ? records.filter((issue) => categories(issue).includes(active)) : records;
  return (
    <>
      <h3>
        巡检时待恢复 {missing - running} 项 · 恢复中 {running} 项
      </h3>
      {comparable && (
        <div className="scanProgress">
          <span>当前进度</span>
          {(Object.keys(totals) as (keyof typeof totals)[]).map((name) =>
            totals[name] || name === "已恢复" || name === "仍待恢复" ? (
              <Badge key={name} className={recoveryTones[name]}>
                {name} {totals[name]} 项
              </Badge>
            ) : null,
          )}
        </div>
      )}
      <p>{warnings} 重复执行按任务计，证据和引用问题按结果版本计。下方按任务去重。</p>
      <fieldset className="scanCauses" aria-label="按巡检时的问题筛选">
        <SemiButton
          size="small"
          data-first
          theme={active ? "light" : "solid"}
          aria-pressed={!active}
          onClick={() => select("")}
        >
          全部记录 {issues.length}
        </SemiButton>
        {[...causes].map(([name, count]) => (
          <SemiButton
            key={name}
            size="small"
            theme={active === name ? "solid" : "light"}
            aria-pressed={active === name}
            onClick={() => select(name)}
          >
            {name} {count}
          </SemiButton>
        ))}
      </fieldset>
      <Table
        size="small"
        pagination={false}
        columns={[
          {
            title: "任务编号",
            dataIndex: "key",
            render: (key: string, row) =>
              current.has(key) ? (
                <Button variant="link" onClick={() => openTask(key, row.issue)}>
                  {key}
                </Button>
              ) : (
                key
              ),
          },
          ...(comparable
            ? [
                {
                  title: "当前状态",
                  dataIndex: "status",
                  render: (status: keyof typeof recoveryTones | null) =>
                    status ? <Badge className={recoveryTones[status]}>{status}</Badge> : "—",
                },
              ]
            : []),
          { title: "巡检时主要问题", dataIndex: "problem" },
          { title: "当时告警", dataIndex: "warnings" },
          { title: "尝试编号", dataIndex: "attemptIds" },
          { title: "分析记录", dataIndex: "resultIds" },
        ]}
        dataSource={filtered.map(({ key, problem, warnings, attemptIds, resultIds, status }) => ({
          status,
          key,
          issue: warnings.find((name) => warningCategory(name) === active) || problem || "history",
          problem: problem || "无需恢复",
          warnings: [...new Set(warnings)].map(warningLabel).join("、") || "—",
          attemptIds: attemptIds.join("、") || "—",
          resultIds: resultIds.join("、") || "—",
        }))}
      />
    </>
  );
}

function Scanned({ s, openTask }: { s: Snapshot; openTask: (selection: TaskSelection) => void }) {
  const { taskTarget, inspectionFailed: failed, readState = "ready" } = useWorkbench();
  const inspectionFailed = readState === "ready" && failed;
  const [expanded, setExpanded] = useState(taskTarget === "differences");
  const a = s.scan;
  const checked = a && a.checked > 0;
  const [historyTrigger, setHistoryTrigger] = useState<HTMLButtonElement>();
  return (
    <section className="inspect" aria-label="巡检结果">
      <div className="inspectLine">
        <div className="inspectionStatus">
          {inspectionFailed && <b className="inspectionFailure">本次巡检失败</b>}
          {a ? (
            <b>
              {!inspectionFailed && <IconCheckCircleStroked aria-hidden="true" />}{" "}
              {inspectionFailed ? "上次巡检" : "已巡检"} {a.total} 项
            </b>
          ) : (
            !inspectionFailed && <b>巡检结果</b>
          )}
          <small>
            {readState === "loading"
              ? "正在读取巡检结果…"
              : readState === "unavailable"
                ? "巡检结果暂不可用"
                : a
                  ? stamp(a.time)
                  : inspectionFailed
                    ? "请重新运行巡检"
                    : "当前时点尚未巡检"}
          </small>
          {a && !checked && <small>当前范围暂无独立快照</small>}
        </div>
        <Button variant="link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          报表差异 {checked ? `${a.differences.length} 组` : "—"}
          {expanded ? (
            <IconChevronDown aria-hidden="true" />
          ) : (
            <IconChevronRight aria-hidden="true" />
          )}
        </Button>
        <Button
          variant="link"
          aria-haspopup="dialog"
          disabled={!s.at || readState !== "ready"}
          onClick={(event) => setHistoryTrigger(event.currentTarget)}
        >
          <IconHistory aria-hidden="true" />
          历史记录
        </Button>
      </div>
      {historyTrigger && (
        <Dialog
          kind="drawer scanHistory"
          title="巡检执行历史"
          close={() => setHistoryTrigger(undefined)}
        >
          <div className="drawerScroll">
            <ExecutionHistory
              snapshot={s}
              openTask={(task, issue) => {
                setHistoryTrigger(undefined);
                openTask({ task, issue, returnTo: historyTrigger });
              }}
            />
          </div>
        </Dialog>
      )}
      {expanded && (
        <div className="diffs">
          {checked && <p>已核对 {a.checked} 组快照。箭头由原报表指向快照生成时的有效明细。</p>}
          <GridHeader
            className="diffRow"
            columns={[
              "品牌 / 平台",
              "业务日",
              "生成时间",
              "应有数",
              "有效完成数",
              "目标提及率",
              "处理",
            ]}
          />
          {readState !== "ready" ? (
            <ReadPlaceholder state={readState} />
          ) : !a ? (
            <p>
              {inspectionFailed
                ? "巡检失败，暂无核对结果。"
                : "运行巡检后可查看报表与任务明细的差异。"}
            </p>
          ) : !checked ? (
            <p>没有可与任务明细核对的报表。</p>
          ) : !a.differences.length ? (
            <p>报表与明细一致。</p>
          ) : (
            <ReportRows
              key={JSON.stringify([a.scope, a.time, s.revision])}
              snapshot={s}
              differences={a.differences}
            />
          )}
        </div>
      )}
    </section>
  );
}

function ConditionPicker({
  rows,
  hasData,
  selected,
  select,
}: {
  rows: Row[];
  hasData: boolean;
  selected?: Condition;
  select: (condition?: Condition) => void;
}) {
  // The same label may describe a current blockage and an older result on a healthy task.
  const options = (Object.keys(conditions) as Condition["group"][]).map((group) => {
    const entries = counts(rows, group);
    if (!hasData && group === "当前问题") {
      for (const name of causeOrder) entries.set(name, 0);
    }
    if (selected?.group === group && !entries.has(selected.name)) entries.set(selected.name, 0);
    return { group, entries };
  });
  return (
    <Select
      aria-label="问题或交付状态"
      placeholder="问题 / 交付状态"
      value={selected ? `${selected.group}:${selected.name}` : ""}
      onChange={(value) => {
        const group = options.find(({ group }) => value.startsWith(`${group}:`))?.group;
        select(group ? { group, name: value.slice(group.length + 1) } : undefined);
      }}
    >
      <Select.Option value="">问题 / 交付状态</Select.Option>
      {options.map(({ group, entries }) =>
        entries.size ? (
          <Select.OptGroup key={group} label={group}>
            {[...entries].map(([name, count]) => (
              <Select.Option key={`${group}:${name}`} value={`${group}:${name}`}>
                {`${group === "历史告警" ? warningLabel(name) : name} · ${hasData ? count : "—"}`}
              </Select.Option>
            ))}
          </Select.OptGroup>
        ) : null,
      )}
    </Select>
  );
}

export function TaskMonitorPage() {
  const { snapshot: s, taskTarget, readState = "ready" } = useWorkbench();
  const [filters, setFilters] = useState<Filters>(() => ({
    view: taskTarget === "all" || taskTarget === "differences" ? "全部" : "待恢复",
    condition:
      taskTarget === "near" || taskTarget === "overdue"
        ? { group: "交付状态", name: taskTarget === "near" ? "临近截止" : "已逾期" }
        : undefined,
    query: "",
  }));
  const [selection, open] = useState<TaskSelection>();
  const title = useRef<HTMLHeadingElement>(null);
  const { view, condition, query } = filters;
  const search = query.trim().toLowerCase();
  const groups = {
    全部: s.rows,
    待恢复: tasks(s).sort((a, b) => Number(a.readOnly) - Number(b.readOnly)),
    历史异常: s.rows.filter((r) => r.past && r.effective),
  };
  const base = groups[view];
  const intents = new Map(s.intents.map((intent) => [intent.asset_id, intent]));
  const visible = base.filter((r) => {
    if (condition && !conditions[condition.group](r).includes(condition.name)) return false;
    if (!search) return true;
    const intent = intents.get(r.asset);
    return [r.key, assetName(s, r.asset), intent?.question, intent?.intent_id]
      .join(" ")
      .toLowerCase()
      .includes(search);
  });
  const issue =
    condition && condition.group !== "交付状态"
      ? condition.name
      : view === "历史异常"
        ? "history"
        : "";
  function filter(view: View, condition?: Condition) {
    setFilters({ view, condition, query: "" });
  }
  function close() {
    open(undefined);
    // Opening a task unmounts the history row that would normally regain focus.
    requestAnimationFrame(() => {
      if (selection?.returnTo?.isConnected) selection.returnTo.focus();
      if (document.activeElement === document.body) title.current?.focus();
    });
  }

  return (
    <>
      <TaskSummary rows={s.rows} recovery={groups.待恢复} hasData={s.hasData} filter={filter} />
      <Scanned s={s} openTask={open} />
      <section className="ledger" aria-labelledby="task-list-title">
        <div className="listHead">
          <h2 id="task-list-title" tabIndex={-1} ref={title}>
            任务列表
          </h2>
          <ButtonGroup className="taskViews" aria-label="任务视图">
            {(Object.keys(groups) as View[]).map((v) => (
              <SemiButton
                key={v}
                aria-pressed={view === v}
                type={view === v ? "primary" : "tertiary"}
                theme={view === v ? "solid" : "light"}
                onClick={() => filter(v)}
              >
                {`${v} ${s.hasData ? groups[v].length : "—"}`}
              </SemiButton>
            ))}
          </ButtonGroup>
          <div className="listTools">
            <SearchInput
              aria-label="搜索任务"
              value={query}
              onChange={(e) => setFilters({ ...filters, query: e.target.value })}
              placeholder="搜索对象、编号或提问"
            />
            <ConditionPicker
              rows={base}
              hasData={s.hasData}
              selected={condition}
              select={(condition) => setFilters({ ...filters, condition })}
            />
          </div>
        </div>
        <GridHeader
          className="taskRow"
          columns={["监测提问 / 监测对象", "平台", "业务日", "交付状态", "最近执行", "结果 / 原因"]}
        />
        {visible.length ? (
          <Pagination key={JSON.stringify(filters)} items={visible}>
            {(r) => (
              <Button className="taskRow" key={r.key} onClick={() => open({ task: r.key, issue })}>
                <span className="subject">
                  <b>{intents.get(r.asset)?.question}</b>
                  <small>
                    {assetName(s, r.asset)} · <span>{r.asset}</span>
                  </small>
                </span>
                <Platform name={r.platform} />
                <span className="date">{r.day}</span>
                <span className="deliveryState">
                  <Badge className={deliveryTone(r.delivery)}>{r.delivery}</Badge>
                </span>
                <span className="execution">
                  {states[r.state] || r.state}
                  <small>
                    {r.attempts} 次{r.readOnly && " · 回看只读"}
                  </small>
                </span>
                <span className="outcome">
                  {r.effective ? (
                    r.mentioned ? (
                      "已提及"
                    ) : (
                      "未提及"
                    )
                  ) : r.problem ? (
                    <span>{r.problem}</span>
                  ) : (
                    "正常等待"
                  )}
                  {r.past && <small>{[...new Set(r.warnings)].map(warningLabel).join("、")}</small>}
                </span>
                <IconChevronRight aria-hidden="true" />
              </Button>
            )}
          </Pagination>
        ) : (
          <>
            <div className="taskListEmpty" role={readState === "ready" ? "status" : undefined}>
              {readState !== "ready" ? (
                <ReadPlaceholder state={readState} />
              ) : (
                <DataPlaceholder kind="tasks">
                  <span>
                    {search || condition
                      ? "没有符合条件的任务"
                      : !s.rows.length
                        ? "当前范围暂无任务"
                        : view === "待恢复"
                          ? "当前范围没有待恢复任务"
                          : "当前范围没有历史异常"}
                  </span>
                  {search || condition ? (
                    <Button
                      variant="link"
                      onClick={() => filter(view, search ? condition : undefined)}
                    >
                      {search ? "清空搜索" : "清除问题筛选"}
                    </Button>
                  ) : s.rows.length ? (
                    <Button variant="link" onClick={() => filter("全部")}>
                      查看全部任务
                    </Button>
                  ) : null}
                </DataPlaceholder>
              )}
            </div>
            <PaginationPlaceholder missing={!s.hasData} />
          </>
        )}
      </section>
      {selection && <TaskDetail task={selection.task} issue={selection.issue} close={close} />}
    </>
  );
}
