import { Dialog } from "@/shared/ui/Dialog";
import { answerMetrics, domainMetric, questionCaution, questionRanking } from "./model";
import "./metric-help.css";

function AnswerRules() {
  return (
    <section>
      <h3>回答表现</h3>
      <p>
        每项任务只取一条生效回答。预置结果按导入标记统计，Live 由模型判断。Mock
        解析时仅在正文出现完整采集地址才记为引用。请结合原文核对结论。
      </p>
      <dl>
        {[...Object.values(answerMetrics), domainMetric].map(({ name, rule }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{rule}</dd>
          </div>
        ))}
      </dl>
      <p>趋势按业务日统计，平台表现按平台统计。整体比例用合计的分子除以合计的分母。</p>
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
          <dd>观察时点可见的计划任务，按监测对象、平台和业务日去重，包含尚未调度的任务。</dd>
        </div>
        {monitoring && (
          <>
            <div>
              <dt>已调度</dt>
              <dd>已有任务尝试，包括仍在排队的任务。</dd>
            </div>
            <div>
              <dt>已执行</dt>
              <dd>至少一次任务尝试已开始运行或结束。</dd>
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
          <dd>取观察时点最新通过校验的版本，每项任务只计一次。待复核版本不生效，引用可为空。</dd>
        </div>
        <div>
          <dt>待恢复</dt>
          <dd>缺少有效结果且已发现问题的任务。明确失败可提前计入。正常等待和恢复中均不计入。</dd>
        </div>
        <div>
          <dt>恢复中</dt>
          <dd>问题任务已开始补采、重试或重新解析。处理失败且仍无有效结果时回到待恢复。</dd>
        </div>
      </dl>
      {monitoring && <p>各阶段按任务去重，进度均以应有任务数为分母。</p>}
    </section>
  );
}

function DeliveryTiming({ monitoring }: { monitoring: boolean }) {
  return (
    <section>
      <h3>交付时效</h3>
      <p>
        T 为业务日，按样本本地时间判断。
        {monitoring
          ? "交付状态与处理进度分别判断，后续复核不改变首次有效时间。"
          : "总览只统计待恢复任务中的临期和逾期项，恢复中单列。"}
      </p>
      <dl>
        {monitoring && (
          <>
            <div>
              <dt>未到交付日</dt>
              <dd>尚未有效完成，且早于 T+2 09:00。此时也可能已有明确失败。</dd>
            </div>
            <div>
              <dt>正常等待</dt>
              <dd>暂时没有有效结果，也没有需要恢复或正在恢复的问题。</dd>
            </div>
          </>
        )}
        <div>
          <dt>临近截止</dt>
          <dd>T+2 09:00 起至当天 12:00 前，仍未有效完成。</dd>
        </div>
        <div>
          <dt>已逾期</dt>
          <dd>T+2 12:00 起仍未有效完成。</dd>
        </div>
        {monitoring && (
          <>
            <div>
              <dt>按时交付</dt>
              <dd>在 T+2 12:00 前首次有效完成。</dd>
            </div>
            <div>
              <dt>逾期恢复</dt>
              <dd>在 T+2 12:00 或之后首次有效完成。</dd>
            </div>
          </>
        )}
      </dl>
    </section>
  );
}

function InspectionRules({ monitoring }: { monitoring: boolean }) {
  return (
    <section>
      <h3>{monitoring ? "巡检与任务列表" : "巡检结果"}</h3>
      <dl>
        {monitoring && (
          <>
            <div>
              <dt>当前问题</dt>
              <dd>
                包含待恢复和恢复中，每项任务只归入一个主要问题。排队超时和执行卡住以样本标记为准。
              </dd>
            </div>
            <div>
              <dt>巡检待恢复</dt>
              <dd>
                巡检覆盖当时可见的全部任务和报表。历史记录保留当时的问题，恢复中单列。
                当前进度只对比筛选范围内可见的任务，回到巡检之前的时点时不对比。
              </dd>
            </div>
            <div>
              <dt>历史告警</dt>
              <dd>
                巡检汇总中，重复执行按任务计，证据和引用问题按结果版本计。正常重试不算重复执行。
                列表和分类按任务去重，告警不累加到待恢复数。
              </dd>
            </div>
            <div>
              <dt>历史异常</dt>
              <dd>
                当前已有有效结果，且有重复执行、问题版本、处理失败或曾恢复记录的任务。切换列表视图不影响交付进度和巡检范围。
              </dd>
            </div>
          </>
        )}
        <div>
          <dt>报表差异</dt>
          <dd>
            按品牌、平台、业务日和快照生成时间分组。仅使用报表导入时已有的计划和预置结果，取快照生成时最新有效版本。核对应有数、有效完成数和目标提及率。目标提及率为提及各自目标的有效完成任务数
            ÷ 有效完成任务数，按百分数保留两位小数比较。
            每组差异只计一次，不计入待恢复数。单品没有独立快照，后续恢复和修正保留原差异。
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function MetricHelp({ monitoring, close }: { monitoring: boolean; close: () => void }) {
  return (
    <Dialog kind="modal metricGuide" title="指标说明" close={close} dismissOnBackdrop>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: The scrollable glossary needs keyboard focus for Page Down and End. */}
      <section className="metricRules" aria-label="指标定义与计算方式" tabIndex={0} data-first>
        <p>
          按当前筛选范围和业务观察时点统计。选择品牌时包含旗下产品，每项任务按自己的监测对象判断提及。分母为零时显示「—」。
        </p>
        {!monitoring && <AnswerRules />}
        <DeliveryRules monitoring={monitoring} />
        <DeliveryTiming monitoring={monitoring} />
        <InspectionRules monitoring={monitoring} />
        {!monitoring && (
          <section>
            <h3>值得关注的提问</h3>
            <p>
              {questionRanking}，同一条有效回答只计一次。{questionCaution}
            </p>
          </section>
        )}
      </section>
    </Dialog>
  );
}
