# 业务数据模型与统计

[架构总览](overview.md) · [业务归属](business-service.md) · [样本字段说明](../source/AI全栈笔试_模拟数据包/README_数据说明.md)

本地演示共 **13 张业务表**，其中监测管理 8 张、AI 分析 3 张、巡检与恢复 2 张。[V6 迁移](../../services/business-service/src/main/resources/db/migration/V6__relational_workbench.sql)改造原有 12 张表，移除 `import_batch.catalog`、汇总回执列 `receipts` 和各表重复保存整行内容的 `data`。[V7 迁移](../../services/business-service/src/main/resources/db/migration/V7__typed_import_fields.sql)将 16 个来源字段拆为独立列，删除九张表的 `source_meta`。[V8 迁移](../../services/business-service/src/main/resources/db/migration/V8__live_analysis.sql)新增 `analysis_invocation`，为工作台调用记录模式、授权消耗和跨阶段草稿。引用和风险列表、执行阶段历史、单次操作回执和巡检结果保留为 JSONB。

- `import_batch` 的 `offline-v1` 行维护工作区标识 `workspace_id`、模拟时点、加载状态、工作区版本 `revision` 和演示代次 `generation`。命令在工作区行锁内复核版本与状态。回执按操作 UUID 独立成行，保留请求、代次和处理结果。操作重复提交时比对请求及代次，导入请求还要匹配文件摘要。离线回执保留原有字段顺序和摘要位置。只有 Live 重新解析追加 `live` 标记，相同 UUID 切换模式会冲突。
- 九类输入各自入表。导入时将新增记录的 `import_revision` 设为本次合并后的工作区版本。每个文件单独核对计划，合并时只追加通过检查的记录。新导入支持[读取器](../../services/business-service/src/main/java/com/japhy/demo/monitoring/infrastructure/ImportReader.java)列出的来源扩展。预览拒绝未定义的行字段，防止导入时静默丢失数据。比较已有记录时核对全部业务字段，扩展字段只比较两边都有的值，不补写旧记录。快照按自己的导入版本限定可参与核对的任务和分析结果。
- 新的成功导入回执用 `added_count` 和 `skipped_count` 记录本次实际新增和跳过数量。发生发布时，回执的 `import_revision` 与新增业务记录对应。旧回执、失败或未发布的操作没有发布版本，该列为 SQL `NULL`。旧回执没有独立计数，保留原始处理结果。
- `task_attempt`、`collection_record` 和 `analysis_result` 的 `generation = 0` 表示离线预置记录。运行时恢复记录使用当前正代次。尝试和分析结果通过采集编号、任务和采集代次联合关联，只能引用预置回答或本代采集。已有代次用于隔离历史操作。原始任务和报表的可见性不依赖导入标记。预置分析仅允许 `seed_mock`。运行时结果可为 `mock` 或 `live`，Live 使用 `rule_version = 2`。

## 导入字段

下列新增列均允许空值。除注明类型的两列外，其余均为 `text`。缺失或显式 `null` 存为 SQL `NULL`，空文本、零和 `false` 按原值保存。

| 输入数组 | 目标表 | V7 独立列 |
| --- | --- | --- |
| `connectors` | `connector` | `auth_mode`、`connector_type`、`note` |
| `assets` | `asset` | `industry`、`reference_claim` |
| `intents` | `intent` | `language` |
| `expected_tasks` | `expected_task` | `priority` |
| `task_attempts` | `task_attempt` | `retry_count`（非负 `integer`）、`worker_id`、`source_mode` |
| `collection_records` | `collection_record` | `source_kind` |
| `analysis_results` | `analysis_result` | `model_name`、`sentiment` |
| `recovery_fixtures` | `recovery_fixture` | `expected_mentioned`（`boolean`）、`notes`、`recovery_mode` |
| `metric_snapshots` | `metric_snapshot` | 原有七个字段已有对应列 |

记录编号按表映射为 `id`，任务的 `analysis_due_at` 存为 `due_at`。`asset_type` 由资产与品牌编号生成。采集记录的 `asset_id`、`platform`、`business_date`、`intent_id`、`question` 在导入时与任务逐项核对，回读时通过 `task_key` 关联 `expected_task`。结束时间和报表提及率的空字符串按缺失值处理。

