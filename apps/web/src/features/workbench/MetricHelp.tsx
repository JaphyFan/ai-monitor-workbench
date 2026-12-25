import { Dialog } from "@/shared/ui/Dialog";
import { answerMetrics } from "./model";
import "./metric-help.css";

function AnswerRules() {
  return (
    <section>
      <h3>回答表现</h3>
      <p>按当前筛选范围统计，每个对象、平台和业务日只计一条有效回答。分母为零时显示「—」。</p>
      <dl>
        {Object.values(answerMetrics).map(({ name, rule }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{rule}</dd>
          </div>
        ))}
      </dl>
      <p>趋势按业务日统计，平台表现按平台统计。整体提及率按合计数计算。</p>
    </section>
  );
}

function DeliveryRules({ monitoring }: { monitoring: boolean }) {
  return (
    <section>
      <h3>{monitoring ? "任务交付进度" : "任务交付"}</h3>
      <dl>
        <div>
          <dt>完成率</dt>
          <dd>有效完成任务数 ÷ 应有任务数</dd>
        </div>
        <div>
          <dt>应有任务</dt>
          <dd>每个监测对象、平台和业务日的组合计一项计划任务。</dd>
        </div>
        {monitoring && (
          <>
            <div>
              <dt>已调度</dt>
              <dd>已有采集尝试，包括仍在排队的任务。</dd>
            </div>
            <div>
              <dt>已执行</dt>
              <dd>至少一次采集尝试已开始运行或结束。</dd>
            </div>
            <div>
              <dt>已采集</dt>
              <dd>已收到归属正确、数据有效且原文非空的回答。</dd>
            </div>
            <div>
              <dt>已分析</dt>
              <dd>已有结构化分析结果，可能尚未通过校验。</dd>
            </div>
          </>
        )}
        <div>
          <dt>有效完成</dt>
          <dd>至少一个结果通过校验。同一任务重试多次也只计一次。</dd>
        </div>
        <div>
          <dt>待恢复</dt>
          <dd>缺少有效结果且已发现问题的任务。恢复成功前仍计入。</dd>
        </div>
        {!monitoring && (
          <>
            <div>
              <dt>临近截止</dt>
              <dd>已到巡检时间，尚未到交付截止时间，且仍未有效完成。</dd>
            </div>
            <div>
              <dt>已逾期</dt>
              <dd>已到交付截止时间，仍未有效完成。</dd>
            </div>
          </>
        )}
      </dl>
      {monitoring && <p>各阶段进度均以应有任务数为分母。分母为零时完成率显示「—」。</p>}
    </section>
  );
}

export function MetricHelp({ monitoring, close }: { monitoring: boolean; close: () => void }) {
  return (
    <Dialog kind="modal metricGuide" title="指标说明" close={close} dismissOnBackdrop>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: The scrollable glossary needs keyboard focus for Page Down and End. */}
      <section className="metricRules" aria-label="指标定义与计算方式" tabIndex={0} data-first>
        {!monitoring && <AnswerRules />}
        <DeliveryRules monitoring={monitoring} />
        {monitoring ? (
          <section>
            <h3>巡检与任务列表</h3>
            <dl>
              <div>
                <dt>待恢复原因</dt>
                <dd>按当前主要问题归类。排队超时和执行卡住以样本标记为准。</dd>
              </div>
              <div>
                <dt>巡检待恢复</dt>
                <dd>巡检当时发现的待恢复任务数，可能与处理后的清单不同。</dd>
              </div>
              <div>
                <dt>历史告警</dt>
                <dd>
                  不同版本和告警类型可能重复计数，不累加到待恢复数。正常重试不直接判为重复执行。
                </dd>
              </div>
              <div>
                <dt>报表差异</dt>
                <dd>
                  按品牌、平台和业务日核对快照生成时的有效明细。每组有差异的快照计一次，不计入待恢复数。
                </dd>
              </div>
              <div>
                <dt>历史异常</dt>
                <dd>包括已恢复的异常任务。切换列表视图不影响交付进度和巡检范围。</dd>
              </div>
            </dl>
          </section>
        ) : (
          <section>
            <h3>值得关注的提问</h3>
            <p>按「未提及」与「提及未推荐」的合计次数降序排列，同一条有效回答只计一次。</p>
          </section>
        )}
      </section>
    </Dialog>
  );
}
