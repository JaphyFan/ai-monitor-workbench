# Java 业务服务开发约定

适用于 `services/business-service/`，继承[根指令及验证策略](../../AGENTS.md#按影响验证与交付)。路径和命令默认相对本目录。按 [pom.xml](pom.xml) 和 [Maven Wrapper](.mvn/wrapper/maven-wrapper.properties) 核对 Java 21、Spring Boot、依赖版本及插件。

## 业务归属与依赖方向

按业务包组织代码。当前 [analysis](src/main/java/com/japhy/demo/analysis) 拥有 `analysis_job` 的领取、重试、取消及草稿。每份持久化状态只由所属模块修改。跨模块通过公开应用接口或已定义事件协作，禁止直接修改其他模块的表。队列记录不能替代应有任务、采集历史或有效业务结果。

| 分层 | 职责 | 依赖边界 |
| --- | --- | --- |
| [interfaces](src/main/java/com/japhy/demo/analysis/interfaces) | HTTP 校验、身份入口、DTO 映射、错误响应和定时触发 | 控制器与调度器只调用应用用例，不访问仓储、JDBC 或具体适配器，不开启事务 |
| [application](src/main/java/com/japhy/demo/analysis/application) | 编排用例、事务和幂等，调用领域规则，定义 `QueuePort`、`DraftProvider` | 经端口访问外部资源，不依赖具体适配器或 JDBC |
| `domain` | 用实体、值对象和领域规则表达业务不变量、允许的状态转换、前置条件与失败结果 | 不依赖 `interfaces`、`application`、`infrastructure`、Spring、HTTP 或数据库 |
| [infrastructure](src/main/java/com/japhy/demo/analysis/infrastructure) | 实现 PostgreSQL 队列和模型适配，处理存储及协议细节 | 按端口契约返回结果，不绕开业务校验写入正式结论 |

`src/main/java/com/japhy/demo/analysis/domain/` 当前为空目录。新增或重构带业务不变量的流程时，将业务判断放入 `domain`，数据库适配器负责原子更新和并发保护。简单查询无需引入领域对象。

## 数据类型与依赖

- 不可变 DTO、命令、查询和事件负载优先考虑 `record`，例如 `Status`、`Claim` 和 `Draft`。需要身份、可变生命周期、代理或实体映射时使用普通类，限制状态修改入口。日志和字符串表示不得泄露原始回答、密钥或其他敏感字段。
- 先核对 JDK 和现有库。新增依赖只在实际消费模块直接声明，沿用父级版本管理，验证兼容性、依赖收敛和重复类。生产依赖变更需说明必要性与升级风险。当前使用 JDBC，不根据示例引入其他库或持久化框架。

## 队列、事务和恢复

修改 [JobStore](src/main/java/com/japhy/demo/analysis/infrastructure/JobStore.java) 或 [AnalysisService](src/main/java/com/japhy/demo/analysis/application/AnalysisService.java) 前，先对照[表结构](src/main/resources/db/migration/V1__analysis_queue.sql)和 [QueuePort](src/main/java/com/japhy/demo/analysis/application/QueuePort.java)。以下是现有实现的行为，变更时同步核对相邻路径和测试。

| 操作 | 必须核对的条件和结果 |
| --- | --- |
| 入队与计数 | `request_key` 非空且唯一，重复请求不能生成重复任务。`pending` 只计 `queued` 和 `running`，包含仍在退避中的排队任务 |
| 领取与接管 | 从到期的 `queued` 或 `running` 记录中用 `FOR UPDATE SKIP LOCKED` 原子领取，递增 `attempt` 并设置 30 秒租约。租约过期后允许重新领取，旧尝试不能覆盖新尝试 |
| 完成与拒绝 | 核对任务 ID、当前尝试号、`running` 状态和未过期租约。通过校验才写 `done` 和草稿，证据无效则拒绝并转 `failed`。更新未命中不能当作成功 |
| 重试与取消 | 当前 `retry` 核对 ID、尝试号和运行状态，没有独立的租约截止判断。进入重试分支时若 `attempt >= 3` 则转 `failed`，此前按尝试号乘 2 秒退避。该上限不等于租约接管次数上限。取消只允许从排队或运行中进入 `cancelled`，晚到结果不得回写 |

在应用用例边界明确事务范围、冲突处理、重试条件和上限。不得在事务内或持锁时等待模型、网络或大型文件操作。恢复和写入前重新核对状态与适用权限，客户端、外部数据和模型返回不能作为授权或审批凭据。停用[轮询](src/main/java/com/japhy/demo/analysis/interfaces/Worker.java)前排空或保留任务，`monitor.worker=false` 只停止轮询。

在 [Flyway 目录](src/main/resources/db/migration) 只追加版本迁移。已执行脚本通过新迁移修正，禁止原地改写、自动清库或依赖手工生产 SQL、ORM 自动改表。用存量数据验证约束与升级结果。

## HTTP 与模型边界

- 对照 [OpenAPI](../../contracts/openapi/web-business/api.json) 与 [StatusController](src/main/java/com/japhy/demo/analysis/interfaces/StatusController.java)。状态查询沿用合法的 `X-Request-ID`，缺失或非法时重新生成。成功响应中的计数、模式和请求标识要与 Web 校验一致。数据库访问异常返回 503 和 `QUEUE_UNAVAILABLE`，保留请求关联，不回传底层异常、持久化对象、原始回答或凭据。
- 本机演示由[工作台接口](src/main/java/com/japhy/demo/workbench/interfaces/WorkbenchController.java)开放样本查询、原文、操作与回执，不鉴权。校验服务端调用来源、参数、版本、任务归属和当前状态，保持本机边界。工作台操作使用 [ReplayWorker](src/main/java/com/japhy/demo/analysis/interfaces/ReplayWorker.java)，普通草稿任务与工作台任务分开领取。
- 接口变更核对服务端权限、分页、幂等及错误语义。内部队列操作不构成对外写入授权。
- 模型经 [DraftProvider](src/main/java/com/japhy/demo/analysis/application/DraftProvider.java) 接入，提示词置于 [prompts](src/main/resources/prompts)。当前 Mock 取首个非空行，单次等待上限 3 秒。空白或无法在输入中定位的证据必须拒绝，超时及调用异常走重试。保留脱敏的失败原因，区分草稿与正式结果。接入 Live 前先核对授权、数据范围和输出校验，禁止静默降级到 Mock。

## 组件验证

- 局部逻辑修改按类选测。仓库根 `scripts/verify.sh backend` 仅运行 AnalysisServiceTest、MergeTest、StatusTest 和 StructureTest，不含数据库、打包及 Web。持久化、Worker、HTTP 或构建变更从根按路径选测并补齐下列适用专项。
- 定向运行 `./mvnw -Dtest=AnalysisServiceTest,StatusTest,StructureTest test` 或其中受影响的类。领域规则用独立单元测试覆盖合法与非法状态转换，应用和接口测试覆盖权限边界、失败、超时与错误脱敏。[StructureTest](src/test/java/com/japhy/demo/StructureTest.java) 用 Spring Modulith 检查模块依赖，现有 ArchUnit 规则检查 `analysis` 的接口层和应用层对基础设施与 JDBC 的依赖。引入领域类时补验其依赖方向。
- 持久化、事务、迁移和锁用真实 PostgreSQL。运行 `./mvnw -Dtest=DatabaseTest test` 前确认 Docker 可用，核对 [Testcontainers 镜像摘要和启动条件](src/test/java/com/japhy/demo/DatabaseTest.java)。按影响验证重复请求、并发领取、退避、取消、过期接管、晚到结果与事务回滚。该测试关闭自动轮询，手工触发用例不能证明定时调度已运行。
- [WorkbenchTest](src/test/java/com/japhy/demo/WorkbenchTest.java) 在隔离 PostgreSQL 核对导入、范围、历史版本、回执与恢复。定时执行另用隔离栈的浏览器回归检查。
- `./mvnw test` 运行组件测试，`./mvnw verify` 还包括打包和制品检查，两者均可能启动数据库。
- 容器不可用时明确 PostgreSQL 验证缺口。分别标明测试使用的数据库、Mock 或 Live 模型，不能用模拟结果代替真实调用。
