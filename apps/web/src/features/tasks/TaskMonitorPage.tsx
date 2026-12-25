"use client";

import {
  IconArrowRight,
  IconCheckCircleStroked,
  IconChevronDown,
  IconChevronRight,
} from "@douyinfe/semi-icons";
import SemiButton from "@douyinfe/semi-ui/lib/es/button";
import ButtonGroup from "@douyinfe/semi-ui/lib/es/button/buttonGroup";
import Collapse from "@douyinfe/semi-ui/lib/es/collapse";
import Progress from "@douyinfe/semi-ui/lib/es/progress";
import Table from "@douyinfe/semi-ui/lib/es/table";
import { useRef, useState } from "react";
import { Platform } from "@/features/workbench/Common";
import {
  assetName,
  deliveryTone,
  pct,
  type Row,
  type Snapshot,
  stages,
  stamp,
  states,
  tasks,
} from "@/features/workbench/model";
import { useWorkbench } from "@/features/workbench/WorkbenchProvider";
import { Badge, Button, SearchInput, Select } from "@/shared/ui/Controls";
import { DataPlaceholder } from "@/shared/ui/Feedback";
import { GridHeader } from "@/shared/ui/GridHeader";
import { Pagination, PaginationPlaceholder } from "@/shared/ui/Pagination";
import { ReadPlaceholder } from "@/shared/ui/skeleton";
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
  const causes = counts(recovery, "当前问题");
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
          <h2>待恢复原因</h2>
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
        {hasData && total > 0 && !recovery.length && (
          <p className="noIssues">
            {total === values[5] ? "当前范围已全部交付。" : "尚未到交付日，任务正常等待。"}
          </p>
        )}
      </section>
    </div>
  );
}

function ScanHistory({ scan }: { scan: NonNullable<Snapshot["scan"]> }) {
  const { issues, missing } = scan;
  const warnings = `当时记录了重复执行 ${scan.duplicates} 项、证据不符 ${scan.evidence} 条、引用不匹配 ${scan.citations} 条。`;
  if (issues === null)
    return (
      <p className="scanHistoryNote">
        巡检时待恢复 {missing} 项。{warnings}此次巡检仅保留摘要，无法还原当时的任务明细。
      </p>
    );
  if (!issues.length) return null;
  return (
    <Collapse className="scanHistory" motion={false} lazyRender>
      <Collapse.Panel itemKey="issues" header={`巡检时待恢复 ${missing} 项 · 查看问题和告警`}>
        <p>{warnings}</p>
        <Table
          size="small"
          pagination={false}
          columns={[
            { title: "任务编号", dataIndex: "key" },
            { title: "巡检时待恢复原因", dataIndex: "problem" },
            { title: "当时告警", dataIndex: "warnings" },
            { title: "尝试编号", dataIndex: "attemptIds" },
            { title: "分析记录", dataIndex: "resultIds" },
          ]}
          dataSource={issues.map(({ key, problem, warnings, attemptIds, resultIds }) => ({
            key,
            problem: problem || "无需恢复",
            warnings: [...new Set(warnings)].map(warningLabel).join("、") || "—",
            attemptIds: attemptIds.join("、") || "—",
            resultIds: resultIds.join("、") || "—",
          }))}
        />
      </Collapse.Panel>
    </Collapse>
  );
}

function Scanned({ s, filter }: { s: Snapshot; filter: Filter }) {
  const { taskTarget, inspectionFailed: failed, readState = "ready" } = useWorkbench();
  const inspectionFailed = readState === "ready" && failed;
  const [expanded, setExpanded] = useState(taskTarget === "differences");
  const a = s.scan;
  const checked = a && a.checked > 0;
  const warnings = s.rows.flatMap((row) => row.warnings);
  const compare = (x: string | number, y: string | number) =>
    x === y ? (
      x
    ) : (
      <>
        {x} <IconArrowRight aria-hidden="true" /> <b>{y}</b>
      </>
    );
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
                    : "尚未巡检"}
          </small>
          {a && !checked && <small>当前范围暂无独立快照</small>}
          {a?.issues?.length === 0 && <small>巡检时待恢复 0 项</small>}
        </div>
        <Button variant="link" onClick={() => filter("待恢复")}>
          当前待恢复 {s.hasData ? tasks(s).length : "—"}
        </Button>
        {["重复执行", "证据不符", "引用不匹配"].map((name) => (
          <Button
            key={name}
            variant="link"
            onClick={() => filter("全部", { group: "历史告警", name })}
          >
            {name} {s.hasData ? warnings.filter((warning) => warning === name).length : "—"}
          </Button>
        ))}
        <Button
          className="reportDifference"
          variant="link"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          报表差异 {checked ? `${a.differences.length} 组` : "—"}
          {expanded ? (
            <IconChevronDown aria-hidden="true" />
          ) : (
            <IconChevronRight aria-hidden="true" />
          )}
        </Button>
      </div>
      {a && <ScanHistory scan={a} />}
      {expanded && (
        <div className="diffs">
          {checked && <p>已核对 {a.checked} 组快照。箭头由原报表指向快照生成时的有效明细。</p>}
          <GridHeader
            className="diffRow"
            columns={["品牌 / 平台", "业务日", "生成时间", "应有数", "完成数", "提及率"]}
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
            a.differences.map((x) => (
              <div key={x.brand + x.platform + x.day + x.at} className="diffRow">
                <b>
                  {assetName(s, x.brand)} · {x.platform}
                </b>
                <span>{x.day}</span>
                <span>{stamp(x.at)}</span>
                <span>{compare(x.expected, x.actualExpected)}</span>
                <span>{compare(x.reported, x.actual)}</span>
                <span>
                  {compare(
                    x.reportedRate === null ? "—" : pct(x.reportedRate, 1),
                    x.actualRate === null ? "—" : pct(x.actualRate, 1),
                  )}
                </span>
              </div>
            ))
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
  const [selection, open] = useState<{ task: string; issue: string }>();
  const title = useRef<HTMLHeadingElement>(null);
  const { view, condition, query } = filters;
  const search = query.trim().toLowerCase();
  const groups = { 全部: s.rows, 待恢复: tasks(s), 历史异常: s.rows.filter((r) => r.past) };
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
    // Native dialog restores the opener unless recovery has removed it from this page.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) title.current?.focus();
    });
  }

  return (
    <>
      <TaskSummary rows={s.rows} recovery={groups.待恢复} hasData={s.hasData} filter={filter} />
      <Scanned s={s} filter={filter} />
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
                  <small>{r.attempts} 次</small>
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
