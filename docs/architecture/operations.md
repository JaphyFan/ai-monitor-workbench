# 本地部署、容量与验证

[架构总览](overview.md) · [Compose 启动](../../README.md#本地启动) · [本地开发与排查](#本地开发与排查) · [建项决定](../adr/0001-local-workspace.md)

## 部署与运行边界

现有 [Compose](../../compose.yaml) 运行 `web`、`business`、`db` 三个服务，宿主端口仅绑定回环地址。Next.js 使用 `BUSINESS_URL` 访问业务服务。Java 服务通过 JDBC 访问 PostgreSQL，Flyway 管理表结构，数据保存在 `monitor-data` 卷。Worker 随业务服务运行。本机演示不鉴权，允许本机调用方读写演示数据。

启动业务服务会执行待应用的 Flyway 迁移。使用已有数据库前，按[升级与恢复](data-model.md#升级与恢复)核对目标、授权和恢复安排。暂停新提交，让旧 Worker 排空工作台任务，停止旧服务和其他写入方。**升级前将旧环境中的 `AI_LIVE_ENABLED` 设为 `false`，避免新服务沿用旧开关扩大可发送范围。**

当前基线仅支持空库初始化或已使用同一基线的库。旧迁移历史与新基线不兼容。启动后核对迁移记录、服务就绪和工作台查询。本文不授予迁移或部署权限。

[构建配置](../../services/business-service/pom.xml)将固定的[离线数据包](../source/AI全栈笔试_模拟数据包/README_数据说明.md)中的 `seed_all.json` 打入业务服务。更换数据包需重新构建。仅通过「加载测试数据」读取内置文件，禁止根据浏览器参数读取任意路径。模拟平台只作标签。默认 Compose 使用无需密钥的 Mock，启动、导入和状态查询均不请求模型。

启用 Live 前核对目标模型、数据留存条件和计费方式，再显式打开开关。[可选 Compose 配置](../../compose.live.yaml)仅向业务服务传入模型设置。HTTPS 服务需提供密钥，只有 `http://127.0.0.1` 和 `http://[::1]` 的回环地址允许免密，容器中的回环指向容器自身。启用后，任何能访问工作台的本机用户都可手动对内置或导入的有效模拟回答发起 Live 重新解析。目标名称、提问、回答原文和来源地址会送至模型服务，每次请求都可能收费。禁止导入或发送真实数据、凭据和敏感信息。

停用轮询前确认待处理操作可排空或持久保留。`monitor.worker=false` 仅停止领取。启动后核对租约、失败记录与未完成操作，禁止通过清库或重新导入恢复队列。永久丢弃专用开发库业务数据须明确授权，按[清库说明](#清空专用开发库)执行。

手动重新解析、模拟补采、卡住重试和[跨时点自动分析](audit-recovery.md#业务时点调度)使用后台队列。样本导入、查询、巡检和对账同步完成。验收时测量这些操作的耗时和失败恢复情况，再判断是否需要单独调度。

## 本地开发与排查

[首次启动](../../README.md#本地启动)使用独立 Compose 项目。以下命令从仓库根运行，默认项目名为 `monitor-demo`。

- 端口占用时，调整私有 `.env` 的 `PG_PORT`、`API_PORT` 或 `WEB_PORT`，同步修改宿主机访问地址。需要隔离已有环境时，选择未使用的项目名和端口，后续命令沿用同一 `-p` 参数。
- 启动失败时，先用 `docker compose -p monitor-demo -f compose.yaml ps` 核对容器状态，再查[业务服务就绪检查](http://127.0.0.1:8080/actuator/health/readiness)和 `docker compose -p monitor-demo -f compose.yaml logs business`。若 Flyway 报错，先核对[迁移基线](data-model.md#升级与恢复)，不要清库或改写迁移历史。
- 服务就绪后按[操作手册](../product/user-guide.md#导入数据)加载样本。切换模型时使用 [Live 配置与启停命令](../../README.md#mock-与-live)。

### 宿主机调试

只启动 PostgreSQL 时，运行 `docker compose -p monitor-demo -f compose.yaml up -d --wait db`。在两个独立终端分别启动 Java 和 Web。

| 工作目录 | 命令 | 环境 |
| --- | --- | --- |
| [业务服务](../../services/business-service) | `./mvnw spring-boot:run` | 提供与数据库卷一致的 `DB_PASSWORD`。非默认端口需同步调整 `DB_URL` 和 `SERVER_PORT` |
| [Web](../../apps/web) | 首次运行 `pnpm install --frozen-lockfile --ignore-scripts`，再运行 `pnpm dev` | `BUSINESS_URL` 指向宿主机上的业务服务。可用 `pnpm dev -p 3001` 将 Web 端口改为 3001 |

宿主进程不会自动读取 Compose 的 `.env`。配置示例见 [.env.example](../../.env.example)。若 Java 与免密模型同机运行，可使用 [HTTP 回环地址](spring-ai-live.md#厂商无关的配置)。

### Atlas 专用开发库

仅供已有 Atlas 环境且已获准使用项目专用库的开发者。先核对[升级与恢复](data-model.md#升级与恢复)，以下说明不授予迁移或删除权限。

使用 JDK 21、Node.js 26.12.1、pnpm 10.32.1、OpenSSH 和 PostgreSQL 客户端。首次配置时参照 [.env.local.example](../../.env.local.example) 创建仓库根目录的 `.env.local`，权限设为 600。填入经验证的 Atlas SSH 目标和项目专用库口令，按 Bash 赋值规则引用特殊字符。仅在已获准对目标库执行待应用迁移时，从仓库根运行[开发脚本](../../scripts/dev.sh)。

```bash
scripts/dev.sh
```

脚本通过 SSH 将本机 55433 转发到 Atlas 现有 PostgreSQL 的 5432，核对库名和用户名均为 `ai_monitor_workbench`，随后由 Spring Boot 执行待应用的 Flyway 迁移。启动过程不调用 Docker。访问[前端](http://127.0.0.1:3000)和[后端就绪检查](http://127.0.0.1:8080/actuator/health/readiness)。按 Ctrl+C 停止本机进程和隧道，保留远端数据。端口可在本地配置中调整。

### 清空专用开发库

**此操作提交后不可撤销。** 仅在明确获准永久丢弃目标库全部业务数据后使用。保持已核实的 Atlas 隧道连通，暂停导入、巡检、恢复等写入，等待队列排空并关闭所有工作台标签页。[清库脚本](../../scripts/reset-db.sh)读取根目录 `.env.local`，只连接本机转发端口的 `ai_monitor_workbench` 专用库，不会启动服务或执行迁移。

1. 运行 `scripts/reset-db.sh` 只读预览，核对目标、Flyway 安装序号、表名及行数。
2. 明确核对目标、影响范围和删除授权后，执行预览输出的 `scripts/reset-db.sh --execute <预览指纹>` 命令。目标或行数变化时须重新预览。指纹不能检测行数不变的内容变动。
3. 确认逐表为零且事务提交后，从新标签页打开根路径，避免旧标签页继续查询已清空的操作回执。要重新加载样本，可在工作台设置中确认导入。导入不能恢复原有巡检、操作回执和处理历史。

脚本动态清空所有非系统 schema 的普通表和分区表，包括后续新增表，仅保留 `public.flyway_schema_history` 迁移记录和表结构。表所属序列重置。遇到外部表、物化视图、锁超时或验空失败会回滚。

## 日均 10 万项的容量估算

以下为扩展设计，首版不实施。全天均摊约 1.16 项/秒。若要求 3 小时完成全部分析，目标为 100000 ÷ 10800 ≈ 9.26 项/秒。假设每项一次模型调用、平均用时 5 秒，无排队、限流或失败，理论并发下限为 47。该假设仅用于估算。

现有 [ReplayWorker](../../services/business-service/src/main/java/com/japhy/demo/analysis/interfaces/ReplayWorker.java) 每轮最多推进一个阶段，轮询间隔为 250 毫秒。生产容量还需扣除重试、外部限额和停机时间。上述数字未经过压测。

| 职能 | 达到瓶颈时优先调整 | 观察指标 |
| --- | --- | --- |
| 数据源与采集 | 按平台隔离并发与限额，分批生成计划，采集执行器可多实例领取 | 平台失败率、限流次数、积压年龄 |
| 调度与分析 | 有界并发、按空闲槽位领取、优先处理临近截止任务。测量数据库领取瓶颈后再评估独立消息系统 | 吞吐、租约接管、端到端耗时、模型配额与成本 |
| PostgreSQL | 先检查任务范围、版本查找与到期队列的索引和执行计划。历史增长后再评估按日期分区、冷热分离 | 慢查询、锁等待、写入量、明细与汇总差异 |
| 工作台 | 分页查询，原文按详情加载。大范围查询再考虑游标分页、增量汇总和定期重算 | 首屏耗时、响应大小、轮询负载、统计延迟 |

先在单服务和 PostgreSQL 下验证容量。当前方案无需 Redis、独立消息代理、全文或向量检索、独立 AI 服务或 Kubernetes。共享部署或扩大模型外发范围会改变[访问边界](access-boundaries.md)，实施前重新评估。

## 分阶段验证

下表对应[开发顺序](../product/workbench-features.md#开发顺序与优先级)，列出待取得的证据。开发检查命令和当前覆盖范围见[本地验证](overview.md#本地验证)。

| 阶段 | 交付目标 | 验证重点 |
| --- | --- | --- |
| 1 数据接入 | 生成并持久化计划、尝试和历史 | 真实 PostgreSQL 验证 144 项计划、140 次尝试、12 项零尝试。复验 V1 空库初始化、重复启动、重启后查询、整包重复导入跳过 619 条及回执复用 |
| 2 监测与溯源 | 总览、列表和详情共用有效版本查询 | 重算六阶段。核对筛选分母、P007 两版来源联动，补验两版均有效时只计一次且首次时间不变 |
| 3 AI 分析 | 异步六字段解析与并发保护 | 单元测试覆盖校验，数据库测试覆盖重复提交和晚到写入，启用轮询验证真实状态变化。单列 Live 验证或缺失原因 |
| 4 巡检与恢复 | 定位问题并从执行历史追踪补偿 | 验证指定两项恢复后全量有效 102 项，当前待恢复 42 项。原巡检仍保留当时的 44 项待恢复，仅有摘要的历史记录不再展示。核对后续补录和恢复不改变原有 5 组报表差异 |
| 5 演示与交付 | 时点回看和端到端演示 | 验证断线、浏览器多标签页、窄屏、键盘及历史只读。按[交付要求](../AI数据采集与分析工作台需求分析.md#6-笔试交付边界)核对[运行说明](../../README.md)、[简版架构说明](submission.md)与演示视频 |

当前 [DatabaseTest](../../services/business-service/src/test/java/com/japhy/demo/DatabaseTest.java) 关闭自动轮询，[浏览器冒烟测试](../../apps/web/e2e/status.spec.ts) 覆盖工作台设置内的服务状态，[工作台用例](../../apps/web/e2e/workbench.spec.ts)在临时库验证离线处理链。[LivePlaybackTest](../../services/business-service/src/test/java/com/japhy/demo/analysis/infrastructure/ai/LivePlaybackTest.java) 使用 Spring AI、本机 HTTP 替身和 Testcontainers PostgreSQL 验证按操作去重、草稿接管与版本生效。实际模型调用、业务验收与负载测试分别记录。
