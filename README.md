# AI 数据采集与分析工作台

桌面版工作台使用[离线模拟数据](docs/source)。默认进入「监测总览」。空库时总览和任务监测保留页面内容，缺失数据以占位符表示；可在「演示设置」中选择「数据导入」或「加载演示数据」，也可从「监测总览」页头导入文件。数据读取期间显示页面模块和加载占位，读取失败可刷新重试。校验通过后核对预览，点「确认导入」合并记录。按监测对象、平台和业务日期范围查看总览、分析表现、巡检差异，打开任务即可核对证据并按需重新解析或补采。

巡检按所选监测对象、平台、业务日期和模拟时点核对任务与报表。没有任务时仍会核对可用报表，两者均为空时提示「当前范围暂无可巡检数据」。演示设置在有可选时点时允许切换。

## 文件导入

选择与 [seed_all.json](docs/source/AI全栈笔试_模拟数据包/seed_all.json) 结构一致的 UTF-8 JSON 离线模拟包，单文件上限 1 MiB。请勿上传真实数据或凭据。九个数组均须提供，行内未知字段会在预览时被拒绝。任务清单应覆盖文件内启用对象、平台和业务日的组合。业务日从任务清单提取，示例包包含 144 项任务、共 619 条记录。

校验和预览不写库。格式、文件内部唯一键或关联错误时修正文件再选。确认前可展开「查看跳过明细」按原因筛选。与库内重复、冲突或依赖冲突的记录会跳过，其他记录追加。确认后显示实际新增和跳过数。导入完成后保留当前页面和筛选，页面隐藏旧巡检摘要，原巡检记录仍保留。后续导入保留当前模拟时点，查看更晚的任务时请在「演示设置」切换时点。已有任务和报表按模拟时点和筛选范围展示，无需重新导入。

导入确认后，九类业务记录分别存入对应的表。后续合并从这些表读取已导入的记录，保留每次操作的回执。重新解析和补采产生的记录单独按演示代次管理。详见[数据模型](docs/architecture/data-model.md)。

## 可选的模型接入

任务详情支持对一条已核准的内置回答选择 Live。默认关闭，离线演示、导入、补采和普通队列均无需密钥。服务端使用 Spring AI，首版支持 Chat Completions 兼容服务。通过 `AI_BASE_URL`、`AI_MODEL` 和 `AI_API_KEY` 切换目标，默认请求时限 60 秒、输出上限 5000 Token、并发 1、自动重试 0。

