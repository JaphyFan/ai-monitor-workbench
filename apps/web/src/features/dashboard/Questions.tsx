import { IconArrowLeft, IconChevronRight } from "@douyinfe/semi-icons";
import Collapse from "@douyinfe/semi-ui/lib/es/collapse";
import { useState } from "react";
import { Platform } from "@/features/workbench/Common";
import { assetName, type Row, type Snapshot } from "@/features/workbench/model";
import { useWorkbench } from "@/features/workbench/WorkbenchProvider";
import { Button } from "@/shared/ui/Controls";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/Feedback";
import { GridHeader } from "@/shared/ui/GridHeader";
import { ReadPlaceholder } from "@/shared/ui/skeleton";
import { AnswerText } from "./AnswerText";
import "./details.css";

type Question = Snapshot["intents"][number] & {
  valid: number;
  absent: number;
  answers: Row[];
};

const questionMetrics = ["有效回答", "未提及", "提及未推荐"];

export function attentionQuestions(s: Snapshot) {
  // The offline plan guarantees a single intent per asset and one row per business key.
  const groups = new Map<string, Question>();
  for (const intent of s.intents) {
    groups.set(intent.asset_id, { ...intent, valid: 0, absent: 0, answers: [] });
  }
  for (const r of s.rows) {
    const group = groups.get(r.asset);
    if (!r.effective || !group) continue;
    group.valid++;
    if (!r.mentioned) group.absent++;
    if (!r.mentioned || !r.recommended) group.answers.push(r);
  }
  return [...groups.values()]
    .filter((q) => q.answers.length)
    .sort(
      (a, b) =>
        b.answers.length - a.answers.length ||
        a.absent - b.absent ||
        a.asset_id.localeCompare(b.asset_id) ||
        a.intent_id.localeCompare(b.intent_id),
    );
}

function QuestionTable({
  items,
  compact,
  open,
}: {
  items: Question[];
  compact: boolean;
  open: (id: string) => void;
}) {
  const { snapshot, readState = "ready" } = useWorkbench();
  return (
    <div className={compact ? "questionTable compact" : "questionTable"}>
      <GridHeader
        className={compact ? "questionMetricKey" : "questionRow"}
        columns={["监测提问", "监测对象", ...questionMetrics]}
      />
      {readState !== "ready" ? (
        <div className="questionEmpty">
          <ReadPlaceholder state={readState} />
        </div>
      ) : (
        !items.length && (
          <EmptyState className="questionEmpty">
            {!snapshot.hasData
              ? "暂无提问数据"
              : snapshot.rows.some((row) => row.effective)
                ? "未发现未提及或提及未推荐的回答"
                : "暂无有效回答，无法分析关注提问"}
          </EmptyState>
        )
      )}
      {items.map((q) => {
        const name = assetName(snapshot, q.asset_id);
        return (
          <Button className="questionRow" key={q.intent_id} onClick={() => open(q.intent_id)}>
            <span className="promptName">{q.question}</span>
            <span className="promptObject">{name}</span>
            <span>
              {compact && "有效回答 "}
              {q.valid}
            </span>
            <span>
              {compact && "未提及 "}
              <b>{q.absent}</b>
            </span>
            <span>
              {compact && "提及未推荐 "}
              <b>{q.answers.length - q.absent}</b>
            </span>
            <IconChevronRight aria-hidden="true" />
          </Button>
        );
      })}
    </div>
  );
}

function QuestionDetail({ q, range }: { q: Question; range: string }) {
  const { snapshot } = useWorkbench();
  const answers = q.answers.toSorted(
    (a, b) => b.day.localeCompare(a.day) || a.platform.localeCompare(b.platform),
  );
  return (
    <>
      <div className="focusQuestion">
        <small>
          {assetName(snapshot, q.asset_id)} · {q.asset_id} · {range}
        </small>
        <h2>{q.question}</h2>
        <div>
          {questionMetrics.map((name, index) => (
            <span className="questionDetailMetric" key={name}>
              {name} <b>{[q.valid, q.absent, q.answers.length - q.absent][index]}</b>
            </span>
          ))}
        </div>
      </div>
      <div className="panelHead">
        <h3>相关回答（{answers.length}）</h3>
        <small>按业务日降序</small>
      </div>
      <Collapse
        accordion
        defaultActiveKey={answers[0].key}
        lazyRender
        keepDOM={false}
        motion={false}
      >
        {answers.map((row) => (
          <Collapse.Panel
            className="focusAnswer"
            itemKey={row.key}
            key={row.key}
            header={
              <span className="answerHeading">
                <time dateTime={row.day} title={row.day}>
                  {row.day.slice(5)}
                </time>
                <Platform name={row.platform} />
                <span>{row.mentioned ? "提及未推荐" : "未提及"}</span>
                <span className="link">原文摘录</span>
              </span>
            }
          >
            <AnswerText row={row} excerpt />
          </Collapse.Panel>
        ))}
      </Collapse>
    </>
  );
}

const ranking = "按「未提及」与「提及未推荐」的合计次数降序排列";

export function Questions({ compact }: { compact: boolean }) {
  const { snapshot: s, scope } = useWorkbench();
  const questions = attentionQuestions(s);
  const [selected, open] = useState<string | null>(null);
  const question = questions.find((q) => q.intent_id === selected);
  const close = () => open(null);
  const range = [
    scope.platform,
    scope.from || scope.to
      ? scope.from === scope.to
        ? scope.from
        : `${scope.from || s.dates[0] || "不限"} 至 ${scope.to || s.dates.at(-1) || "不限"}`
      : "全部业务日",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className="questionPanel">
      <div className="panelHead">
        <h2>值得关注的提问</h2>
        <Button variant="link" onClick={() => open("")}>
          查看全部 {s.hasData ? questions.length : "—"} 条<IconChevronRight aria-hidden="true" />
        </Button>
      </div>
      <QuestionTable items={questions.slice(0, 3)} compact={compact} open={open} />
      {selected !== null && (
        <Dialog
          key={selected}
          title={question ? "回答明细" : "值得关注的提问"}
          kind="drawer questionDrawer"
          close={close}
        >
          <div className="drawerScroll">
            {question ? (
              <QuestionDetail q={question} range={range} />
            ) : (
              <>
                <div className="panelHead">
                  <h3>共 {s.hasData ? questions.length : "—"} 个提问</h3>
                  <small>
                    {assetName(s, scope.asset) || "全部监测对象"} · {range}
                  </small>
                </div>
                <small className="questionRanking">{ranking}</small>
                <QuestionTable items={questions} compact open={open} />
              </>
            )}
          </div>
          <div className="foot">
            {question ? (
              <Button variant="link" onClick={() => open("")}>
                <IconArrowLeft aria-hidden="true" />
                提问列表
              </Button>
            ) : (
              <small>是否适合推荐取决于提问意图。</small>
            )}
            <Button variant="default" onClick={close}>
              关闭
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
