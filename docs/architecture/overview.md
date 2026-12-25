# 架构与验证

首版保留[功能清单](../product/workbench-features.md)中 **10 个产品模块、36 个功能点**。监测总览和任务监测共享范围和操作进度，服务状态在工作台设置中查看，后端在 `com.japhy.demo` 下按 4 个业务模块组织。PostgreSQL 的 14 张业务表包含队列和调用记录，Worker 在 Spring Boot 进程内运行。沿用[建项决定](../adr/0001-local-workspace.md)的三个本地部署单元。

本机演示默认使用 Mock，不向模型服务发送数据。启用 Live 后，本机用户可在任务详情选中一条符合条件的内置或导入模拟回答，显式选择 Live 并通过 [Spring AI](../adr/0004-spring-ai-live.md) 重新解析。统计口径与模块分工见[有效结果选择](../adr/0002-effective-result.md)和[数据写入职责](../adr/0003-module-ownership.md)。

## 目标架构

```mermaid
flowchart TB
    UI["浏览器 · 工作台与详情"] --> Web["Next.js 服务端"]
    subgraph Business["Spring Boot 模块化单体"]
        Monitor["monitoring · 计划、导入与采集"]
        Read["workbench · 统计与溯源"]
        Audit["audit · 巡检与恢复"]
        Analyze["analysis · 解析、校验与 Worker"]
    end
    Web --> Read
    Read --> Monitor
    Read --> Audit
    Read --> Analyze
    Web -->|队列状态| Analyze
    Seed["只读模拟数据包"] --> Monitor
    Audit -->|查询分析记录| Analyze
    Analyze -->|复用原文或离线补采| Monitor
    Analyze --> Mock["本地 Mock"]
    Analyze -.-> Live["Spring AI · 手动选择 Live 重新解析单条回答"]
    Read --> DB[("PostgreSQL")]
    Monitor --> DB
    Audit --> DB
    Analyze --> DB
```

| 操作 | 执行方式 | 数据依据 |
| --- | --- | --- |
| 查看配置、生成计划、加载离线数据 | 同步执行，校验后在一个事务内提交业务数据 | 导入批次、应有任务和原始历史 |
| 总览、列表、详情、巡检与报表核对 | 同步查询或计算，巡检保存当时的摘要与问题明细 | 同一范围和时点的任务、尝试、采集、分析版本及原始快照 |
| 重新解析、补采、卡住重试 | 共用一套持久化队列与 Worker | 一次业务尝试串联操作、采集和结果。模型草稿通过校验后才可计入统计 |

同步操作仍展示真实阶段、失败原因与重试入口。是否增加后台作业以实际耗时和恢复需要判断。首版没有独立调度中心。

## 按职能查阅

| 职能 | 主要问题 | 对应功能 |
| --- | --- | --- |
| [Web 工作台](web.md) | 如何组织页面、筛选、版本选择、断线恢复和演示状态 | M01–M10 |
| [服务端业务模块](business-service.md) | 谁生成计划、接入历史、管理业务数据和编排操作 | M01–M09 |
| [数据模型](data-model.md) | 如何关联任务、尝试、回答和版本，按业务键去重 | M01–M09 |
| [服务访问与数据边界](access-boundaries.md) | 谁负责授权、租户隔离、敏感数据保护和兼容性 | 跨端 |
| [AI 分析与异步执行](analysis-worker.md) | 如何领取任务、核验证据、处理超时和拒绝晚到结果 | M07、M09 |
| [Spring AI 接入方案](spring-ai-live.md) | 如何配置模型、核对发送内容和费用风险、验证解析结果 | M07 |
| [巡检与恢复](audit-recovery.md) | 如何在截止前发现缺口、选择补偿动作和核对历史报表 | M04–M06、M08–M10 |
| [部署、容量与验证](operations.md) | 如何运行本地演示、估算日均 10 万任务和分阶段验证 | 全流程 |

## 边界

