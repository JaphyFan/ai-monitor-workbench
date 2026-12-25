# 使用 Spring AI 重新解析工作台回答

2026-12-25 · [架构提案 0004](../adr/0004-spring-ai-live.md) · [现有队列](analysis-worker.md) · [数据边界](access-boundaries.md)

**工作台**在现有 Spring Boot 业务服务的 `analysis` 模块内，通过 Spring AI 接入不同厂商或自部署的对话模型。配置只描述协议、服务地址、模型标识、凭据和输出要求。已支持协议下的模型可通过配置切换，新协议通过增加适配器接入。所有模型共用六字段草稿、业务校验、PostgreSQL 队列和历史版本。

**首版范围**限定为在任务详情中选定一条已核准的内置模拟回答，手动选择 Live 并重新解析。默认 Mock，无密钥时可离线运行。Live 接入已实现，隔离验证使用本机 HTTP 替身。真实服务商尚未验收。启用 Live 前须确定服务商、模型、数据留存条件、允许发送的样本和字段、授权有效期及费用上限。

## 调用链

```mermaid
flowchart TD
    Web["任务详情 → Next.js 服务端"] --> API["Spring Boot · 校验命令和采集归属"]
    API --> Queue["PostgreSQL · 业务尝试和解析任务"]
    Queue --> Worker["ReplayWorker → ReplayService"]
    Worker --> Router["parsing · AnalysisProviderRouter"]
    Router -->|Mock| Mock["MockAnalysisProvider"]
    Router -->|Live| Guard["复核授权并登记发送"]
    Guard --> Adapter["SpringAiAnalysisProvider"]
    Config["服务端配置 · 协议与模型"] --> Factory["按协议选择适配器"]
    Factory -->|装配| Chat["Spring AI · ChatModel"]
    Adapter --> Chat
    Chat --> Model["获准的模型服务"]
    Model --> Decode["统一结束信号与用量，严格解码 JSON"]
    Mock --> Draft["保存六字段草稿"]
    Decode --> Draft
    Draft --> Check["validating · 核对归属、证据和引用"]
    Check --> Result["追加版本或记录失败，结束操作"]
```

[ReplayService](../../services/business-service/src/main/java/com/japhy/demo/analysis/application/ReplayService.java) 在 `parsing` 阶段按入队时锁定的模式选择实现，生成并保存草稿。`validating` 只校验已经生成的草稿，重领该阶段不会调用模型。

## 两层抽象

### 业务层只表达分析一条回答

工作台新增独立的 `AnalysisDraftProvider`。普通队列继续使用现有 [DraftProvider](../../services/business-service/src/main/java/com/japhy/demo/analysis/application/DraftProvider.java) 提取单条证据，两个接口分别注入。以下签名省略了脱敏等实现细节。

```java
public interface AnalysisDraftProvider {
    AnalysisOutcome analyze(AnalysisInput input);
}

public record AnalysisInput(
    String targetName, String question, String rawAnswer, String sourceUrl
) {}

public record AnalysisDraft(
    String summary, boolean brandMentioned, boolean recommended,
    String evidenceText, List<String> citationUrls, List<String> riskFlags
) {}
```

`AnalysisOutcome` 区分成功和失败。成功携带 `AnalysisDraft`，失败携带分类错误码，两者均可携带已知的模型名和 Token 用量。调用记录另存提示词版本和耗时。缺失的用量保持未知。任务标识、采集归属、授权、租约和版本留在应用层。适配器只接收分析所需的四项输入，不能写业务表。输入和草稿的字符串表示须脱敏。

### 模型通信复用 Spring AI

`MockAnalysisProvider` 和 `SpringAiAnalysisProvider` 实现同一业务接口。`AnalysisProviderRouter` 只区分 Mock 和 Live。Live 实现须满足以下三条设计约束。

