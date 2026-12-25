# AI 数据采集与分析工作台

工作台按品牌、产品、平台和业务日分析模拟 AI 回答。用户可以从提及率追溯到原文和证据，也可以通过巡检找出需要补采或重新解析的任务。首次导入内置样本后，**144 项任务中有 100 项有效完成、44 项待恢复**。

[操作手册](docs/product/user-guide.md) · [简要架构回答](docs/architecture/submission.md) · [接口契约](contracts/openapi/web-business/api.json) · [笔试题](docs/source/AI全栈工程师笔试题.md)

## 本地启动

默认用 [Docker Compose](compose.yaml) 启动 Web、业务服务和 PostgreSQL，无需模型密钥。ChatGPT、Gemini、Perplexity 仅为[模拟数据](docs/source/AI全栈笔试_模拟数据包/README_数据说明.md)中的平台标签。端口仅绑定本机，所有本机用户均可读写数据。请勿导入真实数据或开放公网访问。

准备 JDK 21、Node.js 26.12.1、pnpm 10.32.1、Docker 和 Compose 2.24.4 以上。首次下载依赖和镜像需要联网。启动 Docker 后，从仓库根目录操作。

**首次启动请使用新卷。** Flyway 会执行 [V1 初始化脚本](services/business-service/src/main/resources/db/migration/V1__init.sql)。旧 V1–V14 迁移历史与当前基线不兼容，已有环境请先核对[升级与恢复](docs/architecture/data-model.md#升级与恢复)。

1. 参照 [.env.example](.env.example) 创建私有的 `.env`，将占位值替换为随机口令。同一数据库卷沿用原口令。保留已有配置，勿提交该文件。

   ```dotenv
   DB_PASSWORD=replace_with_a_unique_local_password
   PG_PORT=55432
   API_PORT=8080
   WEB_PORT=3000
   AI_LIVE_ENABLED=false
   ```

2. 依次执行以下命令。两个镜像只复制构建产物，修改源码后需重新打包对应服务。

   ```bash
   (cd services/business-service && ./mvnw clean package -DskipTests)
   (cd apps/web && pnpm install --frozen-lockfile --ignore-scripts && pnpm build)
   docker compose -p monitor-demo -f compose.yaml up --build --wait
   ```

3. 打开[监测总览](http://127.0.0.1:3000)，在「工作台设置」点「刷新状态」确认 Mock，再选「加载测试数据」→「确认导入」→「完成」。重复导入会跳过已有记录。

使用结束后运行 `docker compose -p monitor-demo -f compose.yaml down`，保留数据库卷。端口冲突、启动排查和宿主机调试见[本地运行说明](docs/architecture/operations.md#本地开发与排查)。

## 查看指标与处理异常

在总览选择监测对象、平台和业务日期，点击指标可核对回答。到[任务监测](http://127.0.0.1:3000/tasks)点「运行巡检」，打开待恢复任务，按原因选择补采、重新解析或重试。进度和结果见「执行历史」。

每个 `(asset_id, platform, business_date)` 只计一次，取观察时点最新通过校验的版本。首次导入时，完成率为 100 / 144 = 69.44%，提及率为 68 / 100 = 68%。[六阶段统计口径](docs/architecture/data-model.md#一个业务键如何计数)区分执行、采集、分析与有效完成。

## Mock 与 Live

- **Mock（默认）** 使用本地规则解析，不调用外部模型，无需密钥。预置分析结果来自导入文件。
- **Live** 仅支持提供 **OpenAI Chat Completions 兼容接口** 的模型服务。手动重新解析单条回答时，业务服务通过 `POST /chat/completions` 调用所选模型。

本项目未附可用的模型端点和密钥，V5 的真实调用仍待验证。[旧版评测](docs/architecture/spring-ai-live.md#promptfoo-提示词对比评估)不覆盖 V5。

启用 Live 后，任何可访问工作台的本机用户都能将所选模拟回答的目标名称、问题、原文和来源地址发送到模型服务，可能产生费用。请先确认数据去向和计费方式，禁止发送真实数据、凭据或敏感链接。

1. 在私有 `.env` 中设置以下参数。替换服务地址和模型名，填入 HTTPS 服务密钥。地址保留版本段，省略 `/chat/completions`。

   ```dotenv
   AI_LIVE_ENABLED=true
   AI_BASE_URL=https://gateway.example/v1
   AI_MODEL=your-model-name
   AI_API_KEY=
   ```

2. 等待在途操作结束，再叠加 [Live 配置](compose.live.yaml) 启动业务服务。

   ```bash
   docker compose -p monitor-demo -f compose.yaml -f compose.live.yaml up -d --wait business
   ```

3. 在「工作台设置」确认模型显示「已配置」，这只代表本地配置有效。在任务详情选择回答和 Live，点「重新解析」。提交后选择器回到 Mock。超时先查执行历史，避免重复计费。
4. 关闭 Live 时，等队列排空，将 `AI_LIVE_ENABLED` 改回 `false`，执行 `docker compose -p monitor-demo -f compose.yaml up -d --wait business` 并刷新状态确认。更多参数、升级注意事项和校验规则见 [Spring AI 接入说明](docs/architecture/spring-ai-live.md)。

## 技术选型与取舍

本机演示优先考虑离线可用、结果可追溯和任务可恢复。以「重新解析」为例，用户提交命令后即可查看受理回执，后台再执行解析。只有通过校验的结果才参与统计。

| 技术选择 | 为什么适合这个工作台 | 代价与取舍 |
| --- | --- | --- |
| [React、TypeScript、Semi Design](apps/web/package.json) | 总览和任务页共享筛选条件与任务类型，复用表格、选择器和抽屉，方便从指标下钻到原文。 | 密集表格在窄屏上仍需调整布局。组件升级后要复测筛选、抽屉和键盘操作。 |
| [Next.js 服务端](docs/architecture/web.md) | 浏览器只访问同源接口。Next.js 校验请求、转发给业务服务并检查响应，数据库和模型凭据留在服务端。 | 每次请求多一次转发。排查超时时要区分 Web 转发、业务处理和后台任务耗时。 |
| [OpenAPI 与 TypeScript 类型生成](contracts/openapi/web-business/README.md) | 同一份契约生成前端类型和运行时校验所需的结构，减少两端各自维护字段造成的偏差。 | 严格校验可能拒绝新增的响应字段。改动接口时需同步更新契约、生成文件和消费方，并验证实际请求。 |
| [Java 21、Spring Boot 模块化单体](docs/architecture/overview.md) | 监测、分析、巡检和工作台按职责分开。一次命令可以在同一事务中登记尝试、保存回执并入队，避免只写成功一部分。 | API 与 Worker 共享进程资源。若压测显示后台解析拖慢查询，优先考虑将 Worker 独立部署。 |
| [PostgreSQL、Flyway](docs/architecture/data-model.md) | 用唯一约束和外键维护任务、采集和分析版本的关系。保留历次尝试，便于核对首次有效时间和报表差异。Flyway 管理建表与升级脚本。 | 历史版本会增加存储和查询开销。数据量增长后，先检查慢查询和索引，再评估按业务日分区。 |
| [PostgreSQL 持久化队列](docs/architecture/audit-recovery.md) | 任务与业务记录存入同一数据库，省去独立消息服务。Worker 用 `SKIP LOCKED` 跳过已锁定的任务，写回时校验租约，防止过期执行覆盖新结果。 | 轮询会持续访问数据库。先观察最老任务等待时间、积压量和锁等待，确认领取任务成为瓶颈后再评估独立消息队列。 |
| [本地 Mock 与 Spring AI Live](docs/architecture/spring-ai-live.md) | Mock 便于离线复现。手动选择 Live 可用同一条原文对照模型结果，两种模式都要校验证据和引用。 | Mock 规则难以判断复杂语义。Live 目前仅支持 Chat Completions 兼容协议，该协议支持最广，没有实现response协议。 |
| [Docker Compose](compose.yaml) | 将 Web、业务服务和数据库放在同一份配置中，便于在本机复现运行环境。 | 本机需安装 Docker，并提前构建前后端产物。当前部署未覆盖多机容灾和自动扩缩容。 |

## 完成范围

- **已实现** 离线导入与持久化、筛选与指标对比、任务和版本溯源、异步解析、巡检、补采与重试、报表重算与修正记录。详见[功能清单](docs/product/workbench-features.md)。
- **未实施**
  - **手动录入** 暂不支持在页面逐条录入数据。当前可一键导入内置样本或上传自定义 JSON 模拟包。
  - **独立识别引用来源** 由于 Mock 数据的引用判定规则尚不明确，当前 Mock 解析仅在回答正文出现完整采集地址时，直接将该地址作为分析引用，不提取其他链接。
  - **Prompt 评测体系** 当前仅对 V5 提示词做了基础测试，尚未建立完整的评测体系。
  - **逐指标含义校准** 已提供指标定义和计算公式，尚未结合业务样例逐项核对各指标的含义、统计范围和判定标准。
  - **信息密度优化** 监测总览和任务列表仍需精简重复信息，优先展示核心指标、异常原因和常用操作。

## AI 工具与人工检查

| 环节 | 我做了什么 | Codex 做了什么 |
| --- | --- | --- |
| 产品 | 我审核设计方案，确定工作台以监测总览和任务监测为核心。 | 对照试题探索产品形态和 UI 方向，梳理流程与业务实体，划分[功能模块](docs/product/workbench-features.md)。 |
| 开发 | 我负责[架构选型](#技术选型与取舍)，逐个模块审查和修改技术方案。 | 按审定方案实现前端页面、后端接口、数据存储和任务调度。 |
| 测试 | 我按模块整理测试场景和验收标准。 | 用 Playwright 无头浏览器做[端到端测试](apps/web/e2e/workbench.spec.ts)，用 Testcontainers 做[服务端集成测试](services/business-service/src/test/java/com/japhy/demo/WorkbenchTest.java)。 |
| 验收 | 我判断页面布局、交互和业务流程是否符合产品预期。 | 在测试阶段验证导入、分析、巡检和恢复等基础功能。 |

## 验证与文档

启动命令跳过 Java 测试。安装 Python 3 后，在 Git 仓库根运行 `scripts/verify.sh plan` 预览检查范围，再运行 `scripts/verify.sh check`。环境准备、专项检查和完整回归见[本地验证](docs/architecture/overview.md#本地验证)。

- [产品概览](docs/product/product-overview.md) · [需求分析](docs/AI数据采集与分析工作台需求分析.md) · [样本验收基线](docs/product/workbench-features.md#验收基线与待定口径)
- [架构总览](docs/architecture/overview.md) · [巡检与恢复](docs/architecture/audit-recovery.md) · [OpenAPI 维护与类型生成](contracts/openapi/web-business/README.md)