## 关联关系

```mermaid
erDiagram
    IMPORT_BATCH ||--o{ EXPECTED_TASK : imports
    IMPORT_BATCH ||--o{ METRIC_SNAPSHOT : supplies
    IMPORT_BATCH ||--o{ AUDIT_RUN : scopes
    ASSET ||--o{ ASSET : owns
    ASSET ||--o| INTENT : binds
    ASSET ||--o{ EXPECTED_TASK : monitors
    INTENT ||--o{ EXPECTED_TASK : asks
    CONNECTOR ||--o{ EXPECTED_TASK : supplies
    EXPECTED_TASK ||--o{ TASK_ATTEMPT : attempts
    EXPECTED_TASK ||--o{ COLLECTION_RECORD : captures
    EXPECTED_TASK ||--o| RECOVERY_FIXTURE : provides
    TASK_ATTEMPT o|--o{ COLLECTION_RECORD : collects
    COLLECTION_RECORD ||--o{ ANALYSIS_RESULT : supports
    TASK_ATTEMPT o|--o| ANALYSIS_JOB : schedules
    TASK_ATTEMPT ||--o| ANALYSIS_INVOCATION : tracks
```

同一任务可以有多次尝试、多条回答。同一回答可以复用多次。预置采集行没有 `attempt_id`，按已提供的业务键关联任务，禁止根据编号后缀或时间猜测属于哪次尝试。新采集保存真实的尝试关联。历史尝试可以没有队列行，旧队列行也可能没有业务尝试。每次新异步操作将一次业务尝试与一个队列任务绑定。

| 归属 | 逻辑表 | 关键约束 |
| --- | --- | --- |
| monitoring | `connector`、`asset`、`intent` | 平台唯一，数据源限离线模式。资产类型根据自身编号和品牌编号生成，品牌外键同时检查租户，允许同一事务内先写产品再写品牌。每个对象最多绑定一个提问，生成计划时检查启用对象都已绑定 |
| monitoring | `expected_task`、`task_attempt` | 任务以 `(asset_id, platform, business_date)` 唯一，联合外键校验资产、品牌、租户与提问归属。尝试以 `(task_key, generation, attempt_no)` 唯一，记录动作、阶段时间、前后状态、错误及关联采集与结果版本。同一任务仅允许一个未结束的运行时尝试 |
| monitoring | `import_batch`、`recovery_fixture`、`collection_record` | 工作区和操作回执共用一张表。补采样本按任务查找。采集编号唯一，保存来源、原文、采集时间、载荷标记和适用的 HTTP 状态。新增补采记录与执行尝试的任务和代次一致 |
| analysis | `analysis_job`、`analysis_result` | 请求键防重复调度。结果版本以 `(task_key, generation, result_version)` 唯一，核对采集编号和任务共同归属，保存校验结论、规则版本、来源和生效时间依据 |
| analysis | `analysis_invocation` | 每次新工作台尝试一条记录。`operation_id` 关联尝试，`sent_at` 非空时授权编号唯一。跨阶段暂存草稿，结束时清空草稿并保留已知模型、耗时、用量及错误码。预置与旧尝试不补造调用记录 |
| audit | `audit_run`、`metric_snapshot` | 巡检保留结构化范围、观察时点、代次、数据与规则版本、执行状态、摘要和问题明细。原始快照独立保留应有数、完成数和可空提及率，支持无任务时对账 |

## 从明细恢复状态

- **有效结果**按 [ADR 0002 的方案 A](../adr/0002-effective-result.md) 统一查询。先限定观察时点，再从校验通过的版本中选取最新一版，首次有效时间取所有可见有效版本中最早的生效时间。相同时点按任务内版本号排序。版本选择沿用原型建议，正式口径待确认。
- **巡检问题**按原巡检编号读取留存摘要和当时的问题明细，当前待恢复清单随处理结果更新。详细规则见[巡检与恢复](audit-recovery.md)。
- **补偿历史**从执行尝试读取。一次补采及随后的自动解析共用同一次尝试，复核、失败和重试追加各自的业务记录。队列内部退避或重领不产生新的业务尝试。

