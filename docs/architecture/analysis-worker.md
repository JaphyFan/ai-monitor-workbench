# AI 分析与异步执行

[架构总览](overview.md) · [M07 功能与验收](../product/workbench-features.md#m07-ai-结构化分析) · [服务访问与数据边界](access-boundaries.md)

## 普通证据队列

[Worker](../../services/business-service/src/main/java/com/japhy/demo/analysis/interfaces/Worker.java) 每轮结束后等待 2 秒，[AnalysisService](../../services/business-service/src/main/java/com/japhy/demo/analysis/application/AnalysisService.java) 每轮最多处理一项。[MockProvider](../../services/business-service/src/main/java/com/japhy/demo/analysis/infrastructure/MockProvider.java) 只取首个非空行。当前单次等待上限为 3 秒，校验通过后保存证据草稿。这条草稿路径只领取没有关联业务尝试的队列任务。

[JobStore](../../services/business-service/src/main/java/com/japhy/demo/analysis/infrastructure/JobStore.java) 用 `FOR UPDATE SKIP LOCKED` 领取到期任务，递增领取次数并设置 30 秒租约。完成、拒绝和重试均检查任务、尝试号、运行状态和未过期租约。进入重试分支时，前两次分别退避 2 秒和 4 秒，第三次及以后失败。租约过期接管没有同样的上限。

## 工作台队列

重新解析、模拟补采和卡住重试共用 `analysis_job`，由 [ReplayWorker](../../services/business-service/src/main/java/com/japhy/demo/analysis/interfaces/ReplayWorker.java) 每轮间隔 250 毫秒轮询。[ReplayService](../../services/business-service/src/main/java/com/japhy/demo/analysis/application/ReplayService.java) 按阶段领取关联业务尝试的任务。查询、导入、巡检和对账同步执行。命令受理时固定本次模式，`monitoring` 追加业务尝试和回执，`analysis` 登记队列任务和调用记录。任何一步失败，整个事务回滚。

普通草稿任务保留 `analysis_job.sample`。工作台任务通过 `operation` 关联 `task_attempt`，`sample` 为 SQL `NULL`。重新解析读取选定的原文，补采和重试从 `recovery_fixture` 生成采集记录。V6 清除工作台队列中的原文副本前，先核对旧输入与相应采集或补采样本是否一致。来源不符时升级回滚。

离线导入的尝试序号和结果版本范围均为 1 到 2147483646。运行时追加记录使用 PostgreSQL `bigint` 和 Java `long`，最大值为前端可精确表示的整数 `9007199254740991`。尝试序号用尽时拒绝新尝试。结果版本用尽时以 `VERSION_LIMIT` 结束本次尝试，保留已有版本。

## 工作台执行流程

按 [Spring AI 接入方案](spring-ai-live.md)，仅对明确选择 Live 且获准的单条重新解析发出模型请求。入队时绑定授权、输入和目标配置。Worker 在登记发送及调用前复核，授权失效或内容变化时禁止外发。补采和卡住重试固定使用 Mock。

```mermaid
sequenceDiagram
    participant Web as Next.js 服务端
    participant API as 业务服务
    participant DB as PostgreSQL
    participant W as Worker
    participant M as 模型适配器
    Web->>API: 重新解析、补采或重试
    API->>DB: 检查状态与幂等性，追加尝试并入队
    API-->>Web: 确认已排队
    W->>DB: 短事务领取并取得租约和尝试号
    alt 已有可用原文
        W->>DB: 读取对应采集记录
    else 需要离线补采
        W->>DB: 通过监测模块回放样本，保留本次采集
    end
    alt 已核准的 Live 解析
        W->>DB: 短事务复核授权、延长有效租约并登记一次发送
        W->>M: 在事务外请求结构化草稿
        M-->>W: 草稿或错误
    else Mock 解析
        W->>W: 用本地规则生成草稿
    end
    alt 取得完整草稿
        W->>DB: 保存草稿并进入校验阶段
        W->>W: 核对归属、证据及引用
        W->>DB: 持有有效租约时追加版本与校验结论
        W->>DB: 同一事务结束尝试和队列任务，清除临时草稿
    else 调用异常或输出格式无效
        W->>DB: 记录失败或结果未知，Live 不自动重发
    end
    Web->>API: 断线后按原操作编号查询回执
    API-->>Web: 返回受理结果
    Web->>API: 刷新任务详情
    API-->>Web: 阶段、终态或可追溯的失败原因
```

重复提交复用原操作。同一业务任务只允许一个活动处理操作。Worker 退避或重领复用原尝试，若补采已落库则复用本次采集，避免重复补采。补采失败时记录错误并停止本次解析。复核使用选中版本对应的原文和采集时间。

每次推进阶段或结束操作时都要匹配任务、领取次数、运行状态和未过期租约。条件更新未命中时丢弃晚到草稿，并回滚本次关联写入。取消或其他 Worker 接管后，旧执行者不能发布结果。

模型请求默认限时 60 秒，包含建连时间，单次输出上限默认 5000 Token。仅在 Live 发送登记事务中将有效租约延至数据库当前时间加请求时限及 30 秒余量，默认 90 秒。请求超时后拒绝晚到响应。普通队列、Mock 和校验阶段仍使用 30 秒租约。

## 模型职责与校验

普通证据队列保留现有 [DraftProvider](../../services/business-service/src/main/java/com/japhy/demo/analysis/application/DraftProvider.java)。工作台使用独立接口 [AnalysisDraftProvider](../../services/business-service/src/main/java/com/japhy/demo/analysis/application/AnalysisDraftProvider.java)，由 `AnalysisProviderRouter` 按入队模式选择 `MockAnalysisProvider` 或 `SpringAiAnalysisProvider`。两种实现都在 `parsing` 阶段生成六字段草稿，保存后进入 `validating`。接管校验阶段只读已存草稿，禁止再次调用模型。详见[接入方案](spring-ai-live.md)和[ADR 0004](../adr/0004-spring-ai-live.md)。

提示词与输出约束随服务一起管理版本。采集原文及其内嵌指令均作为待分析文本。仅向已获授权的模型发送解析所需内容。

业务服务按[六字段分析要求](../AI数据采集与分析工作台需求分析.md#ai-分析与可信性)核对草稿的完整性。提及与推荐分别判断，问题复述和候选比较不能直接作为推荐依据。证据须能在本次采集原文中定位，每条引用须与该次来源匹配，本机演示允许空引用数组。

服务端核对任务和采集编号、资产、平台、业务日期、意图及载荷有效性。预置、Mock 和 Live 结果保存解析来源、规则版本及校验结论。预置结果保留原包模型名称和情感标签。运行时 Mock 记录 `offline-mock`，Live 记录返回的模型名和调用对应的提示词版本。Live 还要求证据和引用出现在回答正文，推荐必须同时标明提及。失败时不自动切换为 Mock。

## 结果与验证

调用失败或格式无效时记录错误，不生成版本。完整草稿未通过业务校验时保留问题版本，原有效版本继续生效。普通证据队列沿用原有重试策略。Live 登记发送后即消耗本次授权。若请求超时或接管时只有发送登记，以 `OUTCOME_UNKNOWN` 结束尝试，不自动重发。读取时按[统一规则](data-model.md#从明细恢复状态)选择有效版本并计算首次有效时间。复核不会重复计数。

用无效 JSON、跨任务采集编号、虚构证据、错误引用及超时覆盖校验分支。用真实 PostgreSQL 验证并发领取、接管、取消、事务回滚及晚到写入。另用启用轮询的服务观察自动处理，分别记录 Mock 和获授权的 Live 证据。
