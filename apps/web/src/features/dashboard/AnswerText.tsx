import { AnalysisEvidence, modeName } from "@/features/workbench/AnalysisEvidence";
import type { Row } from "@/features/workbench/model";
import { generalNotice, MarkedAnswer, RiskNotice } from "@/features/workbench/RiskNotice";
import { resolveVersion, useTaskDetail } from "@/features/workbench/useTaskDetail";
import { useWorkbench } from "@/features/workbench/WorkbenchProvider";
import { Button } from "@/shared/ui/Controls";
import { Callout } from "@/shared/ui/Feedback";

export function AnswerText({ row, excerpt = false }: { row: Row; excerpt?: boolean }) {
  const { snapshot, refresh } = useWorkbench();
  const { detail, loading, error, retry } = useTaskDetail(row.key, snapshot.revision);
  if (loading) return <p role="status">正在读取原文…</p>;
  if (error || !detail)
    return (
      <Callout tone="error" role="alert">
        读取原文失败。
        <Button variant="link" onClick={retry}>
          重试
        </Button>
      </Callout>
    );
  const { check, result, capture } = resolveVersion(detail, row.version);
  if (
    !detail.row.effective ||
    detail.row.version !== row.version ||
    check?.problem ||
    !result ||
    !capture
  ) {
    return (
      <Callout tone="warning" role="alert">
        无法匹配当前生效版本。
        <Button variant="link" onClick={refresh}>
          刷新工作台
        </Button>
      </Callout>
    );
  }
  const raw = capture.raw_answer;
  const notice = excerpt ? "" : generalNotice(result, raw);
  return (
    <div className="answerText">
      {!excerpt && <h3>{capture.question}</h3>}
      {!excerpt && <RiskNotice result={result} notice={notice} />}
      <p>
        {excerpt ? raw : <MarkedAnswer raw={raw} evidence={result.evidence_text} notice={notice} />}
      </p>
      <small>
        采集编号　{capture.capture_id} · 生效版本 V{row.version} · {modeName[result.model_mode]}
      </small>
      {!excerpt && (
        <>
          <h3>原文证据</h3>
          <p>{result.evidence_text}</p>
          <AnalysisEvidence result={result} capture={capture} />
        </>
      )}
    </div>
  );
}