启用前按[接入说明](docs/architecture/spring-ai-live.md#准备单次授权)核对数据去向、费用和单次授权。仅配置密钥或点击页面不会授予外发权限。真实外发需另行批准。配置失效或调用失败时可查看尝试记录，系统不会自动重发。

## 本地开发（Atlas PostgreSQL）

**使用已有数据库前先核对[升级与恢复](docs/architecture/data-model.md#升级与恢复)。** 启动业务服务会触发 Flyway。V6 会在事务内重构现有 12 张业务表，移除 `import_batch.catalog` 和重复的整行 JSON。V7 将 16 个来源字段拆为独立列，移除九张表的 `source_meta`。[V8](services/business-service/src/main/resources/db/migration/V8__live_analysis.sql) 增加工作区标识、分析模式和调用记录表，共 13 张业务表。升级前排空工作台队列，存在未完成任务时 V8 会中止。各版本分别提交。须先确认目标库、待迁移版本和操作授权，停止旧服务和 Worker 写入。迁移成功后配套切换业务服务和 Web。以下启动示例不授予迁移权限。

使用 JDK 21、Node.js 26.12.1、pnpm 10.32.1、OpenSSH 和 PostgreSQL 客户端。首次配置时参照 [.env.local.example](.env.local.example) 创建仓库根目录的 `.env.local`，权限设为 600。填入经验证的 Atlas SSH 目标和项目专用库口令，按 Bash 赋值规则引用特殊字符。已有配置直接运行以下命令。

```bash
scripts/dev.sh
```

脚本通过 SSH 将本机 55433 转发到 Atlas 现有 PostgreSQL 的 5432，核对库名和用户名均为 `ai_monitor_workbench`，随后由 Spring Boot 执行待应用的 Flyway 迁移。仅连接已获准迁移的专用开发库。启动过程不调用 Docker。访问[前端](http://127.0.0.1:3000)和[后端就绪检查](http://127.0.0.1:8080/actuator/health/readiness)。按 Ctrl+C 停止本机进程和隧道，保留远端数据。端口可在本地配置中调整。

## 清空专用开发库

仅在确认可永久丢弃全部业务数据后使用。保持已核实的 Atlas 隧道连通，暂停导入、巡检、恢复等写入，等待队列排空并关闭所有工作台标签页。脚本读取根目录 `.env.local`，只连接本机转发端口的 `ai_monitor_workbench` 专用库，不会启动服务或执行迁移。

1. 运行 `scripts/reset-db.sh` 只读预览，核对目标、Flyway 安装序号、表名及行数。
2. 执行预览输出的 `scripts/reset-db.sh --execute <预览指纹>` 命令。目标或行数变化时须重新预览。指纹不能检测行数不变的内容变动。
3. 确认逐表为零且事务提交后，从新标签页打开根路径，避免旧标签页继续查询已清空的操作回执。要重新加载样本，可在演示设置中确认导入。导入不能恢复原有巡检、操作回执和处理历史。

脚本动态清空所有非系统 schema 的普通表和分区表，包括后续新增表，仅保留 `public.flyway_schema_history` 迁移记录和表结构。表所属序列重置。遇到外部表、物化视图、锁超时或验空失败会回滚。提交后不可撤销。

## 可选的独立 Compose 演示环境

需要 JDK 21、Node.js 26.12.1、pnpm 10.32.1、Python 3、Docker 和 Compose 2.24.4 以上。首次构建需联网获取依赖。请从项目根目录运行。

```bash
(cd services/business-service && ./mvnw verify)
(cd apps/web && pnpm install --frozen-lockfile --ignore-scripts && pnpm build)
printf '本地数据库口令: '
read -rs DB_PASSWORD
export DB_PASSWORD
docker compose up --build --wait
```

口令使用终端隐藏输入，首次自行设置非空值，后续复用同一个值。请勿把口令写进版本库。访问[本地工作台](http://127.0.0.1:3000)，在「演示设置」中查看和刷新服务状态。仅供本机合成数据演示，无鉴权，所有本机用户均可查看离线原文及操作演示数据。业务服务启动时由 Flyway 升级目标数据库，使用已有数据库前核对备份和[升级边界](docs/architecture/access-boundaries.md#本地演示)。使用 `docker compose down` 停止当前开发栈并保留数据库卷。改动源码后重新构建对应产物。

本机调试可只启动 `docker compose up -d --wait db`，分别在 services/business-service 运行 `./mvnw spring-boot:run`、apps/web 运行 `pnpm dev`。业务服务继承 DB_PASSWORD，默认地址见 [.env.example](.env.example)。如端口冲突，可调整 PG_PORT、API_PORT 和 WEB_PORT，宿主进程的 DB_URL 和 BUSINESS_URL 需相应调整。

## 演示路径

1. 在首次导入后的默认时点查看 144 项任务和 100 项有效结果。监测对象来自当前数据包，选择品牌会包含旗下产品。
2. 选择业务日期 2026-10-11 至 2026-10-12，核对 72 项任务及 51 项有效结果。总览显示提及、推荐、趋势、平台和值得关注的提问。展开「更多指标」，从「引用覆盖率」查看引用来源。起止同日查单日，清空日期回到全部可见业务日。
3. 重置筛选后进入[任务监测](http://127.0.0.1:3000/tasks)，运行巡检，查看 44 项待恢复和 5 组报表差异。打开任务核对回答、证据和执行历史。按[验收基线](docs/product/workbench-features.md#验收基线与待定口径)完成指定两项恢复后，当前待恢复为 42 项。在相同范围和时点查看原巡检，仍能看到当时的 44 项。升级前仅保留摘要的巡检会提示无法还原当时的明细。
4. 在「演示设置」中切换时点或模拟故障。默认演示仅使用 Mock，无外部模型调用。

## 验证

开发时按本次改动选测。以下示例只检查日期选择器涉及的 Web 行为。

```bash
scripts/verify.sh plan --paths apps/web/src/shared/ui/DateRangePicker.tsx
scripts/verify.sh check --paths apps/web/src/shared/ui/DateRangePicker.tsx
```

有 HEAD 且没有无关改动时可用 `scripts/verify.sh check` 自动识别变更。首次提交前用 `--paths` 列出本次文件。有 HEAD 时也可指定目录，只选目录内的变更。并行开发时限定本次范围。预览不执行测试。组件诊断入口有 `docs`、`web`、`backend`，跨端契约用 `contract`，初始化验收或完整回归用 `full`。

只有浏览器检查需要 Chromium，可在 `apps/web` 中运行 `pnpm exec playwright install chromium`。侧栏专项用本地 Web 测试数据，真实链路用独立临时 Compose 栈。检查结果见 `.quality/runs/<id>/result.json`。各入口的覆盖和局限见[本地验证](docs/architecture/overview.md#本地验证)。

## 项目入口

- [产品概览](docs/product/product-overview.md)与[需求分析](docs/AI数据采集与分析工作台需求分析.md)描述目标与验收口径。
- [架构与验证](docs/architecture/overview.md)区分当前实现与首版设计，按职能说明[前端架构](docs/architecture/web.md)、[后端包结构](docs/architecture/business-service.md)和[数据归属](docs/architecture/data-model.md)。本地部署依据见[建项决定](docs/adr/0001-local-workspace.md)。
- [Spring AI 接入方案](docs/architecture/spring-ai-live.md)和[架构提案 0004](docs/adr/0004-spring-ai-live.md)说明如何通过通用配置切换对话模型、按需扩展协议并重新解析单条回答。首个适配器采用 Chat Completions 兼容协议。默认演示保留 Mock。
- [OpenAPI 源文件](contracts/openapi/web-business/README.md)按领域维护。在 apps/web 中运行 `pnpm generate` 同步[单文件契约](contracts/openapi/web-business/api.json)、类型与运行时定义，用 `pnpm contract` 检查引用和生成漂移。
- 本次使用 AI 辅助整理需求、实现工作台和自动化检查。人工复核、业务演示与 Live 验证仍待完成。
