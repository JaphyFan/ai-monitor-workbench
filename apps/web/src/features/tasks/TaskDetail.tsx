import { IconCopyStroked, IconQuote } from "@douyinfe/semi-icons";
import SemiButton from "@douyinfe/semi-ui/lib/es/button";
import ButtonGroup from "@douyinfe/semi-ui/lib/es/button/buttonGroup";
import Collapse from "@douyinfe/semi-ui/lib/es/collapse";
import { useEffect, useRef, useState } from "react";
import { AnalysisEvidence, modeName } from "@/features/workbench/AnalysisEvidence";
import { MissingReceipt, Pairs, Platform } from "@/features/workbench/Common";
import { assetName, type Detail, deliveryTone, stamp, states } from "@/features/workbench/model";
import { generalNotice, MarkedAnswer, RiskNotice } from "@/features/workbench/RiskNotice";
import { resolveVersion, useTaskDetail } from "@/features/workbench/useTaskDetail";
import { useWorkbench } from "@/features/workbench/WorkbenchProvider";
import { Badge, Button, Select } from "@/shared/ui/Controls";
import { Dialog } from "@/shared/ui/Dialog";
import { Callout, EmptyState } from "@/shared/ui/Feedback";
import { Toast } from "@/shared/ui/Toast";

function CompletionNotice({ detail }: { detail: Detail }) {
  const last = detail.attempts.at(-1);
  // Ignore completed history on open, including when reopening after a background run.
  const [initialCompletion] = useState(last?.state === "completed" ? last.attempt_id : undefined);
  const completed =
    !detail.row.busy &&
    last?.state === "completed" &&
    last.after_state !== "待复核" &&
    last.action &&
    last.action !== "seed" &&
    last.attempt_id !== initialCompletion
      ? last.attempt_id
      : undefined;
  const [dismissed, dismiss] = useState<string>();
  useEffect(() => {
    if (!completed || completed === dismissed) return;
    const timer = setTimeout(() => dismiss(completed), 3000);
    return () => clearTimeout(timer);
  }, [completed, dismissed]);

  if (!completed || completed === dismissed || !last) return null;
  const review = last.before_state === "有效完成";
  return (
    <Toast tone="success" close={() => dismiss(completed)}>
      {review ? "复核成功" : last.before_state === "待自动分析" ? "自动分析完成" : "恢复成功"}，
      {detail.row.version ? `V${detail.row.version} 已生效，` : ""}
      {review ? "完成数不变。" : "已计入有效完成。"}
    </Toast>
  );
}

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
  引用不匹配: "请检查引用是否重复，或无法在采集来源及回答原文中定位。",
  待复核: "结论存在歧义，本版本未计入统计。请核对原文和摘要。",
  证据不符: "原文中找不到该证据。",
};

function modelDuration(durationMs: number | null) {
  return durationMs === null ? null : `${durationMs / 1000} 秒`;
}

