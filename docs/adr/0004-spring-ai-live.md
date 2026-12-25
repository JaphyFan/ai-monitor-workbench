# 0004 工作台通过 Spring AI 接入真实模型

## Status

Proposed

## Date

2026-12-23

## Deciders

项目用户已明确选择 Spring AI，要求配置与厂商解耦，支持切换不同模型及扩展协议。首个接入目标为 Chat Completions 兼容接口。外发范围、费用和正式接入尚未获批，正式接受本 ADR 的负责人待指定。

## Context and Problem Statement

[本地架构决定](0001-local-workspace.md)限定本机离线演示，要求引入外部模型前重审信任边界。[M07](../product/workbench-features.md#m07-ai-结构化分析)要求选定一条回答后可以异步解析，结果能够追溯至原文。引入 Live 前，[ReplayService](../../services/business-service/src/main/java/com/japhy/demo/analysis/application/ReplayService.java) 直接生成 Mock 结果，普通队列的 `DraftProvider` 只生成单条证据。

如何在现有业务服务中通过 Spring AI 接入不同对话模型，同时保持无密钥演示、可核对的外发次数和统一的结果校验？

## Decision Drivers

- 通用配置不含厂商名称。同一协议下切换目标通过配置完成，增加协议不改变业务接口、队列、版本或 Web 契约。
- 必须由业务服务控制发送范围、凭据、额度和结果生效。导入文件、本机请求和模型输出均不能授予外发权限。
- 默认 Mock 可离线运行。选择 Live 后准确记录来源和失败，不自动换模型或转 Mock。
- 复用 PostgreSQL 队列和历史版本。单次模型调用有明确时限，进程重启或租约接管不能触发盲目重发。
- 以 [Java 21 和 Spring Boot 4.2.0](../../services/business-service/pom.xml) 为基线，优先减少框架自动装配对其他任务的影响。

## Considered Options

- A 按协议选择适配器，使用 Spring AI 模型模块显式装配 `ChatModel`。
- B 由项目配置映射到各 Spring AI Starter 的属性，通过条件自动装配所选模型。

## Option Analysis

| 方案 | 收益 | 成本与限制 |
| --- | --- | --- |
| A 按协议显式装配 | 仅创建所选客户端，可分别校验协议能力、调用时限及传输策略，Mock 启动无需模型配置 | 需要维护协议适配器、客户端生命周期和升级测试 |
| B Starter 自动装配 | 可复用各模型模块的 Boot 集成 | 需维护通用配置与多套属性的映射，防止默认目标覆盖、多个客户端误装配及无密钥启动失败，仍须验证底层重试 |

## Agent Recommendation

按用户确认的技术方案实施 A，默认关闭外发。工作台通过独立的 `AnalysisDraftProvider` 获取结构化草稿，Mock 和 Live 共用业务接口。仅 `analysis.infrastructure.ai` 依赖 Spring AI 和底层 SDK。它根据[通用配置](../architecture/spring-ai-live.md#厂商无关的配置)选取已注册的协议适配器，统一通过 [ChatModel](https://docs.spring.io/spring-ai/reference/models/chat.html) 调用模型。应用层编排授权和任务，领域规则核对证据与引用。普通证据任务保留本地 `DraftProvider`，没有 Live 路由。

## Cross-domain Impact

- 只有服务端核准的内置模拟回答可进入 Live。页面只选择模式和回答。任何本机进程都能构造现有客户端标记，授权和额度须独立于工作台请求。
- `monitoring` 管理采集和业务尝试，`analysis` 管理发送记录、队列及分析版本。Web 和 Java 同步升级[现行契约](../../contracts/openapi/web-business/README.md)，区分配置状态、任务模式和实际结果来源。
- 引入 Spring AI 2.1.1 的模型模块，通过 SDK 已使用的 OkHttp 显式控制总时限与重发。Victools BOM 统一 Schema 生成器版本，保留 Jakarta 版 Swagger 注解以避免重复类。升级时需重验依赖、日志和网络行为。不增加部署单元，不接入真实监测平台。

## Reversibility and Migration

追加 V8，升级前先排空工作台任务，保留历史记录与离线回执。API 3.0.0 要求两端同步切换，旧客户端缺少模式字段。停止 Live 时先拒绝新请求，阻止未发出的调用，核对在途操作并保留已写入的版本、授权消耗和回执。已发送的数据无法通过回滚数据库收回。需要更换适配器时复用结构化草稿端口及其契约测试。

## Risks and Mitigations

| 风险 | 控制与停止条件 |
| --- | --- |
| 切换模型导致协议、能力或授权不匹配 | 核对适配器、目标地址、模型与输出策略。配置不受支持或与原授权不符时禁止发送，不自动更换目标 |
| 混合导入使未经批准的回答进入请求 | 逐条比对受信样本与实际输入，授权绑定内容、目标和有效期。任何漂移都拒绝发送 |
| SDK 重试、重定向或 Worker 接管引发额外请求 | 关闭隐式重发，发送前持久化唯一授权消耗。无法确定是否已发送时结束为结果未知 |
| 格式合规但语义错误 | 业务服务核对原文和来源，人工复核提及与推荐。无法高亮证据或出现越界引用时不得生效 |

## Assumptions

首版限本机、单条、人工触发，每个实例使用一个获准的 Live 目标。先通过 Chat Completions 协议接入不同模型。其他协议可通过兼容网关或新增适配器接入。每个适配器须验证输出能力、结束信号、错误映射及单次发送行为，再经授权验证指定模型。

## Evidence and Unknowns

2026-12-24 复核工作区时尚无 Git 提交。基线 SHA-256 前 12 位分别为 ADR-0001 `e1fd6ec370e2`、业务 POM `8f68157c919b` 和 [API 2.0.0 单文件契约](../../contracts/openapi/web-business/api.json) `b4ccd6c611a9`。基线用于对照，当前接口见契约目录。

官方[版本要求](https://docs.spring.io/spring-ai/reference/get-started/project-setup.html)与当前技术栈匹配。后端负责核实 Maven 依赖收敛、无密钥启动和实际请求次数，前后端共同验证[接入方案及验收用例](../architecture/spring-ai-live.md)。隔离测试通过 Spring AI 向本机 HTTP 替身发送请求，验证 PostgreSQL 授权消耗和结果生效。尚未批准或执行外部模型调用。

## Open Questions

项目负责人需确定目标服务、协议及模型、服务商及所用网关的数据留存条件、允许发送的样本与字段、有效期和费用上限。首版建议只批准一次指定样本的调用。

## Revisit Triggers

开放任意上传、引入真实数据或共享部署、后台批量调用、更换协议或影响传输行为的依赖升级时，重新审查授权、费用和恢复策略。

## Related and Supersession

本提案补充 [0001](0001-local-workspace.md)，不改变现行离线授权。沿用 [0002 有效结果](0002-effective-result.md) 和 [0003 模块职责](0003-module-ownership.md) 两份提案的设计基线，无替代关系。
