# 业务数据模型与统计

[架构总览](overview.md) · [业务归属](business-service.md) · [样本字段说明](../source/AI全栈笔试_模拟数据包/README_数据说明.md)

本地演示共 **14 张业务表**，其中监测管理 8 张、AI 分析 3 张、巡检与恢复 3 张。[V1 初始化脚本](../../services/business-service/src/main/resources/db/migration/V1__init.sql) 一次创建全部表、约束和索引。引用和风险列表、执行阶段历史、单次操作回执和巡检结果保留为 JSONB。

- `import_batch` 的 `offline-v1` 行维护模拟时点、工作区版本 `revision` 和演示代次 `generation`。服务不再读写旧列 `loaded`，空库判断以实际业务数据为准。命令在工作区行锁内复核版本与状态。回执按操作 UUID 独立成行，保留请求、代次和处理结果。操作重复提交时比对请求及代次，导入请求还要匹配文件摘要。所有回执都记录明确的分析模式，导入摘要位于模式之后。相同 UUID 切换模式会冲突。
- 九类输入各自入表。导入时将新增记录的 `import_revision` 设为本次合并后的工作区版本。每个文件单独核对计划，合并时只追加通过检查的记录。新导入支持[读取器](../../services/business-service/src/main/java/com/japhy/demo/monitoring/infrastructure/ImportReader.java)列出的来源扩展。预览拒绝未定义的行字段，防止导入时静默丢失数据。比较已有记录时核对全部业务字段，扩展字段的键和值必须完全相同，缺项视为冲突，不补写旧记录。快照按自己的导入版本限定可参与核对的任务和分析结果。
- 新的成功导入回执用 `added_count` 和 `skipped_count` 记录本次实际新增和跳过数量。发生发布时，回执的 `import_revision` 与新增业务记录对应。旧回执、失败或未发布的操作没有发布版本，该列为 SQL `NULL`。旧回执没有独立计数，保留原始处理结果。
- `task_attempt`、`collection_record` 和 `analysis_result` 的 `generation = 0` 表示离线预置记录。运行时恢复记录使用当前正代次。尝试和分析结果通过采集编号、任务和采集代次联合关联，只能引用预置回答或本代采集。已有代次用于隔离历史操作。原始任务和报表的可见性不依赖导入标记。预置分析仅允许 `seed_mock`。运行时结果可为 `mock` 或 `live`。新 Live 结果写入 `rule_version = 4`，约束也接受规则版本 2 和 3。

## 导入字段

下列新增列均允许空值。除注明类型的两列外，其余均为 `text`。缺失或显式 `null` 存为 SQL `NULL`，空文本、零和 `false` 按原值保存。

| 输入数组 | 目标表 | 独立列 |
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

`expected_task` 使用唯一的 `task_no`。工作区锁内按文件顺序给新增任务从当前最大值续号，跳过项不占号。任务和执行记录通过业务键与序号联合关联。数据库将 `ATT-任务序号-执行次数` 存入 `task_attempt.attempt_code`，两段分别至少四位、两位，超过时不截断。执行历史展示该编号，跨代次追踪、幂等和模型调用仍使用原始 `id`。导入文件不能指定生成编号。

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
    METRIC_SNAPSHOT ||--o{ REPORT_CORRECTION : corrects
```

同一任务可以有多次尝试、多条回答。同一回答可以复用多次。预置采集行没有 `attempt_id`，按已提供的业务键关联任务，禁止根据编号后缀或时间猜测属于哪次尝试。新采集保存真实的尝试关联。预置尝试可以没有队列行，队列行必须关联业务尝试。每次新异步操作将一次业务尝试与一个队列任务绑定。

| 归属 | 逻辑表 | 关键约束 |
| --- | --- | --- |
| monitoring | `connector`、`asset`、`intent` | 平台唯一，数据源限离线模式。资产类型根据自身编号和品牌编号生成，品牌外键同时检查租户，允许同一事务内先写产品再写品牌。每个对象最多绑定一个提问，生成计划时检查启用对象都已绑定 |
| monitoring | `expected_task`、`task_attempt` | 任务以 `(asset_id, platform, business_date)` 唯一，联合外键校验资产、品牌、租户与提问归属。尝试以 `(task_key, generation, attempt_no)` 唯一，记录动作、阶段时间、前后状态、错误及关联采集与结果版本。同一任务仅允许一个未结束的运行时尝试 |
| monitoring | `import_batch`、`recovery_fixture`、`collection_record` | 工作区和操作回执共用一张表。补采样本按任务查找。采集编号唯一，保存来源、原文、采集时间、载荷标记和适用的 HTTP 状态。新增补采记录与执行尝试的任务和代次一致 |
| analysis | `analysis_job`、`analysis_result` | 请求键防重复调度。结果版本以 `(task_key, generation, result_version)` 唯一，核对采集编号和任务共同归属，保存校验结论、规则版本、来源和生效时间依据 |
| analysis | `analysis_invocation` | 每次新工作台尝试一条记录。主键 `operation_id` 关联尝试。Live 入队时记录 `input_digest`、`target_config_id`、提示词版本和输出策略，仅待发送且 `sent_at` 为空时可登记发送。跨阶段暂存草稿，结束时清空草稿并保留已知模型、耗时、用量及错误码。预置与旧尝试不补造调用记录 |
| audit | `audit_run`、`metric_snapshot` | 巡检保留结构化范围、观察时点、代次、数据与规则版本、执行状态、摘要和问题明细。原始快照独立保留应有数、完成数和可空提及率，支持无任务时对账 |
| audit | `report_correction` | 修正记录通过品牌、平台、业务日和生成时间关联原始快照。同一快照每个规则版本仅允许一次修正，保留原因、比对结果和证据 |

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

1. 确认目标、权限和数据保护范围。全新空库执行 `V1__init.sql`。检查 Flyway 只有一条成功的 SQL 迁移、14 张业务表为空、服务就绪。再次启动应通过校验且不重复建表。
2. 旧 V1–V14 使用不同的脚本和校验和，不能直接切换。若需保留数据，停止切换并使用匹配的服务版本，另行制定和验证数据迁移方案。禁止通过删除历史表或修改校验和绕过校验。只有确认可以永久丢弃且获明确授权的专用开发库才可重建。操作前排空队列并停写，重建后旧数据不可恢复。
3. 此后按版本追加前滚迁移，从 V2 开始。升级前验证存量数据、失败回滚和恢复安排。升级后核对迁移记录、服务就绪、查询、回执和队列。发生失败先核对事务和实际写入，再决定修复。启用 Live 前核对[发送范围和费用风险](access-boundaries.md)。
