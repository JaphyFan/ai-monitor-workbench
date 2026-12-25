import { IconCopyStroked, IconQuote } from "@douyinfe/semi-icons";
import SemiButton from "@douyinfe/semi-ui/lib/es/button";
import ButtonGroup from "@douyinfe/semi-ui/lib/es/button/buttonGroup";
import { useEffect, useRef, useState } from "react";
import { Pairs, Platform } from "@/features/workbench/Common";
import { assetName, type Detail, deliveryTone, stamp, states } from "@/features/workbench/model";
import { resolveVersion, useTaskDetail } from "@/features/workbench/useTaskDetail";
import { useWorkbench } from "@/features/workbench/WorkbenchProvider";
import { Badge, Button, Select } from "@/shared/ui/Controls";
import { Dialog } from "@/shared/ui/Dialog";
import { Callout, EmptyState } from "@/shared/ui/Feedback";

function Progress({ attempt }: { attempt: Detail["attempts"][number] }) {
  const steps =
    attempt.action === "parse"
      ? ["queued", "parsing", "validating"]
      : ["queued", "collecting", "parsing", "validating"];
  return (
    <ol className="taskProgress" aria-label="处理进度">
      {steps.map((step) => (
        <li key={step} aria-current={attempt.state === step ? "step" : undefined}>
          {states[step]}
        </li>
      ))}
    </ol>
  );
}

const reasons: Record<string, string> = {
  任务缺失: "已到巡检时间，尚无执行记录。补采后会自动解析。",
  采集失败: "未取得有效回答。补采会创建新的采集记录。",
  排队超时: "原尝试未执行，可重新调度。",
  执行卡住: "原执行已失效，可重新调度。已保存的原文和尝试会保留。",
  分析失败: "可复用本次采集的原文重新解析。",
  缺少结果: "已采集回答，尚无可用的分析结果。",
  引用不匹配: "分析引用与该次采集来源不一致。",
  证据不符: "原文中找不到该证据。",
};

const modeName = { seed_mock: "预置", mock: "Mock", live: "Live" };