选用 Web Workspace，范围为 whole-project，部署方式为本地 Compose。浏览器访问 apps/web 的 Next.js App Router，服务端根据[现行契约](../../contracts/openapi/web-business/api.json)访问 services/business-service。后端通过 JDBC 访问 PostgreSQL。Web 不直连模型或数据库。服务不可用、队列为零和业务空库分别处理。变更前核对消费方、版本和兼容窗口。

工作台通过同源接口查询、发起业务操作并轮询进度。本机演示没有用户鉴权。启用 Live 后，任何能访问工作台的本机用户都可把目标名称、提问、回答原文和来源地址发送至配置的模型服务，每次操作都可能产生费用。禁止导入或发送真实数据、凭据和敏感信息。共享部署前需重新评估认证和租户授权，详见[服务边界](access-boundaries.md)。

| 能力 | 触发与依赖 | 数据、失败和退出条件 | 验证 |
| --- | --- | --- | --- |
| business/persistence-postgresql | 持久化与并发恢复，业务服务使用 DB_URL、DB_PASSWORD 和 Flyway | 仅本地模拟输入，数据库失败时就绪检查失败，变更须保留存量记录 | DatabaseTest、Compose readiness |
| business/scheduled-worker | 异步解析，应用内轮询 | 按请求键去重，领取次数和未过期租约防止晚到覆盖。通常租约 30 秒，Live 登记发送时默认延至 90 秒。[升级](operations.md#部署与运行边界) 前排空在途工作台任务并关闭旧 Live 开关 | DatabaseTest、WorkbenchTest、LivePlaybackTest |
| business/model-provider-adapter | 工作台通过 `AnalysisDraftProvider` 生成六字段 Mock 或 Live 草稿 | Live 发送前复核输入与目标配置，每次操作最多发送一次。业务服务核对归属、证据、引用和目标一致性后判定版本是否生效 | WorkbenchTest、LivePlaybackTest 和模型适配测试。真实模型调用和语义准确性分别验收 |

## 版本依据

2026-12-22 核对[Spring Boot 运行条件](https://docs.spring.io/spring-boot/system-requirements.html)、[Spring Modulith 元数据](https://repo.maven.apache.org/maven2/org/springframework/modulith/spring-modulith-core/2.2.0/spring-modulith-core-2.2.0.pom)和[依赖管理](https://repo.maven.apache.org/maven2/org/springframework/boot/spring-boot-dependencies/4.2.0/spring-boot-dependencies-4.2.0.pom)。JDK 21.0.10、Maven Wrapper 3.3.4 / Maven 3.9.16、Spring Boot 4.2.0、Modulith 2.2.0、Testcontainers 2.0.5。Java 依赖以 pom.xml 和父 BOM 为准。

核对 [Node.js](https://nodejs.org/dist/v26.12.1/SHASUMS256.txt)、[Next.js 安装条件](https://nextjs.org/docs/app/getting-started/installation)、[npm 包元数据](https://registry.npmjs.org/next/16.5.3)和 [PostgreSQL 支持周期](https://www.postgresql.org/support/versioning/)。Node 26.12.1、pnpm 10.32.1、Next.js 16.5.3、React 19.3.1、Tailwind 4.3.5。依赖见 package.json 和 pnpm-lock.yaml。Web 优先复用 Semi Design 组件和图标，按需导入。组件分工、主题映射和原生控件的适用范围见[前端组件规范](web.md#前端组件规范)。Docker Hub 的 PostgreSQL 17.12、Node 和 Temurin 镜像按摘要固定。

## 本地验证

从仓库根运行以下命令。统一入口需要 Python 3 和 Git。按需选择检查，启动步骤的 `-DskipTests` 会跳过 Java 测试。

```bash
scripts/verify.sh docs
(cd apps/web && pnpm lint && pnpm typecheck && pnpm test)
(cd services/business-service && ./mvnw verify)
```

Web 单独检查前在 `apps/web` 运行 `pnpm install --frozen-lockfile --ignore-scripts`。Maven 数据库测试和整栈浏览器检查需要 Docker。完整回归前在 `apps/web` 运行 `pnpm exec playwright install chromium`，再从根目录运行 `scripts/verify.sh full`。整栈检查使用独立的临时 Compose 环境。

### 按改动选测

例如，只修改日期选择器时，先预览将执行的命令，再用相同路径执行检查。

```bash
scripts/verify.sh plan --paths apps/web/src/shared/ui/DateRangePicker.tsx
scripts/verify.sh check --paths apps/web/src/shared/ui/DateRangePicker.tsx
```

参考治理仓库 Quality Gate Standard 3.7.0，项目仅提供本地开发验证。[统一入口](../../scripts/verify.sh)由[执行器](../../scripts/verify.py)和[选测规则](../../scripts/verify_plan.py)实现。预览和执行共用规则，每次针对当时的文件重新计算。

- `scripts/verify.sh plan` 只打印计划。默认预览 `check`，可用 `--profile full` 等查看指定入口。核对路径、命中依据、命令、排除项及候选摘要。
- `scripts/verify.sh check` 比较固定 HEAD 与当前工作区，合并暂存、未暂存和未忽略的新文件，保留删除和改名前后两条路径。没有变更时仅检查结构。
- `plan` 和 `check` 可用 `--paths 文件...` 限定本次输入。有 HEAD 时也可指定目录，仅选目录内的实际改动。并行开发时列全本次路径，改名列两端。首次提交前自动比较会阻断，需显式提供现有文件或使用专项。未映射路径、无效路径或无法还原的旧文件须先核对影响。显式路径不能取消该路径触发的专项，未列入的变更没有覆盖保证。

| 入口或命中范围 | 检查与依赖 |
| --- | --- |
| `docs` 或普通文档 | 文件、链接、结构及基本敏感文本检查。服务打包使用的 `seed_all.json` 另选 WorkbenchTest |
| 验证脚本 | 入口语法、选测与执行器回归。命令记录器只证明路由、失败传播和输入核对 |
| `web` 或端内 UI | Node 与 pnpm 版本、冻结锁文件安装、lint、类型检查和 Vitest。按路径可收窄页面及日期测试。侧栏交互用 Web 生产构建和本地测试数据跑 Playwright，核对首屏与交互，无 Java、Docker 或数据库。构建输入或路由变化追加生产构建 |
| `backend` 或 Java 内部逻辑 | 本端不依赖数据库的测试，按路径可收窄到相关类。持久化、迁移和队列选择对应 Testcontainers PostgreSQL 用例。依赖或打包变化执行 Maven verify |
| `contract` 或 HTTP 边界 | Web 检查、[契约生成与漂移检查](../../contracts/openapi/web-business/README.md)、Java 提供方相关测试、两端制品和真实隔离链路。按具体变更另核对成功和失败分支 |
| Worker、容器或整栈 E2E | 选择相应服务专项及制品，在独立 Compose 栈验证服务、浏览器、定时处理与恢复。数据库单测不能证明轮询 |
| `full` | 初始化验收或显式完整回归。含门禁自测、Web 检查、契约、Maven clean verify、真实数据库、Java SBOM、生产构建和隔离栈 Playwright，覆盖状态刷新、缓存、axe、导入、范围、巡检、证据与恢复 |

多项变更合并依赖并去重。路径无法推断所有业务语义，新增消费者、跨端投影、事务或硬风险须核对规则并补跑对应专项。统一入口复制 Git 在管和未忽略的新文件到临时目录，比对前后内容、权限和工作区。任一执行失败即停止，后续项保留 NOT_RUN。结果按运行号在 `.quality/runs/<id>/result.json` 原子导出，不复用旧结果。修复后优先重跑失败项与受影响项。

临时副本只用于诊断，没有独立提交验证 worktree、受信来源证明、远程 CI 或发布资格。基础敏感文本检查不替代专用扫描。发布前另行执行前端 pnpm audit、后端 ./mvnw org.owasp:dependency-check-maven:13.1.0:check、镜像与凭据扫描，先核准外部服务和数据范围。真实模型、生产部署、业务验收均独立验证。
