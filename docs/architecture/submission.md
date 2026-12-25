# 简要架构回答

## 系统架构

**当前实现**　工作台从离线包导入计划、执行记录和回答。Next.js 转发同源请求，Spring Boot 处理命令和巡检。解析、补采和重试先入队，进程内的 Worker 异步执行。PostgreSQL 同时保存队列和业务数据。

```mermaid
---
config:
  flowchart:
    nodeSpacing: 16
    rankSpacing: 42
    padding: 8
---
flowchart TB
    UI["浏览器<br/>经 Next.js"] <-->|/api/v1| API
    subgraph S["Spring Boot"]
        API["工作台 API · 调度与查询"]
        API --> I["导入计划、原文<br/>预置分析与报表"]
        API --> Q["登记尝试<br/>入队与回执"]
        API --> A["全量巡检<br/>报表纠错"]
        W["异步 Worker"]
        W --> M["本地 Mock"]
        W --> L["Spring AI"]
        M & L --> V["校验与版本写回"]
    end
    DB[("PostgreSQL · 数据与队列")]
    I & Q --> DB
    A <--> DB
    W <-->|租约| DB
    V --> DB
    L <-.->|手动 Live| P["外部模型"]
    style S fill:#f4f8ff,stroke:#7394c3
    style DB fill:#f0faf7,stroke:#489680
```

## 1. 每天 10 万条逻辑任务，如何扩展？

**扩展设计**　假设 10 万项在 3 小时内完成，每项调用模型一次，平均耗时 5 秒，则需每秒完成约 9.26 项，至少保持 47 个并发调用。实际容量还要按平台配额、峰值和重试率压测。

| 环节 | 扩展方式 |
| --- | --- |
| Connector | 每个平台独立适配协议和返回格式，分别限流、熔断，避免单个平台阻塞其他平台。 |
| Collector | 按平台拆分采集批次，横向增加采集进程。按业务键保存原文和尝试，临时失败退避重试并设置上限。 |
| 队列与 Runner | 按截止时间优先领取，按平台限制并发。监测最老任务等待时间和积压量，按剩余交付时间增减 Runner。 |
| PostgreSQL | 为业务键、结果版本和待领取任务建立索引。先检查慢查询和锁等待，再决定是否按业务日期分区。 |
| 前端查询 | 服务端筛选、游标分页，详情按需取原文。总览读增量汇总，定期与明细对账。合理拆分接口。 |

保留单体服务和数据库队列。若压测确认领取争用影响交付，再引入独立消息队列。当前筛选和聚合可用 SQL 完成，暂不引入 Elasticsearch 或 Kubernetes。

## AI 与人工检查

我确定产品形态、UI 方向和技术架构，审查并修改各模块方案，制定验收标准，重点验收产品体验。Codex 梳理业务流程、划分模块、编写代码，并用 Playwright 和 Testcontainers 验证基础功能。[分工说明](../../README.md#ai-工具与人工检查)

<div style="break-before: page; page-break-before: always"></div>

## 2. API 如何认证、授权、隔离租户和兼容版本？

| 设计项 | 处理方式 |
| --- | --- |
| 统一认证 | 使用 JWT Bearer Token。登录成功后签发短期 JWT，通过 HTTPS 请求头传递。API 校验签名、签发方、受众和有效期，令牌缺失或无效时返回 `401`。 |
| 接口授权 | 采用 RBAC（基于角色的访问控制）。用户在当前租户内的多个角色权限取并集。服务端按请求方法、路径和操作检查权限，默认拒绝，权限不足返回 `403`。可以使用JWT头或者数据库角色2种方式。 |
| 租户隔离 | 从已验证令牌取得当前租户，核对用户成员关系。按租户查询任务并校验原文属于该任务，跨租户统一返回 `404`。业务唯一键、外键、队列和缓存均包含租户 ID。数据库用 [PostgreSQL 行级安全策略](https://www.postgresql.org/docs/16/ddl-rowsecurity.html)限制读写，应用账号不得绕过策略。 |
| 版本兼容 | 当前WEB不需要版本兼容，如果需要对外提供数据接口或者做APP，按[向后兼容原则](https://google.aip.dev/180)，新增可选请求参数时保留原默认行为。当前客户端严格校验响应，新增响应字段也要验证旧客户端。破坏兼容的变更发布到 `/api/v2`，并行维护 v1，提前公告停用日期，确认调用方迁移后再下线。 |

**示例 · 重新解析一条回答**　用户在租户 `TEN-002` 兼任查看员和运营员，JWT 中的 `permissions` 为 `["task:read","analysis:parse"]`。服务端验证令牌和 `analysis:parse` 权限后，按 `tenant_id=TEN-002` 设置事务内的租户范围，确认任务属于该租户、原文属于该任务后入队。

```http
POST /api/v1/workbench/commands HTTP/1.1
Host: api.example.com
Authorization: Bearer <JWT>
Content-Type: application/json
X-Request-ID: demo-17

{"id":"7c662d8e-7dd9-4ea1-91c0-a0d8ff370c29","revision":1,
 "action":"parse","analysisMode":"mock","capture":"CAP-0017-01",
 "task":"B002|Gemini|2026-10-10","asset":"","platform":"","from":"","to":"","at":""}
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"requestId":"demo-17","data":{"success":true,"message":"任务已提交","scanId":""}}
```

`200 OK` 表示已受理，最终结果见任务详情。若该用户另发 Live 请求，因缺少 `analysis:live` 权限返回 `403`。若指定其他租户的原文，即使任务键相同也返回 `404`。两种情况均不入队。

## 3. 如何在 T+2 交付前查漏、纠错和幂等补偿？

**时点**　T 为采集业务日。向前推进模拟时钟时，T+1 04:00 按当时可见记录将符合条件的回答排入 Mock 队列，12:00 首次巡检。T+2 09:00 再巡，12:00 截止。巡检等待截至该时点的自动分析结束。以首次有效时间判断是否按时。

```text
K = (asset_id, platform, business_date)
计划 = 观察时点可见的 expected_task，按 K 去重
候选 = 可见且归属、结构、原文证据和引用校验通过，无需复核的结果
生效 = 候选按 K 分组，各取 (analyzed_at, result_version) 最大的一条
缺口 = 计划按 K 左连接生效，保留未匹配项，区分正常等待、恢复中和待恢复
```

- **任务补偿**　缺失或采集失败时补采，解析失败、证据或引用错误时复用原文重解析，超时或卡住时重试。追加尝试和版本，重复执行单独告警。初次导入后修复 B002、补采 P004，144 项中有效数从 100 增至 102，待恢复从 44 降至 42。
- **统计纠错**　按品牌、平台、业务日，使用快照生成时已导入的计划及每键最新有效预置结果重算。完成率为有效数除以应有数，提及率为提及数除以有效数。样本 36 组中有 5 组差异，如 10 月 10 日曜星影像在 Gemini 的完成数应由 3 改为 2，提及率由 75% 改为 50%。确认时复核预览指纹，按快照键和规则版本唯一追加修正，保留原报表。
- **幂等写入**　同一代次内，相同 UUID 和参数复用回执，参数冲突返回 409。新命令校验修订号，尝试、回执和入队同事务提交。每键只允许一个活动尝试，Worker 写回须匹配领取次数和有效租约。Live 结果未知时不自动重发。