## 一个业务键如何计数

总览、明细和巡检从同一范围的应有任务出发。查询先限定任务范围，尝试、采集、结果分别按任务归组，保留零尝试任务，避免多条回答与多次尝试相乘。时点查询只使用当时已发生的记录。

| 阶段 | 判断 | 首次样本 |
| --- | --- | ---: |
| 应有 | 已到业务日期的计划 | 144 |
| 已调度 | 有尝试，含仅排队 | 132 |
| 已执行 | 有进入运行或终态的尝试 | 126 |
| 已采集 | 有归属正确、载荷有效且原文非空的回答 | 118 |
| 已分析 | 有结构化分析结果，含未通过可信性校验的版本 | 101 |
| 有效完成 | 至少一版通过[结果校验](analysis-worker.md)，每个业务键只选一版 | 100 |

按[本地演示口径](../product/workbench-features.md#验收基线与待定口径)，完成率为 100/144，提及率为 68/100。分母为零时返回无可用比例，界面显示「—」。104 项执行完成中有 3 项缺结果、1 项仅有错误引用。队列长度、执行完成数和有效完成数分别计算。

首次有效时间用于判断交付时效，当前版本用于展示和统计。复核成功可以改变提及率，同一任务的有效完成数仍为 1。历史报表按[原快照重算](audit-recovery.md)，不得将当前版本直接用于过去时点。

## 升级与恢复

保留 [Flyway 历史](../../services/business-service/src/main/resources/db/migration)。从 V5 升级时依次执行 V6、V7、V8，各版本独立提交。本文不授予迁移、停机或部署权限。

1. 核对目标库、已应用版本及校验和、待执行迁移、数据保护和恢复安排。先用隔离 PostgreSQL 验证存量升级及失败回滚。获准操作后，暂停新提交，让旧 Worker 排空工作台任务，再停止旧服务、Worker 和其他写入方。无法排空时保留队列并暂停切换。V6 在事务内对 12 张表加独占锁，安排相应的停写窗口。
2. 对已获准的目标执行 Flyway 升级。若旧 `catalog` 存在，双向比对九类预置记录，排除运行时记录，按原始字段比较执行尝试。`catalog` 为 SQL `NULL` 时直接校验已有业务表，允许配置完整、没有任务的独立报表。遇到回执归属不明、跨代引用、归档代次仍有活动任务、目录与分表不符、父级配置缺失、时间精度无法保留、新约束不满足或工作台队列输入与来源不符时，V6 整个事务回滚。保留故障现场并核实原因，不自动清库或重导。
3. V7 在同一事务内独占九张导入表，转换类型和范围有效的已知来源字段，再删除旧列。无法映射的旧值直接舍弃。若失败，先核实 V6 已提交、V7 已回滚，再处理失败原因。
4. V8 独占 `analysis_job`、`task_attempt`、`analysis_result` 和 `import_batch`。工作台队列仍有 `queued` 或 `running`，或正代次尝试尚未结束时，V8 整体回滚，防止接管缺少持久化草稿的旧任务。核对实际版本，使用匹配版本排空后再升级。普通证据队列可保留。既有队列及正代次尝试沿用 Mock。
5. 升级后核对迁移记录、16 个独立列、旧列移除、业务行数、工作区标识、代次、历史回执、解析模式、历史巡检和队列租约。配套切换新业务服务与 Web，检查就绪状态、查询、重复导入和恢复路径。V6 提交后旧服务依赖的列已移除。若发现问题，暂停新写入并用后续迁移和匹配的新服务前滚修复，禁止改写已应用脚本。

**存量边界。** 旧库无法区分已合并的各次导入，既有离线记录统一使用 `import_revision = 0`。V6 能隔离升级后的补录，无法还原升级前各次导入之间的历史差异。旧版未保存的来源字段、操作创建时间、队列时间和巡检明细均不推断补齐。旧巡检保留 `legacy_scope` 与原始摘要，`issues` 为 SQL `NULL`。