function describeCall(call: Detail["invocations"][number]) {
  return [modeName[call.mode], call.model, modelDuration(call.durationMs)]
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
  const { snapshot: s, submit, blocked, refresh, commandFailure, stopTracking } = useWorkbench();
  const { detail, previousDetail, error, loading, retry } = useTaskDetail(task, s.revision);
  const item = detail ?? previousDetail;
  const [selected, choose] = useState<number | "current">(),
    [copied, copy] = useState("");
  const [liveCapture, setLiveCapture] = useState<string>();
  const [sending, send] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const evidence = useRef<HTMLElement>(null);
  const noticeRef = useRef<HTMLElement>(null);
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
  const live = !!liveCapture && liveCapture === cap?.capture_id;
  useEffect(() => {
    if (liveCapture && !live) setLiveCapture(undefined);
  }, [liveCapture, live]);
  const version = result?.result_version;
  const calls = new Map(item?.invocations.map((call) => [call.attemptId, call]));
  const analyzed = item?.attempts.find((attempt) => attempt.result_version === version);
  const selectedCall = analyzed && calls.get(analyzed.attempt_id);
  const liveOption = item?.liveOptions.find((option) => option.captureId === cap?.capture_id);
  const liveReason = liveOption?.allowed
    ? ""
    : liveOption?.reason || "当前回答无法进行 Live 解析。";
  const q = s.intents.find((i) => i.asset_id === row?.asset);
  const notice = result && cap ? generalNotice(result, cap.raw_answer) : "";
  const idx =
    cap && result?.evidence_text.trim() ? cap.raw_answer.indexOf(result.evidence_text) : -1;
  const last = item?.attempts.at(-1);
  const source = s.sources.find((c) => c.platform === row?.platform);
  const recollected = item?.attempts.some(
    (a) => a.capture_id === cap?.capture_id && (a.action === "collect" || a.action === "retry"),
  );
  const problem = check?.problem || row?.problem;
  const pendingReview = last?.after_state === "待复核" && last.result_version !== version;
  const needsReview = check?.problem === "待复核";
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
    if (ok) {
      setLiveCapture(undefined);
      choose("current");
    } else setUnconfirmed(true);
    send(false);
  };
  const checkStatus = () => {
    setUnconfirmed(false);
    refresh();
    retry();
  };
  return (
    <Dialog title="任务详情" kind="drawer taskDetail" close={close}>
      {stopTracking && (
        <MissingReceipt
          stopTracking={() => {
            stopTracking();
            close();
          }}
        />
      )}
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
          <CompletionNotice key={task} detail={item} />
          <div className="drawerScroll">
            <div className="identity">
              <div className="line">
                <Platform name={row.platform} />
                <span>{assetName(s, row.asset)}</span>
                <Badge className={deliveryTone(row.delivery)}>{row.delivery}</Badge>
              </div>
              <h2>{cap?.question || q?.question}</h2>
              <Pairs
                items={{
                  业务日: row.day,
                  交付截止: stamp(row.due),
                  ...(row.first && { 首次有效: stamp(row.first) }),
                  ...(row.version && { 生效版本: `V${row.version}` }),
                }}
              />
            </div>
            {!row.readOnly && row.warnings.includes("缺少离线补采样本") && (
              <Callout tone="warning">暂无可用的补采数据。</Callout>
            )}
            {row.readOnly && (
              <Callout tone="warning">
                {row.problem && `当时的问题为${row.problem}。`}
                这项任务已有后续记录，回看时只读。可在工作台设置的「演示工具」中查看更晚的时点。
              </Callout>
            )}
            {!row.busy && last?.state === "failed" && (
              <Callout tone="error" role="alert">
                处理失败 · {last.error_code}。
                {last.error_code === "OUTCOME_UNKNOWN"
                  ? "调用结果未知，请先核对服务商记录，避免重复计费。"
                  : row.effective
                    ? "原有效版本保持生效。"
                    : row.readOnly || !primary
                      ? ""
                      : "可核对后重试。"}
              </Callout>
            )}
            {!row.busy && pendingReview && (
              <Callout tone="warning">
                V{last.result_version} 待复核，未计入统计。请选择该版本核对证据。
              </Callout>
            )}
            {!row.busy && !row.readOnly && problem && (
              <Callout tone={problem === "待复核" ? "warning" : "error"}>
                {check?.problem ? `V${version} · ${check.problem}` : row.problem}。
                {primary && reasons[problem]}
                {row.effective ? `V${row.version} 仍生效。` : ""}
              </Callout>
            )}
            {cap && (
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
            )}
            {cap ? (
              <div className="trace">
                <section>
                  <h4>采集原文</h4>
                  <div className="traceBody">
                    <p className="raw">
                      <MarkedAnswer
                        raw={cap.raw_answer}
                        evidence={result?.evidence_text ?? ""}
                        notice={notice}
                        evidenceRef={evidence}
                        noticeRef={noticeRef}
                      />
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
                        <Badge
                          className={needsReview ? "yellow" : check?.problem ? "red" : "green"}
                        >
                          {check?.problem || "校验通过"}
                        </Badge>
                      </div>
                      <div className="answerFlags">
                        <Pairs
                          items={{
                            提及目标: result.brand_mentioned ? "是" : "否",
                            推荐标记: result.recommended ? "是" : "否",
                            需核验提示: result.risk_flags.includes("needs_verification")
                              ? "需人工核验"
                              : "无",
                          }}
                        />
                      </div>
                      {(notice ||
                        !result.risk_flags.includes("needs_verification") ||
                        result.model_mode === "seed_mock") && (
                        <>
                          <small>分析摘要</small>
                          <p>{result.summary}</p>
                        </>
                      )}
                      <RiskNotice
                        result={result}
                        notice={notice}
                        locate={() =>
                          (noticeRef.current ?? evidence.current)?.scrollIntoView({
                            block: "center",
                          })
                        }
                      />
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
                      <AnalysisEvidence
                        result={result}
                        capture={cap}
                        invalid={check?.problem === "引用不匹配"}
                      />
                    </div>
                  ) : (
                    <p className="soft">尚无分析结果</p>
                  )}
                </section>
              </div>
            ) : (
              <p className="noCapture">暂无采集回答，无法进行分析。</p>
            )}
            <Collapse className="taskTrace" motion={false} lazyRender expandIconPosition="left">
              <Collapse.Panel itemKey="trace" header="技术信息">
                <div className="traceMeta">
                  <span>
                    业务键 <code>{row.key}</code>
                  </span>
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
                {q && (
                  <div className="traceMeta">
                    意图 {q.intent_id} · {q.intent_type} · {q.scenario}
                  </div>
                )}
                {cap && (
                  <>
                    <div className="traceMeta">
                      <span>
                        采集编号 <code>{cap.capture_id}</code>
                      </span>
                      <small>{stamp(cap.captured_at)}</small>
                    </div>
                    <div className="traceMeta">
                      <span>
                        {source && `${source.connector_id} · `}
                        {recollected ? "离线补采" : "离线回放"}
                      </span>
                      <span>HTTP {cap.http_status ?? "不适用"}</span>
                    </div>
                    {selectedCall && (
                      <div className="traceMeta">
                        <span>模型 {selectedCall.model ?? "—"}</span>
                        <span>耗时 {modelDuration(selectedCall.durationMs) ?? "—"}</span>
                      </div>
                    )}
                  </>
                )}
              </Collapse.Panel>
              {item.attempts.length > 0 && (
                <Collapse.Panel itemKey="history" header={`执行历史（${row.attempts} 次）`}>
                  {item.attempts
                    .slice()
                    .reverse()
                    .map((a) => {
                      const call = calls.get(a.attempt_id);
                      return (
                        <div className="attempt" key={a.attempt_id}>
                          <code title={a.attempt_id}>{a.attempt_code}</code>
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
                </Collapse.Panel>
              )}
            </Collapse>
          </div>
          {!stopTracking && (unconfirmed || (blocked && !sending)) && (
            <Callout tone="warning" role="alert">
              {commandFailure || "当前操作状态待确认，请先查询进度。"}
            </Callout>
          )}
          {!row.readOnly &&
            live &&
            row.action === "parse" &&
            !unconfirmed &&
            !blocked &&
            !row.busy &&
            !loading && (
              <Callout
                role={liveReason ? "alert" : "status"}
                tone={liveReason ? "warning" : "info"}
              >
                {liveReason
                  ? `Live 暂不可用，${liveReason}`
                  : "本机用户可对内置或导入的模拟回答手动使用 Live。重新解析会向模型服务发送目标名称、问题、回答原文和来源地址，可能产生费用。请勿发送真实数据或凭据。"}
              </Callout>
            )}
          {((!row.readOnly && (primary || row.busy)) || unconfirmed || blocked) && (
            <div className="foot">
              {row.busy && last && <Progress attempt={last} />}
              <span>
                {row.busy ? (
                  <span role="status">{states[row.state]}，关闭详情后仍会继续。</span>
                ) : row.action === "parse" ? (
                  "解析所选回答，保留原始记录"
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
                      disabled={sending || !cap}
                      value={live ? "Live" : "Mock"}
                      onChange={(value) =>
                        setLiveCapture(value === "Live" ? cap?.capture_id : undefined)
                      }
                    >
                      <Select.Option value="Mock">Mock</Select.Option>
                      <Select.Option value="Live">Live</Select.Option>
                    </Select>
                  )}
                  <Button variant="primary" disabled={disabled} onClick={act}>
                    {sending ? "提交中…" : row.busy ? states[row.state] : primary || "等待处理"}
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}