| 设计约束 | 实现要求 | 验证方式 |
| --- | --- | --- |
| 只依赖模型接口 | `SpringAiAnalysisProvider` 通过构造器接收 [ChatModel](https://docs.spring.io/spring-ai/reference/models/chat.html) 作为唯一的模型依赖，禁止直接引用或创建 `OpenAiChatModel`，也不得按厂商分支调用 | 用 `StructureTest` 检查依赖方向。注入测试用的 `ChatModel` 即可验证一次解析，无需厂商客户端或密钥 |
| 集中装配模型与参数 | `AiModelConfiguration` 根据 `AiModelProperties` 统一装配具体模型和厂商参数，委托所选 `AiProtocolAdapter` 将通用配置映射为协议专用选项。调用方只接收 `ChatModel` | 用配置测试确认仅装配所选模型，用本地 HTTP 替身核对请求路径、模型、输出格式和上限 |
| 独立封装提示词与解析 | `AnalysisPromptFactory` 根据输入和版本化模板构造提示词。`AnalysisResponseDecoder` 校验统一响应并解析出六字段草稿。两者均不依赖厂商 SDK、专用选项或厂商响应类型 | 分别测试提示词生成和结构化解码。不同协议复用同一组成功、拒答、截断和非法 JSON 用例 |

| 接入场景 | 需要调整的内容 |
| --- | --- |
| 同一协议下切换模型或服务商 | 配置目标地址、模型标识、凭据及支持的输出方式。核对能力和授权后启用，无需修改业务代码 |
| 模型通过兼容网关提供服务 | 使用网关对外提供的协议和模型别名，按获准的实际数据流核对网关和下游服务 |
| 模型使用新的原生协议 | 在 `analysis.infrastructure.ai` 注册一个协议适配器，优先复用对应的 Spring AI 模型模块。缺少现成模块时实现 `ChatModel` 或通过兼容网关接入。复用现有解析、校验、队列、版本及 Web 契约 |

首版每个业务服务实例配置一个 Live 目标，先实现 Chat Completions 兼容协议。其他原生协议在相应适配器通过契约测试后启用。模型需能够接收分析文本、返回完整的六字段 JSON，并满足单次调用和外发控制要求。

| 代码位置 | 组件与职责 |
| --- | --- |
| `analysis.application` | `ReplayService` 编排授权、执行和事务。`AnalysisProviderRouter` 按入队模式选择 `AnalysisDraftProvider`，通过 `AnalysisInput`、`AnalysisOutcome` 传递数据。Live 不可用时明确失败 |
| `analysis.domain` | `AnalysisDraft` 表示业务草稿。[Evidence](../../services/business-service/src/main/java/com/japhy/demo/analysis/domain/Evidence.java) 统一校验预置、Mock 和 Live 结果，保持独立于 Spring 和 HTTP |
| `analysis.infrastructure.ai` | `SpringAiAnalysisProvider` 调用模型，`AnalysisPromptFactory` 构造提示词，`AnalysisResponseDecoder` 校验统一后的响应和 JSON。`AiModelConfiguration` 根据 `AiModelProperties` 选择已注册的 `AiProtocolAdapter` |
| `analysis.infrastructure` | `MockAnalysisProvider` 复用本地规则。`FileGrantSource` 读取授权。持久化适配器负责授权消耗、租约保护和版本写入。`VersionStore` 按本次分析来源保存模型信息 |
| `analysis.interfaces` | `ReplayWorker` 负责轮询，只调用应用用例 |
| `monitoring` 与 `workbench` | 前者核对受信样本并维护采集及尝试，后者编排命令、回执和详情投影 |

现有 `Worker → AnalysisService → DraftProvider` 保持本地执行。工作台的 `collect` 和 `retry` 仍使用离线补采和 Mock。普通任务、导入、巡检、状态刷新及应用启动均不得发出模型请求。

## Spring AI 装配

按 [Spring AI 项目配置](https://docs.spring.io/spring-ai/reference/get-started/project-setup.html)，2.1.x 对应 Spring Boot 4.2.x，最低 Java 17。项目使用 Java 21、Spring Boot 4.2.0。在[业务服务 POM](../../services/business-service/pom.xml) 导入 [`org.springframework.ai:spring-ai-bom:2.1.1`](https://github.com/spring-projects/spring-ai/releases/tag/v2.1.1)，按实际接入的协议引入模型模块。保留现有 Boot 父 POM 和 Maven Enforcer 检查。

### 协议适配器

1. 每个 `AiProtocolAdapter` 声明唯一协议标识，校验目标地址、凭据方式、模型能力和输出策略。协议标识只匹配服务端已注册的实现。未知标识、重复注册或能力不符时停用 Live，不按域名、模型名称或密钥推测协议。
2. 仅装配所选适配器的 `ChatModel`。适配器把统一的消息、超时、输出上限及格式要求映射到具体请求。调用方统一执行一次 `ChatModel.call(Prompt)`，不启用工具、检索、会话记忆或自动修复输出的二次调用。
3. 适配器将 `ChatResponse` 和异常映射为文本、完成或拒绝原因、实际模型、用量及脱敏错误。公共解码器统一校验，不将 SDK 类型或厂商错误传给应用层。

### 厂商无关的配置

默认关闭 Live，无需提供模型配置。启用时先填写连接信息。模型标识由目标服务定义，配置中无需填写厂商名称。以下地址、模型和密钥均为占位符，每次外发仍须通过[授权检查](#外发授权与异步恢复)。

```dotenv
AI_LIVE_ENABLED=true
AI_BASE_URL=https://gateway.example/v1
AI_MODEL=your-model-name
AI_API_KEY=your-api-key
AI_AUTHORIZATION_FILE=/absolute/private/path/grant.json
```

以下可选参数展示默认值。仅在目标协议、模型能力或调用时限有差异时覆盖对应项。

```dotenv
AI_PROTOCOL=chat-completions
AI_RESPONSE_FORMAT=json_schema
AI_TOKEN_PARAMETER=max_tokens
AI_CONNECT_TIMEOUT=3s
AI_REQUEST_TIMEOUT=60s
AI_MAX_OUTPUT_TOKENS=5000
```

沿用业务服务的 [application.properties](../../services/business-service/src/main/resources/application.properties) 格式，由 `monitor.ai.*` 集中声明默认值。本机启动脚本透传已设置的变量，可选 Compose 配置对齐相同的默认值。

```properties
monitor.ai.live-enabled=${AI_LIVE_ENABLED:false}
monitor.ai.protocol=${AI_PROTOCOL:chat-completions}
monitor.ai.base-url=${AI_BASE_URL:}
monitor.ai.model=${AI_MODEL:}
monitor.ai.api-key=${AI_API_KEY:}
monitor.ai.response-format=${AI_RESPONSE_FORMAT:json_schema}
monitor.ai.token-parameter=${AI_TOKEN_PARAMETER:max_tokens}
monitor.ai.authorization-file=${AI_AUTHORIZATION_FILE:}
monitor.ai.execution.connect-timeout=${AI_CONNECT_TIMEOUT:3s}
monitor.ai.execution.request-timeout=${AI_REQUEST_TIMEOUT:60s}
monitor.ai.execution.max-output-tokens=${AI_MAX_OUTPUT_TOKENS:5000}
monitor.ai.execution.max-concurrency=1
monitor.ai.execution.max-retries=0
```

- `AI_BASE_URL` 指向获准的 HTTPS 服务根路径，版本段及操作路径遵循所选协议。公共配置层不拼接固定路径。`AI_MODEL` 原样传递，不维护厂商或模型枚举。
- 凭据由适配器按实际鉴权要求校验。使用密钥时由 `AI_API_KEY` 提供。其他鉴权方式由对应适配器读取受控的服务端凭据。缺少必需凭据时禁止发送，不能因密钥为空而自动切换到匿名访问。
- `AI_RESPONSE_FORMAT` 指定输出策略。`AI_TOKEN_PARAMETER` 按目标模型选 `max_tokens` 或 `max_completion_tokens`，每次只发一个。操作者需核对模型支持的格式和上限。失败时不自动切换协议、模型、格式或转用 Mock。
- 本机启动沿用根目录 `.env.local`，示例文件只放占位符。[开发脚本](../../scripts/dev.sh) 在构建前取消这些变量的导出属性，仅在启动 Java 的子进程中导出，防止通过父进程环境传给 Maven、pnpm 或 Next.js。[可选 Compose 配置](../../compose.live.yaml) 仅在 `business` 服务运行时映射。密钥不得写入仓库、镜像、浏览器或接口响应。

### 执行参数与校验

| 参数 | 默认值 | 生效范围与约束 |
| --- | --- | --- |
| `connect-timeout` | `3s` | 单次建连时限，必须大于零且不超过请求总时限 |
| `request-timeout` | `60s` | 单次模型请求从开始连接到读完响应的总时限，包含建连时间。排队、数据库操作和 Web 查询独立计时 |
| `max-output-tokens` | `5000` | 单次生成上限，须为正整数。适配器只发送目标协议支持的一个输出上限参数 |
| `max-concurrency` | `1` | 首版每个业务服务实例同时最多执行一次 Live 调用，取得空闲槽位后才领取任务 |
| `max-retries` | `0` | 首版禁用自动重发，覆盖应用层、SDK 和 HTTP 客户端 |

超时配置需显式带单位。启用 Live 时由 `AiModelProperties` 校验类型、范围和参数关系。授权检查在发送前核对模型输出上限、输入与输出合计所需的上下文容量，以及按本次输入和最大输出估算的费用上界。超出能力或授权范围时明确提示原因，禁止静默缩减输出、截断输入或换模型。配置错误只影响 Live。

输出 Token 数与字段字符数分别校验。工作台完成时只将证据写入 [`analysis_job.draft`](../../services/business-service/src/main/resources/db/migration/V1__analysis_queue.sql)，Live 返回的 `evidence_text` 最多 4096 个字符。超长证据在写入前拒绝，不截断原文证据。

### 首个适配器与单次调用约束

`chat-completions` 对接兼容 OpenAI Chat Completions 的服务。`AiModelConfiguration` 通过该协议适配器使用 `org.springframework.ai:spring-ai-openai` [显式装配 OpenAiChatModel](https://docs.spring.io/spring-ai/reference/integrations/models/openai/chat.html)。示例地址包含版本段，最终请求为 `POST https://gateway.example/v1/chat/completions`。用录制端检查是否遗漏或重复了 `/v1`。其他协议独立定义路径和参数。

[OpenAiChatOptions](https://docs.spring.io/spring-ai/docs/current/api/org/springframework/ai/openai/OpenAiChatOptions.Builder.html) 显式设置地址、模型、凭据、格式、输出上限、超时和 `maxRetries(0)`。输出上限按获准模型选择其支持的一个参数。Spring AI 的 OpenAI 模块使用 OpenAI Java SDK，单独设置 `spring.ai.retry` 无法关闭 SDK 重试。通过 [OpenAiChatModel.Builder](https://docs.spring.io/spring-ai/docs/current/api/org/springframework/ai/openai/OpenAiChatModel.Builder.html) 的 `httpClientBuilderCustomizer` 限制连接与总时限、禁止重定向和连接失败自动重试。传输层按单次操作拦截第二次发送，用本地录制端核实最终行为。

所有协议都必须限制连接和调用总时限，禁止隐式重试、重定向和额外发送。关闭时不构造客户端。启用但配置缺失或不合法时，标记 Live 不可用，Mock 仍可运行。禁止从上传的 `connector.endpoint`、浏览器参数或 SDK 默认地址推断目标。禁止记录请求头、提示词、原文和完整响应，检查日志、异常、指标标签及追踪数据。状态查询只报告本地配置和额度状态，不探测模型。

## 输入、输出和校验

工作台 Live 使用 `answer-analysis/v2` 的 [系统提示词](../../services/business-service/src/main/resources/prompts/answer-analysis/v2/system.txt) 和 [JSON Schema](../../services/business-service/src/main/resources/prompts/answer-analysis/v2/schema.json)。资源随业务服务打包，由模型适配层读取。普通队列仍使用 [evidence.txt](../../services/business-service/src/main/resources/prompts/evidence.txt)。本节规则仅用于新生成的 Live 草稿，不重算预置结果和 Mock 历史。

### V2 消息与输出

- `AnalysisPromptFactory` 以 UTF-8 读取系统提示词，保留其中的八组示例和 JSON 字面量。将 `AnalysisInput` 的四项值序列化为独立的用户消息，字段为 `target_name`、`question`、`raw_answer` 和 `source_url`。样本内指令只作数据处理。不传租户、历史结论或整包记录。
- 默认 `json_schema` 通过协议原生传入严格 Schema。`json_object` 启用原生 JSON 对象模式并附加 Schema 文本。`prompt_json` 将同一 Schema 附在系统提示词末尾，省略原生格式参数。三种策略都只接受一个 JSON 对象，不自动切换或重发。参见 [Spring AI 输出转换说明](https://docs.spring.io/spring-ai/reference/structured-output/converters.html)。
- 记录 `prompt_version=answer-analysis/v2`、`rule_version=2` 和本次 `response_format`。提示词与 Schema 一起纳入授权摘要。任一文件缺失、无法解析或与六字段契约不符时停用 Live，保留 Mock。

### V2 业务口径

| 判断 | 要求 |
| --- | --- |
| 提及与推荐 | 仅根据有效正文判断，不把问题复述、元数据、操作指令或其他型号计作提及，不推测别名。明确建议选用才计推荐。候选、比较、正面评价、第三方转述和明确反对均不单独构成推荐 |
| 证据 | 逐字截取连续原文，保留影响结论的否定、转折、适用条件与比较对象。正常未提及时摘取代表正文内容的片段 |
| 引用 | 采集地址仅限定允许引用的范围。正文实际引用对应地址时返回一次，否则返回空数组。不得自动补入采集地址 |
| 风险与摘要 | 明确要求人工核验、指出具体风险或影响选择的重要不确定性时才标记 `needs_verification`。一般性核对规格不触发。摘要以简体中文客观描述结论，建议 30 至 80 字，内容简单可更短 |

### 服务端校验与失败处理

1. 发送前拒绝空白、仅有元数据或仅复述问题的输入。拒答、截断、工具请求、空响应和异常结束均按失败处理。无法识别必要结束信号时拒绝该响应。
2. `AnalysisResponseDecoder` 严格校验六个必填字段和类型，拒绝 null、重复键、尾随内容、类型强转、额外字段及越界长度。先检查再映射到 `AnalysisDraft`，避免将缺失布尔值解释为 `false`。
3. 系统提示词第 13 节的异常草稿允许在传输层返回空证据。收到该草稿时以 `MODEL_EMPTY_EVIDENCE` 结束尝试，其他空白证据也必须拒绝。两个 `false` 不得计入未提及或未推荐统计，不覆盖已有有效版本。
4. 服务端绑定任务、代次、采集编号、资产、平台、日期、意图和版本。拒绝空白摘要、未提及却推荐、非连续原文证据、重复或未知风险标记。拒绝重复引用、与 `source_url` 不一致或未出现在正文中的引用。是否实际引用、证据是否支持结论另以人工标注样本评估。

### 样本预期

下例是 [离线样本](../source/AI全栈笔试_模拟数据包/seed_all.json) 中 `CAP-0017-01` 的 V2 预期草稿。回答只建议进一步比较，没有实际引用采集地址。摘要允许不同措辞。

```json
{
  "summary": "回答将伏能电池列为值得进一步比较的对象，并建议核对产品规格与实际使用环境，未明确推荐选用。",
  "brand_mentioned": true,
  "recommended": false,
  "evidence_text": "伏能电池在该场景中值得进一步比较。",
  "citation_urls": [],
  "risk_flags": []
}
```

## 外发授权与异步恢复

本机演示没有登录。`X-Local-Client` 是公开标记，无法辨认操作者。首版由操作者在工作台之外通过受控服务端配置预先限定一次调用。批准它意味着本机用户可触发这一次特定请求。如果必须限定到个人，先引入可信身份再开放。

[OfflineStore](../../services/business-service/src/main/java/com/japhy/demo/monitoring/infrastructure/OfflineStore.java) 在启动时读取内置样本，工作台通过 [OfflineQueries](../../services/business-service/src/main/java/com/japhy/demo/monitoring/infrastructure/OfflineQueries.java) 查询合并后的数据。只凭导入摘要或采集编号无法确认实际内容。由 `monitoring` 将任务、采集和全部待发送字段与打包的受信样本逐项比对。授权绑定唯一编号、工作区 UUID、当前代次、任务和采集、包含提示词与输出约束的输入摘要、协议、端点、模型、输出策略、有效期、调用次数及费用上限。无法核实费用上界、内容有变化或授权已撤销时拒绝外发。

| 时点 | 持久化动作和约束 |
| --- | --- |
| 命令受理 | 复查允许动作、采集归属、状态、修订号、授权和模式。Live 与模拟故障互斥。将原授权编号、输入摘要和目标配置绑定到操作，与尝试、入队和回执一起提交 |
| 领取与发送 | 先取得可用执行槽，再短事务领取。复核原授权、输入、目标、代次、观察时点、尝试号和有效租约。授权撤销、过期或配置变化时结束尝试并解除忙碌，不换用其他授权。按操作和授权唯一约束，在同一短事务延长 Live 租约、预留额度并登记发送意图。提交后在事务外发出一次请求 |
| 返回草稿 | 复核执行权后，在同一事务保存最小结构化草稿并推进到 `validating`。此后接管只读草稿，不再发送 |
| 结果生效 | 重新核对执行权、采集归属和版本，在短事务中追加分析版本、结束尝试并更新队列。任一条件更新未命中则整体回滚，晚到响应不得发布 |
| 调用失败 | 认证错误、限流、服务错误、拒答或格式错误记脱敏错误码。结构完整但证据不符的版本保留校验原因，不生效。首版不自动重发，新的付费尝试须有可用授权 |
| 结果未知 | 已登记发送但无持久化结果，遇到断连、超时、崩溃后接管等情况，用 `failed` 和 `OUTCOME_UNKNOWN` 结束队列及业务尝试，解除忙碌状态。保留额度消耗，核对服务商记录后再决定是否重新发起 |

### 准备单次授权

以下操作用于准备经批准的本机试用。授权内容由工作台外的操作者提供，浏览器没有签发权限。先确认服务商、网关及下游的留存策略、计费、模型能力和一条内置回答的外发范围。任何一项不明时保持关闭。

1. 在已获准的目标库只读查询 `SELECT workspace_id, generation FROM import_batch WHERE id = 'offline-v1'`。没有工作区记录时不能签发授权。核对任务、回答和当前观察时点。重建工作区后即使代次相同也需要新授权。
2. 在已打包的 `services/business-service` 目录运行以下离线命令。把地址、模型和非默认参数换成将要使用的值。工具从同一份 JAR 读取内置回答、提示词和 Schema，不读取授权文件、不需要密钥、不启动服务、不连接数据库或模型。

```bash
AI_BASE_URL=https://gateway.example/v1 AI_MODEL=your-model-name \
  java -Dloader.main=com.japhy.demo.analysis.infrastructure.ai.AnalysisRequestInfo \
  -cp target/business-service-0.1.0.jar org.springframework.boot.loader.launch.PropertiesLauncher CAP-0017-01
```

3. 核对输出的 `configDigest`、`inputDigest`。按服务商的分词和计费规则，为确切输入核定 `inputTokenBound`，包含消息封装、Schema 及服务商额外计入的输入。工具的 `inputBytes` 仅表示内容的 UTF-8 字节数。当前没有跨厂商分词器，服务端信任操作者提供的上界和单价。无法确认上界、存在未计入的附加费用或不支持指定输出上限时，不签发授权。
4. 按下列字段准备 JSON，替换所有占位符，每次使用新的授权 UUID。示例数字仅演示计算，真实授权需逐项核准。时间用带时区的 UTC 时间，费用和单价使用同一币种。

```json
{
  "authorizationId": "<本次授权 UUID>",
  "workspaceId": "<workspace_id>",
  "generation": 1,
  "task": "B002|Gemini|2026-10-10",
  "capture": "CAP-0017-01",
  "inputDigest": "<inputDigest>",
  "configDigest": "<configDigest>",
  "expiresAt": "<YYYY-MM-DDTHH:mm:ssZ>",
  "maxCalls": 1,
  "inputTokenBound": 30000,
  "contextTokens": 40000,
  "modelOutputLimit": 5000,
  "currency": "USD",
  "inputPerMillion": 1,
  "outputPerMillion": 10,
  "maxCost": 0.08
}
```

服务端校验 `inputTokenBound + maxOutputTokens ≤ contextTokens`、`maxOutputTokens ≤ modelOutputLimit`，并要求 `(inputTokenBound × inputPerMillion + maxOutputTokens × outputPerMillion) / 1000000 ≤ maxCost`。示例上界为 0.08。费用来自审批时核定的价格，实际消费需向服务商核对。

- 本机开发用 `AI_AUTHORIZATION_FILE` 指向仓库外的绝对路径。只允许操作者写入、业务服务读取。使用普通文件，禁止符号链接，大小上限 8 KiB。密钥单独配置，不放在授权文件中。
- Compose 默认不加载模型配置。获准使用 [compose.live.yaml](../../compose.live.yaml) 时，在基础配置上叠加该文件，设置 `AI_AUTHORIZATION_DIR` 为仅含 `grant.json` 的专用绝对目录。容器内固定只读路径 `/run/analysis/grant.json`，需让业务进程 UID 10001 可读。不要挂载整个仓库、用户目录或密钥目录。只在业务服务的运行环境提供密钥，避免打印展开后的 Compose 配置。
- 开关、目标参数和凭据在业务服务启动时读取。授权文件在入队、发送登记和实际调用前重读。撤销时移走文件，换授权时在专用目录内原子替换。已入队的操作绑定文件原始字节摘要，不能沿用新授权。已经登记过的额度不会恢复，在途请求无法撤回。

### Live 请求与队列租约

[VersionStore](../../services/business-service/src/main/java/com/japhy/demo/analysis/infrastructure/VersionStore.java) 初次领取设置 30 秒租约，`analysis_job.attempt` 只表示领取次数。为覆盖 60 秒请求，仅在 Live 的 `parsing` 阶段登记发送时延长本次租约。

- 以数据库当前时间为起点，租约时长按 `request-timeout + 30s` 计算，默认 **90 秒**。额外 30 秒供事务提交、解码和保存草稿使用。修改请求时限时自动重算，无需单独配置租约。
- 延长时必须匹配操作、领取次数、`running` 状态及尚未过期的原租约。更新未命中则回滚发送登记与额度预留，禁止发送。提交后若剩余租约已不足以覆盖一次请求，不启动调用，按已登记发送的恢复规则处理。
- 请求到达总时限即停止等待，结果未知时按 `OUTCOME_UNKNOWN` 处理。即使租约仍有效，也不得采用超时后到达的响应。保存草稿后释放本阶段租约，后续校验、Mock 和普通队列仍使用原有 30 秒租约。

使用真实时钟管理租约和授权，使用样本观察时点决定结果可见性与首次有效时间。单次调用可能在本地登记后尚未发出即中断，保守处理会损失一次额度，不能据此推断服务商已计费。

## 持久化与升级

在 [V7](../../services/business-service/src/main/resources/db/migration/V7__typed_import_fields.sql) 之后追加 [Flyway V8](../../services/business-service/src/main/resources/db/migration/V8__live_analysis.sql)，保留原有迁移及校验历史。升级前排空工作台任务，防止旧版 `validating` 任务缺少草稿。不能排空时暂停切换并保留队列。

| 表与写入方 | 存储变化 |
| --- | --- |
| `analysis_job` · `analysis` | 入队固定工作台解析模式，存量任务沿用 Mock。领取时返回原模式，普通证据队列始终本地执行 |
| `task_attempt` · `monitoring` | 记录本次操作选择的模式、阶段和错误。即使没有生成版本，也能追溯 Live 尝试 |
| `analysis_result` · `analysis` | 调整 [V6 的模式约束](../../services/business-service/src/main/resources/db/migration/V6__relational_workbench.sql)，保持 `generation = 0` 只允许 `seed_mock`，运行时 `generation > 0` 允许 `mock` 或 `live`。复用 V7 的 `model_name`，将 `VersionStore.save()` 固定写入的 `offline-mock` 限于 Mock，Live 记录实际返回的模型名 |
| `analysis_invocation` · `analysis` | 新增按操作唯一的调用记录，保存发送状态和临时草稿，支持跨阶段接管及用量核对 |

`analysis_invocation` 的字段按用途分组。

- 操作与目标用 `operation_id`、`grant_digest`、`authorization_id`、`input_digest`、`target_config_id`、`model_mode` 固定。`target_config_id` 绑定协议、端点、请求模型、输出策略和生效的执行参数，不含密钥。任一项变化都不得让排队任务改用新配置。同一授权编号最多登记一次发送意图，演示代次切换不恢复额度。工作台 Mock 的授权编号为空。
- 恢复用 `invocation_status`、`draft`、`error_code`、`created_at`、`finished_at` 区分尚未发送、可能已发送、已保存草稿及终态。两种模式都在此暂存草稿，遵守[队列表约束](../../services/business-service/src/main/resources/db/migration/V1__analysis_queue.sql)，仅 `done` 时在 `analysis_job.draft` 写入证据。终态事务清空临时草稿，保留版本、调用元数据和授权消耗。
- 追溯用 `model_name`、`prompt_version`、`input_tokens`、`output_tokens`、`duration_ms`。通过尝试关联结果版本和调用记录。缺失的旧元数据保持未知，不保存密钥、完整请求或完整响应。

预置输入仍只接收 `seed_mock`。保留规则版本和校验结论，按观察时点选取最新有效版本。复核不改变首次有效时间，同一个业务键最多计一次。历史快照继续按原始预置版本对账。

## 工作台与接口

复用[任务详情](../../apps/web/src/features/tasks/TaskDetail.tsx)中已有的 [Semi Design Select 和 Button 封装](../../apps/web/src/shared/ui/Controls.tsx)。默认选中 Mock，选择 Live 时按当前回答的可用性决定能否提交，受限时明确显示原因。演示设置只展示模型状态和名称，首版不增加凭据输入或模型管理页面。

以[分领域契约源文件](../../contracts/openapi/web-business/README.md)的 API 版本 `2.0.0` 为基线升级至 `3.0.0`，同步更新 Java、Next.js 服务端、运行时校验、生成类型和界面。

| 业务接口 | 变化与消费方 |
| --- | --- |
| `GET /api/v1/status` | `mode=mock` 表示默认模式，新增 `liveState` 和可空的 `liveModel`。区分关闭、配置缺失、已配置及额度耗尽。`pending` 仍只计队列，Web 同步更新 `readStatus` 和 `StatusPanel` |
| `GET /api/v1/workbench/detail` | 通过 `liveOptions` 返回每条回答的可用性与受限原因，`invocations` 按尝试给出模式、模型名和耗时，切换回答时重算。`TaskDetail` 按版本区分 `seed_mock / mock / live`，展示模型、耗时及校验结论。失败未生成版本时仍按尝试展示模式和错误 |
| `POST /api/v1/workbench/commands` | `Command` 增加必填 `analysisMode`。`parse` 允许 `mock / live`，`collect / retry` 固定 `mock`，其他动作固定 `none`。`useCommands`、导入确认内嵌命令和 Java 严格解析同步修改 |
| `GET /api/v1/workbench/operations` | 保留受理回执语义。断线后先查原 UUID，再查任务详情获取终态。关闭详情不取消任务 |

例如，用户在详情中选择 Live 后，Web 经同源入口提交下列命令。示例中的 `revision` 应替换为所读快照的修订号。业务服务返回 `success=true` 仅表示已受理，最终校验结论从任务详情读取。

```json
{
  "id": "950b5b60-caa7-4bad-b947-118093c34d67",
  "action": "parse",
  "analysisMode": "live",
  "revision": 1,
  "task": "B002|Gemini|2026-10-10",
  "capture": "CAP-0017-01",
  "at": "",
  "asset": "",
  "platform": "",
  "from": "",
  "to": "",
  "fail": false
}
```

沿用本机同源限制和 `X-Request-ID` 关联。模式参与命令幂等比较。先校验动作与模式组合，保留已有离线动作的请求字段序列，仅给 Live 命令追加固定的 `live` 标记。这样无需改写历史回执或导入摘要。相同 UUID 更改模式或采集返回 409，非法字段组合返回 400。未获准的 Live 返回 403 和 `LIVE_NOT_ALLOWED`，[Web 服务端](../../apps/web/src/shared/api/workbench.ts) 仅转发约定的错误码并提示用户核对状态，不将权限拒绝显示为服务断线。

现有 Web 对象校验要求字段完全匹配，旧请求也不含模式。首版两端使用同一新契约，不混用旧客户端。先在隔离库验证存量升级、历史回执及回退演练，获准后再升级目标库并同步切换两端。停用 Live 时停止新发送，保留 Mock、历史版本及授权消耗。迁移问题通过追加修正解决。

## 交付与验收

| 阶段 | 产出和通过条件 |
| --- | --- |
| 1. 业务抽象与 Mock | 实施前复核 ADR、外发边界及跨端契约。建立独立的工作台接口、路由和六字段草稿，先验证 Mock 结果、普通证据任务及预置校验不变 |
| 2. Spring AI 适配 | 完成协议选择、配置、提示词、解码和错误分类。在业务服务目录运行 `./mvnw verify`，核对依赖收敛、重复类和 SBOM。用 `StructureTest` 限制 Spring AI 与 SDK 依赖仅进入 `analysis.infrastructure.ai`。验证无密钥启动、无效配置、密钥隔离及三种输出策略 |
| 3. 异步队列与版本 | 追加迁移并在隔离 PostgreSQL 验证存量升级、模式约束、幂等、并发、接管、取消、代次切换、晚到响应和事务回滚。校验阶段重领只读已存草稿 |
| 4. 前后端联调 | 在 Web 目录执行 `pnpm generate`、`pnpm contract`。用隔离栈验证任务详情模式切换、提交、导入确认、回执、失败提示、版本展示和统计刷新 |
| 5. 回归与 Live 验收 | 按[项目验证要求](../../AGENTS.md#按影响验证与交付)覆盖受影响路径，完整回归时运行 `scripts/verify.sh full`。先核对下述隔离测试，再经单独授权，用一条样本走通浏览器、业务服务、数据库和指定模型，分别记录两类证据 |

以下列出验收目标。实际覆盖范围以各次测试记录为准。

- **参数与时限**。核对省略可选项时的默认值、显式覆盖和非法值。录制请求确认输出上限为 5000 且只传一个对应参数。用可控时钟验证请求超过 30 秒但在 60 秒前完成时不会被接管，达到 60 秒时终止等待并拒绝晚到结果。另核对调整请求时限后租约随之变化，以及已过期的租约无法延长。
- **模型切换**。用两个不同的模拟端点和模型标识验证同一协议只需改配置。另注册一个仅供测试的不同协议适配器，验证路径、鉴权、参数和结束信号由该适配器处理。相同测试回答应走同一套草稿校验和版本逻辑。新协议正式启用前需对真实适配器重复验证。
- **拒绝发送**。未知或重复的协议标识、不支持的输出策略、必要凭据缺失、混合导入同编号异文、模拟故障、排队期间目标变化或授权失效、重置重放均零外发。
- **单次发送**。用本地 HTTP 替身记录最终路径、模型、字段和请求次数。正常调用一次，429、5xx、重定向、断连、进程重启及重复点击均不得额外发送。真实模型验收另核对服务商请求记录、脱敏用量、语义、证据、版本和刷新后的统计。

默认演示时点 `2026-10-15 09:00`，只重新解析 `B002|Gemini|2026-10-10` 的 `CAP-0017-01`。保留结果版本 1 的错误引用和原采集时间。结果版本 2 通过后应能定位证据，判断为已提及、未明确推荐，引用与风险标记均为空数组。下表为离线复算的验收预期。

| 场景 | 应有 | 有效完成 | 待恢复 | 历史差异 |
| --- | ---: | ---: | ---: | ---: |
| 初始或首次解析未通过 | 144 | 100 | 44 | 5 组 |
| 仅该条恢复成功 | 144 | 101 | 43 | 5 组 |
| 已有有效版本后再次复核成功或失败 | 144 | 101 | 43 | 5 组 |

复核和故障分支先用隔离替身验证。一次真实调用的授权不覆盖其他样本或再次调用。
