# Web 与业务服务契约

[openapi.json](openapi.json) 是多文件 OpenAPI 入口。`paths` 和 `components.schemas` 按名称引用各领域的定义。按字段修改时只需编辑所属领域，新增路径或模型时同时在入口中登记。

| 文件 | 维护内容 |
| --- | --- |
| [status.json](domains/status.json) | 服务状态、队列计数和服务不可用响应 |
| [snapshot.json](domains/snapshot.json) | 监测范围、配置、工作台快照和巡检差异 |
| [detail.json](domains/detail.json) | 任务详情、执行记录、采集原文与解析版本 |
| [commands.json](domains/commands.json) | 导入预览、确认合并、普通操作提交与回执查询 |
| [shared.json](domains/shared.json) | 快照和详情共用的任务行、工作台错误 |

同文件引用写作 `#/Asset`，跨文件引用写作 `./shared.json#/TaskRow`，入口引用写作 `./domains/shared.json#/TaskRow`。

在 [Web 目录](../../../apps/web) 运行 `pnpm generate`，同步生成单文件 [api.json](api.json)、[TypeScript 类型](../../../apps/web/src/shared/api/generated/schema.ts) 和[运行时字段定义](../../../apps/web/src/shared/api/generated/workbench.json)。这三份产物随源文件一起维护，由生成命令统一更新。

`pnpm contract` 只读检查未登记的定义、失效引用和产物漂移。涉及 HTTP 行为变化时，按[仓库跨端约定](../../../AGENTS.md#跨端变更)验证提供方与消费者。

## API 3.0.0 单条回答解析

从 2.0.0 升级时，路径保持 `/api/v1`。Java 提供方与 Next.js 消费方同步切换。旧客户端缺少必填字段，旧版响应也无法通过新客户端严格校验。本机演示没有双版本窗口，未核实仓外消费者，尚未发布。

- 普通命令和导入确认中的命令都必须提交 `analysisMode`。解析接受 `mock` 或 `live`，补采和重试固定 `mock`，其余操作用 `none`。非法组合返回 400，未授权的 Live 返回 403 和 `LIVE_NOT_ALLOWED`，复用操作号修改内容返回 409。原有离线操作的幂等摘要保持不变。
- 状态增加 `liveState` 与可空的 `liveModel`。详情增加 `liveOptions` 和 `invocations`。确认回执仅表示命令受理，后续按尝试和结果版本检查执行结论。
- [隔离验证](../../../docs/architecture/operations.md)覆盖 Web 代理、Java 命令和临时 PostgreSQL。模型成功路径另用 Spring AI 和本机 HTTP 替身验证。切换前按 [V8 升级要求](../../../docs/architecture/data-model.md#升级与恢复)排空旧任务。关闭 Live 后保留已写入记录。
