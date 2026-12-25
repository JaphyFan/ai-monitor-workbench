# Web 工作台开发约定

适用于 `apps/web/`，继承[根指令及验证策略](../../AGENTS.md#按影响验证与交付)。路径和命令默认相对本目录。按 [package.json](package.json)、[锁文件](pnpm-lock.yaml)和 [TypeScript 配置](tsconfig.json)核对 Node.js 26.12.1、pnpm 10.32.1、依赖与脚本，保持 TypeScript 严格检查。

## 从页面定位实现

| 位置 | 职责与边界 |
| --- | --- |
| [src/app](src/app) | 页面装配、布局、元数据、加载、错误和未找到边界。工作台两页通过共享布局装配 [Workbench](src/features/workbench/Workbench.tsx)，路由不直接编排业务请求 |
| [src/features/dashboard](src/features/dashboard) | 监测总览负责交付摘要、回答表现、提问和引用明细 |
| [src/features/tasks](src/features/tasks) | 任务监测负责阶段、待恢复原因、巡检结果、列表、任务详情与恢复 |
| [src/features/workbench](src/features/workbench) | 两页共用导航、范围、快照、操作跟踪、版本定位、导入、配置和演示设置。浏览器只经同源 [Route Handler](src/app/api/workbench/route.ts) 查询与操作 |
| [src/features/status](src/features/status) | [queryStatus](src/features/status/queryStatus.ts) 在服务端校验本机同源请求并读取状态。[StatusPanel](src/features/status/StatusPanel.tsx) 负责展示和刷新入口。新交互、状态与数据访问编排归所属功能 |
| [src/shared/api](src/shared/api) | 封装传输、配置和响应校验。服务端实现不得随客户端组件打包，使用方按需导入类型 |
| [src/shared/ui](src/shared/ui) | 复用 [AppIcon](src/shared/ui/AppIcon.tsx)、通用控件和[设计变量](src/app/globals.css)。按需引入 Semi Design 组件与图标，复合业务控件沿用相同主题变量 |

共享层不得反向依赖功能或路由。业务控件先留在所属功能，出现稳定的跨功能用途后再共享。默认沿用服务端组件，只有需要浏览器能力或本地交互的部分才进入客户端边界。

## Semi Design 组件复用

- **最大化使用 Semi Design。已有组件能满足需求时，必须复用，不得自行重写。** 新增或修改控件时，先查 [共享 UI](src/shared/ui) 和所属功能中的现有实现，再核对项目锁定版本的 Semi 组件及其组合能力。导航、日期、表单、弹层、表格、分页和反馈等选型见[前端组件规范](../../docs/architecture/web.md#前端组件规范)。
- 优先通过组件属性、组合、渲染接口和主题变量适配需求。按需从 `@douyinfe/semi-ui/lib/es` 导入组件，图标使用 `@douyinfe/semi-icons`。封装只补充业务逻辑和必要的交互、样式或可访问性适配，不得仅为外观差异另写控件或重复实现组件已有的交互。
- 只有现有组件及其组合无法满足具体业务、原生语义或可访问性要求时，才可自写缺失部分。交付时说明评估过的组件、具体缺口和保留范围，按[组件验证](#组件验证)覆盖受影响的交互与页面。

### 前端代码审查必检项

逐项核对控件的核心交互由谁实现，优先直接复用，单个组件不足时再组合。例如，检查导航的选中态、日期的日历选择、分页的页码切换。仅引用 Semi 图标、基础按钮或样式不能证明已复用这些能力。审查结论写明采用的组件或组合。自研部分须核对上述例外依据、实现范围和验证结果，缺项或重复实现时退回修改。

## 请求、契约与安全

- 沿用 [readStatus](src/shared/api/status.ts) 的 `server-only` 边界，按 [OpenAPI](../../contracts/openapi/web-business/api.json) 校验响应。禁止浏览器直连业务服务，不向客户端传递密钥、特权请求头或原始内部异常。
- 状态查询使用受限的 `BUSINESS_URL`、禁止重定向、5 秒超时和 `no-store`。每次请求生成 `X-Request-ID`，核对成功响应头和正文 `requestId` 与请求一致，并校验 `mode` 和 `pending`。当前契约只允许 `mock`，数量必须为非负安全整数。
- 契约变化时核对[分领域源文件](../../contracts/openapi/web-business/README.md)与生成配置，运行 `pnpm generate` 并审查单文件契约及[生成类型](src/shared/api/generated/schema.ts)差异，再运行 `pnpm contract`。禁止手改生成物。新增字段或模式时核对运行时解析及所有展示分支。
- 本机演示不鉴权。工作台由[服务端适配器](src/shared/api/workbench.ts)限制本机来源、校验写入同源及[响应结构和任务归属](src/shared/api/validation.ts)。同步生成并核对[运行时字段定义](src/shared/api/generated/workbench.json)。
- 引入会话后按项目策略区分身份失效、权限不足和重新认证。界面隐藏操作不能代替服务端授权。模拟回答和模型输出按不可信文本展示。

## 刷新、状态与恢复

- 打开演示设置或点击其中的「刷新状态」时通过 Server Action 查询服务状态，模拟断线时明确标注并暂停查询。成功返回 `pending = 0` 时显示零项。超时、非成功响应、请求标识或载荷异常走不可用分支，保留可访问的告警、排查提示和刷新入口，不展示虚构数值。队列为零不能作为显示「加载测试数据」的依据。
- 沿用服务端刷新机制。可分享的筛选放入 URL，临时状态留在组件。切换查询时取消旧请求或忽略过期结果，防止旧响应覆盖新状态。卸载或身份变化时清理请求和订阅，并按身份、租户隔离缓存。
- 按实际流程覆盖加载、空、失败、重试、提交中和成功状态。表单即时反馈，保留可恢复输入，以服务端校验为准。提交时防重复，断线且写入结果未知时先查原操作，不自动重放非幂等请求。
- 按[桌面设计](../../docs/product/production-design/handoff.md)和[交互说明](../../docs/product/workbench-interactions.md)实现时，区分筛选范围、列表视图和详情选择。切换「待恢复」只过滤列表，保留统计分母。切换查询范围后清除旧巡检结论。关闭详情不取消后台任务。以真实接口状态驱动页面，不复用[离线原型](../../docs/product/workbench-prototype.html)的模拟结果作为业务数据。

## 可访问性与文案

- 使用语义控件、可访问名称、关联表单标签、可见焦点和键盘操作。窄屏、触摸和无悬停条件下主操作仍应可见、可执行。引入详情抽屉时核对打开、关闭、焦点返回和窄屏展示。
- 按[根布局](src/app/layout.tsx)的简体中文环境维护文案。日期、数字和金额按业务时区、地区与单位显示。接口标识和传输值保持原样，不因浏览器时区换算改变业务日期。口径待定时先确认，避免自行选用本机时区。

## 组件验证

1. 组件修改运行 `pnpm lint`、`pnpm typecheck` 和直接受影响的 `pnpm test <测试路径...>`。共享行为覆盖相关消费者，端内影响难以细分时运行 `pnpm test`。根入口 `scripts/verify.sh web` 覆盖这三项，不含构建和浏览器。用 Vitest 和 Testing Library 覆盖受影响的状态切换、错误恢复、表单和权限呈现。[状态面板测试](src/features/status/StatusPanel.test.tsx)区分正常数量与断线，变更时补验相关边界。构建或服务端边界变化补 `pnpm build`。
2. 仅验证界面行为时优先使用不连接业务服务的测试数据。侧栏交互可从根运行 `scripts/verify.sh check --paths apps/web/e2e/sidebar.spec.ts`，在临时副本用 Web 生产构建和本机随机端口运行 [Web 专项](e2e/sidebar-server.mjs)。结果只证明模拟数据下的交互。HTTP 边界和真实业务流程按根规则使用隔离栈。单独运行 `pnpm e2e` 前确认已安装 Chromium，[Playwright](playwright.config.ts) 的 `WEB_URL` 指向可用的本地测试栈。现有[冒烟用例](e2e/status.spec.ts)要求初始队列为空，覆盖连接、Mock 标识、刷新、缓存与 axe 检查。[工作台回归](e2e/workbench.spec.ts)仅在隔离的临时数据库运行，由根检查设置 `MONITOR_ISOLATED=1`。
3. 另按受影响流程检查控制台错误、长文本、滚动、窄屏横向溢出、主要操作可见性和适用的键盘、触摸交互。报告实际浏览器、视口、输入方式、服务与数据前提和未覆盖路径。分别说明组件测试、浏览器自动化、可访问性扫描和真机结果。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
