import { IconArrowRight } from "@douyinfe/semi-icons";
import Table from "@douyinfe/semi-ui/lib/es/table";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { assetName, formatRate, getData, type Snapshot, stamp } from "@/features/workbench/model";
import type { components } from "@/shared/api/generated/schema";
import { Badge, Button } from "@/shared/ui/Controls";
import { Dialog } from "@/shared/ui/Dialog";
import { Callout } from "@/shared/ui/Feedback";

type Schema = components["schemas"];
type Difference = Schema["Difference"];
type ReportKey = Schema["ReportKey"];
type ReportDetail = Schema["ReportDetail"];
type Request = Schema["ReportRequest"];

const identity = ({ brand, platform, day, at }: ReportKey) =>
  JSON.stringify([brand, platform, day, at]);
const change = (before: string | number, after: string | number) =>
  before === after ? (
    before
  ) : (
    <>
      {before} <IconArrowRight aria-label="变为" /> <b>{after}</b>
    </>
  );

export function ReportRows({
  snapshot,
  differences,
}: {
  snapshot: Snapshot;
  differences: Difference[];
}) {
  const [selected, select] = useState<Difference>();
  const [saved, setSaved] = useState<Set<string>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (failed) return;
    const controller = new AbortController();
    getData<ReportKey[]>({ reports: "" }, controller.signal)
      .then((keys) => {
        if (!controller.signal.aborted) {
          setSaved((previous) => new Set([...(previous ?? []), ...keys.map(identity)]));
          setFailed(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [failed]);
  return (
    <>
      {failed && (
        <Callout tone="error" role="alert">
          修正状态读取失败，可打开明细核对。
          <Button variant="link" onClick={() => setFailed(false)}>
            重试
          </Button>
        </Callout>
      )}
      {differences.map((x) => {
        const corrected = saved?.has(identity(x));
        return (
          <div key={identity(x)} className="diffRow">
            <b>
              {assetName(snapshot, x.brand)} · {x.platform}
            </b>
            <span>{x.day}</span>
            <span>{stamp(x.at)}</span>
            <span>{change(x.expected, x.actualExpected)}</span>
            <span>{change(x.reported, x.actual)}</span>
            <span>{change(formatRate(x.reportedRate), formatRate(x.actualRate))}</span>
            <div className="reportActions">
              <span>{corrected ? "已修正" : saved && !failed ? "待核对" : "—"}</span>
              <Button variant="link" onClick={() => select(x)}>
                {corrected ? "修正记录" : "查看明细"}
              </Button>
            </div>
          </div>
        );
      })}
      {selected && (
        <ReportDrawer
          item={selected}
          corrected={!!saved?.has(identity(selected))}
          brandName={assetName(snapshot, selected.brand)}
          close={() => select(undefined)}
          onSaved={() => setSaved((previous) => new Set(previous).add(identity(selected)))}
        />
      )}
    </>
  );
}

function Comparison({ value, label }: { value: Difference; label: string }) {
  return (
    <Table
      size="small"
      pagination={false}
      columns={[
        { title: "指标", dataIndex: "key" },
        { title: "原报表", dataIndex: "before" },
        {
          title: label,
          dataIndex: "after",
          render: (v, row) => (row.before === v ? v : <strong>{v}</strong>),
        },
      ]}
      dataSource={[
        { key: "应有数", before: value.expected, after: value.actualExpected },
        { key: "有效完成数", before: value.reported, after: value.actual },
        {
          key: "目标提及率",
          before: formatRate(value.reportedRate),
          after: formatRate(value.actualRate),
        },
      ]}
    />
  );
}

function Evidence({ entries }: Pick<ReportDetail, "entries">) {
  const counted = entries.filter((row) => !row.exclusion);
  return (
    <section>
      <h3>任务与解析版本</h3>
      <p>
        品牌及旗下产品任务按各自的监测目标判断提及。每项任务只计报表导入时已有、快照生成时已生效的最新预置版本。
        计入 {counted.length} 项，其中 {counted.filter((row) => row.mentioned).length} 项提及目标。
      </p>
      {!entries.length ? (
        <p>快照生成时没有匹配的任务计划。</p>
      ) : (
        <Table
          size="small"
          pagination={false}
          dataSource={entries.map((row) => ({
            ...row,
            key: JSON.stringify([row.task, row.version]),
          }))}
          columns={[
            {
              title: "任务 / 提问",
              dataIndex: "task",
              render: (task: string, row) => (
                <>
                  {task}
                  <small>{row.question}</small>
                </>
              ),
            },
            {
              title: "解析版本",
              dataIndex: "version",
              render: (version: number | null, row) =>
                version ? (
                  <>
                    V{version} · {row.result}
                    <small>{stamp(row.analyzedAt)}</small>
                  </>
                ) : (
                  "—"
                ),
            },
            {
              title: "统计依据",
              dataIndex: "exclusion",
              render: (reason: string, row) =>
                reason ? (
                  <>
                    未计入<small>{reason}</small>
                  </>
                ) : (
                  <strong>{row.mentioned ? "计入 · 已提及" : "计入 · 未提及"}</strong>
                ),
            },
          ]}
        />
      )}
    </section>
  );
}

function ReportDrawer({
  item,
  corrected,
  brandName,
  close,
  onSaved,
}: {
  item: Difference;
  corrected: boolean;
  brandName: string;
  close: () => void;
  onSaved: () => void;
}) {
  const [detail, setDetail] = useState<ReportDetail>();
  const [pending, setPending] = useState<Request["action"]>();
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const saved = detail?.history.find((entry) => entry.rule === detail.rule);
  const preview = detail?.preview;
  const { brand, platform, day, at } = item;
  async function load(action: Request["action"]) {
    if (active.current || (action === "confirm" && !preview)) return;
    const controller = new AbortController();
    active.current = controller;
    if (action !== "confirm") setDetail(undefined);
    setPending(action);
    setError("");
    const body: Request = {
      action,
      key: { brand, platform, day, at },
      preview: action === "confirm" ? (preview ?? "") : "",
    };
    try {
      const response = await fetch("/api/workbench?reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      });
      if (controller.signal.aborted) return;
      if (response.status === 409) {
        setError("预览已失效或报表已修正，请重新查看明细和修正记录。");
        return;
      }
      if (!response.ok) throw new Error();
      const result: ReportDetail = await response.json();
      if (controller.signal.aborted) return;
      setDetail(result);
      if (result.history.some((entry) => entry.rule === result.rule)) onSaved();
    } catch {
      if (!controller.signal.aborted)
        setError(
          action === "confirm"
            ? "暂时无法确认保存结果，请先查询修正记录。"
            : "无法读取报表明细，请重试。",
        );
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setPending(undefined);
      }
    }
  }
  const readAction = corrected ? "detail" : "recalculate";
  const loadInitial = useEffectEvent(() => load(readAction));
  useEffect(() => {
    void loadInitial();
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, []);
  return (
    <Dialog
      kind="drawer reportDrawer"
      title="报表差异明细"
      close={() => {
        if (pending !== "confirm") close();
      }}
    >
      <div className="drawerScroll">
        <section>
          <h3>
            {brandName} · {platform}{" "}
            <Badge>{saved ? "已修正" : preview && !error ? "待修正" : "待核对"}</Badge>
          </h3>
          <p>
            业务日 {day} · 快照生成于 {stamp(at)}
          </p>
          <Comparison
            value={saved?.difference ?? detail?.difference ?? item}
            label={saved ? "修正后" : preview && !error ? "修正预览" : "巡检重算"}
          />
        </section>
        {pending && (
          <Callout tone="info" role="status">
            {pending === "confirm"
              ? "正在保存修正…"
              : pending === "recalculate"
                ? "正在生成修正预览…"
                : "正在读取明细…"}
          </Callout>
        )}
        {error && (
          <Callout tone="error" role="alert">
            {error}
          </Callout>
        )}
        {detail && (
          <>
            {preview && !error && (
              <Callout tone="info" role="status">
                已按快照生成时的有效明细重算。确认后另存修正版，保留原报表和巡检结果。
              </Callout>
            )}
            {detail.history.length > 0 && (
              <section>
                <h3>修正记录</h3>
                {detail.history.map((entry) => (
                  <div key={entry.id} className="reportEdition">
                    <p>
                      修正版 #{entry.id} · 规则 V{entry.rule} ·{" "}
                      {entry.correctedAt.replace("T", " ").slice(0, 19)} UTC
                    </p>
                    <div>修正依据：{entry.reason}</div>
                    {entry !== saved && <Comparison value={entry.difference} label="修正后" />}
                  </div>
                ))}
              </section>
            )}
            <Evidence entries={detail.entries} />
          </>
        )}
      </div>
      <footer className="foot">
        <Button variant="default" disabled={pending === "confirm"} onClick={close}>
          关闭
        </Button>
        {error ? (
          <Button variant="primary" disabled={!!pending} onClick={() => load(readAction)}>
            重新查询
          </Button>
        ) : saved ? (
          <span role="status">已保存修正版，原始快照保持不变。</span>
        ) : (
          preview && (
            <Button variant="primary" disabled={!!pending} onClick={() => load("confirm")}>
              确认修正
            </Button>
          )
        )}
      </footer>
    </Dialog>
  );
}
