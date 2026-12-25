# Web 与业务服务契约

[openapi.json](openapi.json) 是多文件 OpenAPI 入口。`paths` 和 `components.schemas` 按名称引用各领域的定义。按字段修改时只需编辑所属领域，新增路径或模型时同时在入口中登记。

| 文件 | 维护内容 |
| --- | --- |
| [status.json](domains/status.json) | 服务状态、队列计数和服务不可用响应 |
| [snapshot.json](domains/snapshot.json) | 监测范围、配置、工作台快照和巡检差异 |
| [inspections.json](domains/inspections.json) | 巡检执行列表和单次巡检原始快照 |
| [reports.json](domains/reports.json) | 报表差异明细、重算预览、修正版本与已修正快照键 |
| [detail.json](domains/detail.json) | 任务详情、执行记录、采集原文与解析版本 |
| [commands.json](domains/commands.json) | 导入预览、确认合并、普通操作提交与回执查询 |
| [shared.json](domains/shared.json) | 快照和详情共用的任务行、工作台错误 |

同文件引用写作 `#/Asset`，跨文件引用写作 `./shared.json#/TaskRow`，入口引用写作 `./domains/shared.json#/TaskRow`。

在 [Web 目录](../../../apps/web) 运行 `pnpm generate`，同步生成单文件 [api.json](api.json)、[TypeScript 类型](../../../apps/web/src/shared/api/generated/schema.ts) 和[运行时字段定义](../../../apps/web/src/shared/api/generated/workbench.json)。这三份产物随源文件一起维护，由生成命令统一更新。

`pnpm contract` 只读检查未登记的定义、失效引用和产物漂移。涉及 HTTP 行为变化时，按[仓库跨端约定](../../../AGENTS.md#跨端变更)验证提供方与消费者。

## API 6.1.0 巡检执行历史

新增只读 `GET /api/v1/workbench/inspections`，已有快照接口和表结构不变。Web 通过同源 `/api/workbench?history=` 读取当前代次跨时点的全量巡检列表，按执行时间倒序，列表项的 `scan` 为 `null`。指定 `history=<UUID>` 返回含原始快照的单条数组。编号格式错误返回 400，未找到符合条件的记录返回 404。

## API 7.0.0 报表核对

`/api/v1/workbench/reports` 的请求移除 `reason`，携带该字段返回 400。响应和巡检计数不变。Web 通过同源 `/api/workbench?reports` 访问。应用前核对[单基线表结构](../../../docs/architecture/data-model.md#升级与恢复)已包含 `report_correction`，再同步切换两端。仓外调用方未核实。

- GET 返回可见且已按当前规则修正的快照键。POST 以品牌、平台、业务日和原始生成时间定位一份快照，按 `action` 区分 `detail`、`recalculate`、`confirm`。前两者的 `preview` 传空串，只有可修正的重算结果返回非空预览指纹。
- 确认时提交预览指纹。业务服务计算修正值并自动记录修正依据，历史记录的 `reason` 保留原文。成功后返回含修正版的明细。格式错误返回 400，非本机来源返回 403，快照不存在或超过观察时点返回 404，无差异、过期或冲突返回 409，存储不可用返回 503。响应丢失时按原快照键查询明细。
- 对照 `WorkbenchTest`、Web 代理与任务监测组件测试以及 `e2e/workbench.spec.ts` 核对预览、重复确认、记录回读和原巡检不变。

## API 6.0.0 工作台命令与巡检

从 5.0.0 升级，普通命令和导入确认中的 `Command` 均删除 `fail`。携带该字段的请求返回 400，即使值为 false。升级至 V13 后同步切换两端并刷新旧页面。

路径保持 `/api/v1`。移除 `check` 命令，提交时返回 400。返回的巡检必须包含 `issues` 数组。无明细的旧巡检不再返回，查询结果为 `scan: null`。空库的 `at` 为空字符串，`dates` 和 `moments` 为空数组。Java 与 Next.js 同步切换，无双版本窗口，仓外消费者未核实。

| 接口 | 消费方与约束 |
| --- | --- |
| `GET /api/v1/status` | 工作台设置显示 `disabled`、`unconfigured` 或 `configured`，分别代表关闭、配置有误和已配置。仅配置有误时显示脱敏的 `liveIssue`，仅配置成功时返回模型名 `liveModel`。查询不探测模型 |
| `GET /api/v1/workbench/detail` | 任务详情按 `liveOptions` 判断选中回答是否可用，按 `invocations` 查看模式、模型及耗时。Live 对符合条件的内置和导入模拟回答开放 |
| `GET /api/v1/workbench` | 指定 `scanId` 只查该编号。未指定时，完整范围可返回当前时点的自动巡检。切换后按 `busy` 刷新直到队列处理结束 |
| `POST /api/v1/workbench/commands` | `time` 向前跨过 T+1 04:00 时触发全局 Mock 分析，T+1 12:00 首次巡检，T+2 09:00 交付前巡检。回执只确认受理，沿用 `none` 和空 `scanId`。解析可选 `mock` 或 `live`，补采和重试固定 `mock`，其他动作及导入确认内的命令使用 `none`。非法组合返回 400，Live 关闭、配置或输入不可用返回 403 和 `LIVE_NOT_ALLOWED`。复用操作号修改内容返回 409 |
| `GET /api/v1/workbench/operations` | 回执只表示受理情况。已下线操作和历史故障模拟的回执返回 404，原编号仍不可复用。Web 核对原操作、请求标识及 404 与 `NOT_FOUND` 后才允许用户主动结束跟踪并刷新。网络异常、5xx 或不完整响应不会解除跟踪。结束跟踪不会取消或重发原请求 |

切换前按 [升级要求](../../../docs/architecture/data-model.md#升级与恢复)排空旧任务并关闭 Live。使用 `pnpm contract` 核对生成源，针对状态、命令和回执验证 Java 与 Web 两端，使用 [隔离栈](../../../scripts/smoke.sh)核对状态查询与工作台流程。Live 成功路径另用 Spring AI、本机 HTTP 替身和临时 PostgreSQL 验证。
