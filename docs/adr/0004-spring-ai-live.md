# 0004 工作台通过 Spring AI 接入真实模型

## Status

Proposed

## Date

2026-12-23

## Deciders

项目用户已选择 Spring AI，要求配置与厂商解耦，支持切换不同模型及扩展协议，并明确要求移除逐次审批。首个接入目标为 Chat Completions 兼容接口。未指定实际服务商，正式接受本 ADR 的负责人待指定。

## Context and Problem Statement

[本地架构决定](0001-local-workspace.md)限定本机离线演示，要求引入外部模型前重审信任边界。[M07](../product/workbench-features.md#m07-ai-结构化分析)要求选定一条回答后可以异步解析，结果能够追溯至原文。引入 Live 前，[ReplayService](../../services/business-service/src/main/java/com/japhy/demo/analysis/application/ReplayService.java) 直接生成 Mock 结果，普通队列的 `DraftProvider` 只生成单条证据。

如何在现有业务服务中通过 Spring AI 接入不同对话模型，同时保持无密钥演示、可核对的外发次数和统一的结果校验？

## Decision Drivers

- 通用配置不含厂商名称。同一协议下切换目标通过配置完成，增加协议不改变业务接口、队列、版本或 Web 契约。
- 业务服务控制模型目标、凭据、外发字段、请求次数和结果生效。仅在服务端显式启用后允许本机用户主动解析模拟回答。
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

按用户确认的技术方案实施 A，默认关闭外发。工作台通过独立的 `AnalysisDraftProvider` 获取结构化草稿，Mock 和 Live 共用业务接口。仅 `analysis.infrastructure.ai` 依赖 Spring AI 和底层 SDK。它根据[通用配置](../architecture/spring-ai-live.md#厂商无关的配置)选取已注册的协议适配器，统一通过 [ChatModel](https://docs.spring.io/spring-ai/reference/models/chat.html) 调用模型。应用层编排任务并核对排队前后的输入和配置，领域规则核对目标、证据与引用。V10 起只接收关联工作台操作的任务。

## Cross-domain Impact

- 允许解析内置和导入的模拟回答。本机没有登录或角色校验，任何可访问工作台的本机调用方都可能触发计费。页面提示外发字段与费用，导入文件和页面均不能更改模型端点。不用工作台处理真实或敏感数据。
- `monitoring` 管理采集和业务尝试，`analysis` 管理发送记录、队列及分析版本。Web 和 Java 同步升级[现行契约](../../contracts/openapi/web-business/README.md)，区分配置状态、任务模式和实际结果来源。
- 引入 Spring AI 2.1.1 的模型模块，通过 SDK 已使用的 OkHttp 显式控制总时限与重发。Victools BOM 统一 Schema 生成器版本，保留 Jakarta 版 Swagger 注解以避免重复类。升级时需重验依赖、日志和网络行为。不增加部署单元，不接入真实监测平台。

## Reversibility and Migration

V8 引入调用记录。V9 解除逐次授权约束，保留历史列和已写入的结论。升级前关闭旧 Live、停止接收新提交并排空工作台任务。API 6.0.0 要求 Web 和服务同步切换。确认新的发送范围和费用后按需启用。停用时核对在途操作，已发送的数据无法通过回滚数据库收回。

## Risks and Mitigations

| 风险 | 控制与停止条件 |
| --- | --- |
| 目标配置变化 | 服务端自动核对输入与配置摘要，拒绝将排队中的操作改投新目标 |
| 导入内容被意外发送 | 默认关闭，仅手动选择 Live 后发送目标、问题、回答原文和来源地址，拒绝带用户信息的来源链接。导入、重试和补采不调用外部服务 |
| SDK 重试、重定向或 Worker 接管引发额外请求 | 禁止隐式重发，按操作号持久化发送意图。无法确定结果时标记结果未知，人工核对后再决定是否发起新操作 |
| 格式合规但语义错误 | 规则 4 核对提及和推荐字段的一致性，拒绝无法定位的证据和越界引用。复杂指代及比较仍需抽检 |

## Assumptions

首版限本机、单条、人工触发，每个实例使用一个 Live 目标。HTTPS 要求密钥，规范回环 HTTP 支持免密。其他原生协议需要通过兼容网关或新增适配器接入。

## Evidence and Unknowns

实施基线为 `e910137` 对应的 [API 3.0.0](../../contracts/openapi/web-business/README.md) 和 V8。此次修改同步调整调用流程、前后端契约及升级说明。

官方[版本要求](https://docs.spring.io/spring-ai/reference/get-started/project-setup.html)与当前技术栈匹配。后端负责核实 Maven 依赖收敛、无密钥启动和实际请求次数，前后端共同验证[接入方案及验收用例](../architecture/spring-ai-live.md)。隔离测试通过 Spring AI 向本机 HTTP 替身发送请求，验证 PostgreSQL 单次发送登记和结果生效。尚未批准或执行外部模型调用。

## Open Questions

选用外部模型时仍需确认端点、模型、数据留存条件及实际费用。关闭业务端逐次审批不会自动赋予开发工具执行真实模型调用的权限。

## Revisit Triggers

扩大数据范围、引入真实数据或共享部署、后台批量调用、更换协议或影响传输行为的依赖升级时，重新审查访问范围、费用和恢复策略。

## Related and Supersession

本提案补充 [0001](0001-local-workspace.md)，默认演示继续离线运行。沿用 [0002 有效结果](0002-effective-result.md) 和 [0003 模块职责](0003-module-ownership.md) 两份提案的设计基线，无替代关系。