function describeCall(call: Detail["invocations"][number]) {
  return [
    modeName[call.mode],
    call.model,
    call.durationMs === null ? null : `${call.durationMs} ms`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function TaskDetail({
  task,
  issue,
  close,
}: {
  task: string;
  issue: string;
  close: () => void;
}) {
  const { snapshot: s, submit, blocked, refresh, simulateFailure, commandFailure } = useWorkbench();
  const { detail, previousDetail, error, loading, retry } = useTaskDetail(task, s.revision);
  const item = detail ?? previousDetail;
  const [selected, choose] = useState<number | "current">(),
    [copied, copy] = useState("");
  const [live, setLive] = useState(false);
  const [sending, send] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const evidence = useRef<HTMLElement>(null);
  useEffect(() => {
    if (copied !== "已复制") return;
    const timer = setTimeout(() => copy(""), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const row = item?.row;
  const versions = item?.versions ?? [];
  const flagged = versions.find((v) =>
    issue === "history" ? !!v.problem : v.problem === issue && !!issue,
  );
  const target = selected === "current" ? undefined : (selected ?? flagged?.value.result_version);
  const { check, result, capture: cap } = item ? resolveVersion(item, target) : {};
  const version = result?.result_version;
  const calls = new Map(item?.invocations.map((call) => [call.attemptId, call]));
  const analyzed = item?.attempts.find((attempt) => attempt.result_version === version);
  const selectedCall = analyzed && calls.get(analyzed.attempt_id);
  const liveOption = item?.liveOptions.find((option) => option.captureId === cap?.capture_id);
  const liveReason = simulateFailure
    ? "请先在演示设置中关闭「下次操作模拟失败」。"
    : liveOption?.allowed
      ? ""
      : liveOption?.reason || "当前回答无法进行 Live 解析。";
  const q = s.intents.find((i) => i.asset_id === row?.asset);
  const idx =
    cap && result?.evidence_text.trim() ? cap.raw_answer.indexOf(result.evidence_text) : -1;
  const last = item?.attempts.at(-1);
  const source = s.sources.find((c) => c.platform === row?.platform);
  const problem = check?.problem || row?.problem;
  const action = row?.action;
  const primary =
    action === "collect"
      ? "补采"
      : action === "retry"
        ? "重试任务"
        : action === "parse"
          ? "重新解析"
          : "";
  const disabled =
    loading ||
    sending ||
    blocked ||
    unconfirmed ||
    row?.busy ||
    row?.readOnly ||
    !primary ||
    (action === "parse" &&
      ((live && !!liveReason) || !cap?.payload_valid || !cap.raw_answer.trim()));
  const act = async () => {
    if (disabled || !(action === "collect" || action === "retry" || action === "parse")) return;
    send(true);
    const ok = await submit(
      action,
      action === "parse"
        ? { task, capture: cap?.capture_id, analysisMode: live ? "live" : "mock" }
        : { task },
    );
    if (ok) choose("current");
    else setUnconfirmed(true);
    send(false);
  };
  const checkStatus = () => {
    setUnconfirmed(false);
    refresh();
    retry();
  };
  return (
    <Dialog title="任务详情" kind="drawer taskDetail" close={close}>
      {error && (
        <Callout tone="error" role="alert">
          {error}
          <Button variant="link" onClick={retry}>
            重新读取
          </Button>
        </Callout>
      )}
      {loading && !item && (
        <EmptyState role="status" aria-busy="true">
          正在读取任务详情…
        </EmptyState>
      )}
      {row && item && (
        <>
          <div className="drawerScroll">
            <div className="identity">
              <div className="line">
                <Platform name={row.platform} />
                <span>{assetName(s, row.asset)}</span>
                <Badge className={deliveryTone(row.delivery)}>{row.delivery}</Badge>
              </div>
              <h2>{cap?.question || q?.question}</h2>
              <div className="line">
                <code>{row.key}</code>
                <Button
                  aria-label="复制业务键"
                  variant="iconButton"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(row.key);
                      copy("已复制");
                    } catch {
                      copy("请手动复制业务键");
                    }
                  }}
                >
                  <IconCopyStroked aria-hidden="true" />
                </Button>
                <span role="status">{copied}</span>
              </div>
              <Pairs
                items={{
                  业务日: row.day,
                  交付截止: stamp(row.due),
                  首次有效: stamp(row.first),
                  生效版本: row.version ? `V${row.version}` : "—",
                }}
              />
              <small>
                {q?.intent_id} · {q?.intent_type} · {q?.scenario}
              </small>
            </div>
            {row.warnings.includes("缺少离线补采样本") && (
              <Callout tone="warning">暂无可用的补采数据。</Callout>
            )}
            {row.readOnly && <Callout tone="warning">此后还有处理记录，回看时只读。</Callout>}
            {row.busy ? (
              <Callout tone="info" role="status">
                {states[row.state]}，关闭详情后仍会继续。
              </Callout>
            ) : last?.state === "failed" ? (
              <Callout tone="error" role="alert">
                处理失败 · {last.error_code}。
                {last.error_code === "OUTCOME_UNKNOWN"
                  ? "调用结果未知，请先核对服务商记录，避免重复计费。"
                  : row.effective
                    ? "原有效版本保持生效。"
                    : "可核对后重试。"}
              </Callout>
            ) : last?.action && last.action !== "seed" && last.state === "completed" ? (
              <Callout tone="success" role="status">
                {last.before_state === "有效完成"
                  ? "复核成功，完成数不变。"
                  : "恢复成功，已计入有效完成。"}
              </Callout>
            ) : null}
            {row.busy && last && <Progress attempt={last} />}
            {!row.busy && problem && (
              <Callout tone="error">
                {check?.problem ? `V${version} · ${check.problem}` : row.problem}。
                {reasons[problem]}
                {row.effective ? `V${row.version} 仍生效。` : ""}
              </Callout>
            )}
            <div className="versions">
              <h3>回答与分析</h3>
              {versions.length > 0 && (
                <ButtonGroup className="versionStrip" aria-label="结果版本">
                  {versions.map(({ value: v, problem }) => (
                    <SemiButton
                      key={v.result_version}
                      aria-pressed={version === v.result_version}
                      type={version === v.result_version ? "primary" : "tertiary"}
                      theme={version === v.result_version ? "solid" : "light"}
                      onClick={() => choose(v.result_version)}
                    >
                      V{v.result_version} ·{" "}
                      {problem || (v.result_version === row.version ? "生效" : "已替代")}
                    </SemiButton>
                  ))}
                </ButtonGroup>
              )}
            </div>
            {cap ? (
              <div className="trace">
                <section>
                  <h4>采集原文</h4>
                  <div className="traceBody">
                    <div className="traceMeta">
                      <code>{cap.capture_id}</code>
                      <small>{stamp(cap.captured_at)}</small>
                    </div>
                    <div className="traceMeta">
                      <span>
                        {source?.connector_id} ·{" "}
                        {cap.http_status === null ? "离线补采" : "离线回放"}
                      </span>
                      <span>HTTP {cap.http_status ?? "不适用"}</span>
                    </div>
                    <p className="raw">
                      {idx >= 0 && result ? (
                        <>
                          {cap.raw_answer.slice(0, idx)}
                          <mark ref={evidence}>{result.evidence_text}</mark>
                          {cap.raw_answer.slice(idx + result.evidence_text.length)}
                        </>
                      ) : (
                        cap.raw_answer
                      )}
                    </p>
                    <small>采集来源</small>
                    <div className="url">{cap.source_url}</div>
                  </div>
                </section>
                <section>
                  <h4>结构化分析</h4>
                  {result ? (
                    <div className="traceBody">
                      <div className="traceMeta">
                        <span>
                          V{version} · {modeName[result.model_mode]} · {stamp(result.analyzed_at)}
                        </span>
                        <Badge className={check?.problem ? "red" : "green"}>
                          {check?.problem || "校验通过"}
                        </Badge>
                      </div>
                      {selectedCall && (
                        <div className="traceMeta">
                          <span>模型 {selectedCall.model ?? "—"}</span>
                          <span>
                            耗时{" "}
                            {selectedCall.durationMs === null
                              ? "—"
                              : `${selectedCall.durationMs} ms`}
                          </span>
                        </div>
                      )}
                      <div className="answerFlags">
                        <Pairs
                          items={{
                            提及: result.brand_mentioned ? "是" : "否",
                            推荐: result.recommended ? "是" : "否",
                            风险:
                              result.risk_flags
                                .map((t) => (t === "needs_verification" ? "需人工核验" : t))
                                .join("、") || "无",
                          }}
                        />
                      </div>
                      <small>分析摘要</small>
                      <p>{result.summary}</p>
                      <small>原文证据</small>
                      <p>
                        <Button
                          variant="link"
                          className={idx < 0 ? "invalidText" : "evidenceLink"}
                          disabled={idx < 0}
                          onClick={() => evidence.current?.scrollIntoView({ block: "center" })}
                        >
                          <IconQuote aria-hidden="true" />
                          {result.evidence_text}
                        </Button>
                      </p>
                      <small>分析引用</small>
                      <div
                        className={`url ${check?.problem === "引用不匹配" ? "invalidText" : ""}`}
                      >
                        {result.citation_urls.join("、") || "无引用"}
                      </div>
                    </div>
                  ) : (
                    <p className="soft">尚无分析结果</p>
                  )}
                </section>
              </div>
            ) : (
              <div className="noCapture">
                <Pairs items={{ 采集编号: "—", 采集时间: "—", HTTP: "—" }} />
                <p>暂无采集回答，无法进行分析。</p>
              </div>
            )}
            <section className="block">
              <h3>
                执行历史 <small>{row.attempts} 次</small>
              </h3>
              {!item.attempts.length && <p className="soft">暂无尝试记录</p>}
              {item.attempts
                .slice()
                .reverse()
                .map((a) => {
                  const call = calls.get(a.attempt_id);
                  return (
                    <div className="attempt" key={a.attempt_id}>
                      <code>{a.attempt_id}</code>
                      <small>
                        {stamp(a.queued_at).slice(5)} —{" "}
                        {a.finished_at ? stamp(a.finished_at).slice(5) : "未结束"}
                      </small>
                      <span>
                        {call && (
                          <small>
                            {describeCall(call)}
                            <br />
                          </small>
                        )}
                        {states[a.state] || a.state} {a.error_code}{" "}
                        {a.before_state && `${a.before_state} → ${a.after_state || "处理中"}`}
                      </span>
                    </div>
                  );
                })}
            </section>
          </div>
          {(unconfirmed || (blocked && !sending)) && (
            <Callout tone="warning" role="alert">
              {commandFailure || "当前操作状态待确认，请先查询进度。"}
            </Callout>
          )}
          {live && row.action === "parse" && !unconfirmed && !blocked && !row.busy && !loading && (
            <Callout role={liveReason ? "alert" : "status"} tone={liveReason ? "warning" : "info"}>
              {liveReason
                ? `Live 暂不可用，${liveReason}`
                : "Live 将向已授权的模型服务发送目标名称、问题、回答原文和来源地址，可能产生费用。"}
            </Callout>
          )}
          <div className="foot">
            <span>
              {row.action === "parse" ? (
                <>
                  解析对象 <code>{cap?.capture_id}</code>
                </>
              ) : (
                "保留原始尝试和失败记录"
              )}
            </span>
            {unconfirmed || (blocked && !sending) ? (
              <Button variant="default" onClick={checkStatus}>
                查询操作状态
              </Button>
            ) : (
              <div className="actions">
                {row.action === "parse" && (
                  <Select
                    aria-label="解析模式"
                    disabled={sending}
                    value={live ? "Live" : "Mock"}
                    onChange={(value) => setLive(value === "Live")}
                  >
                    <Select.Option value="Mock">Mock</Select.Option>
                    <Select.Option value="Live">Live</Select.Option>
                  </Select>
                )}
                <Button variant="primary" disabled={disabled} onClick={act}>
                  {sending
                    ? "提交中…"
                    : row.busy
                      ? states[row.state]
                      : row.readOnly
                        ? "回看中，暂不可操作"
                        : primary || "等待处理"}
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </Dialog>
  );
}
