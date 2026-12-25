# 简要架构回答

## 系统架构

**当前实现**　工作台从离线包导入计划、执行记录和回答。Next.js 转发同源请求，Spring Boot 处理命令和巡检。解析、补采和重试先入队，进程内的 Worker 异步执行。PostgreSQL 同时保存队列和业务数据。

```mermaid
flowchart TB
    UI["浏览器 · 总览与任务详情"] <--> Web["Next.js · 请求校验与转发"]
    Web <-->|HTTP /api/v1| API
    subgraph S["Spring Boot"]
        API["工作台 · 查询、幂等与时点调度"]
        API --> M["导入 · 校验业务键与归属"]
        API -->|解析、补采、重试| Q["登记尝试与入队"]
        API --> A["巡检 · 查缺口与重算报表"]
        W["ReplayWorker · 领取与执行"] --> V["校验结构、证据与引用"]
        W <--> Mock["默认 Mock"]
    end
    subgraph DB["PostgreSQL"]
        T[("计划、尝试与原文")]
        J[("analysis_job")]
        R[("调用记录与分析版本")]
        H[("巡检快照与报表修正")]
    end
    M --> T
    Q --> J
    J -->|租约| W
    T -->|原文| W
    W <-.->|手动 Live| L["Spring AI · 兼容模型服务"]
    V --> R
    T --> A
    R --> A
    A --> H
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

<div style="break-before: page; page-break-before: always"></div>

## 2. API 如何认证、授权、隔离租户和兼容版本？

**共享部署设计，尚未实施。** 当前[本机接口](../../contracts/openapi/web-business/api.json)未启用鉴权，`X-Local-Client` 仅标识客户端。

| 设计项 | 处理方式 |
| --- | --- |
| 统一认证 | 使用 JWT Bearer Token。登录成功后签发短期 JWT，通过 HTTPS 请求头传递。API 校验签名、签发方、受众和有效期，令牌缺失或无效时返回 `401`。 |
| 接口授权 | 采用 RBAC（基于角色的访问控制）。用户在当前租户内的多个角色权限取并集。服务端按请求方法、路径和操作检查权限，默认拒绝，权限不足返回 `403`。 |
| 租户隔离 | 从已验证令牌取得当前租户，核对用户成员关系。按租户查询任务并校验原文属于该任务，跨租户统一返回 `404`。业务唯一键、外键、队列和缓存均包含租户 ID。数据库用 [PostgreSQL 行级安全策略](https://www.postgresql.org/docs/16/ddl-rowsecurity.html)限制读写，应用账号不得绕过策略。 |
| 版本兼容 | 当前WEB不需要版本兼容，如果需要对外提供数据接口或者做APP，按[向后兼容原则](https://google.aip.dev/180)，新增可选请求参数时保留原默认行为。当前客户端严格校验响应，新增响应字段也要验证旧客户端。破坏兼容的变更发布到 `/api/v2`，并行维护 v1，提前公告停用日期，确认调用方迁移后再下线。 |

**角色与权限组合**　同一用户在租户 A 兼任查看员和运营员，分别获得 `task:read` 和 `analysis:parse`。Mock 解析只需 `analysis:parse`。Live 解析必须同时具备 `analysis:parse` 和 `analysis:live`，后者由外发授权角色授予。

**JWT 载荷示例**　服务端根据当前租户的角色计算权限后签发令牌。

```json
{
  "iss": "https://auth.example.com", "aud": "workbench-api",
  "sub": "user-001", "tenant_id": "A",
  "roles": ["viewer", "operator"],
  "permissions": ["task:read", "analysis:parse"],
  "iat": 1792036800, "exp": 1792037700
}
```

**Mock 解析获准**　假设令牌有效，任务和原文归属租户 A，工作台当前的 `revision` 为 1。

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

此回执表示命令已受理，最终结果见任务详情。

**Live 解析被拒绝**　从相同初始状态发起另一条请求。该用户缺少 `analysis:live`，服务端在入队前拒绝请求，原文不会外发。以下 `FORBIDDEN` 为共享部署拟新增的错误码。

```http
POST /api/v1/workbench/commands HTTP/1.1
Host: api.example.com
Authorization: Bearer <JWT>
Content-Type: application/json
X-Request-ID: demo-18

{"id":"9ac619e6-0e40-42ae-9e39-7695ae36e32c","revision":1,
 "action":"parse","analysisMode":"live","capture":"CAP-0017-01",
 "task":"B002|Gemini|2026-10-10","asset":"","platform":"","from":"","to":"","at":""}
```

```http
HTTP/1.1 403 Forbidden
Content-Type: application/json

{"requestId":"demo-18","code":"FORBIDDEN"}
```

**跨租户解析被拒绝**　假设 A、B 两个租户都有任务 `B002|Gemini|2026-10-10`。共享部署将业务唯一键设为 `(tenant_id, asset_id, platform, business_date)`。原文 `CAP-0017-01` 属于 A，`CAP-B-0017` 仅属于 B。

服务端从已验证的 JWT 取得租户 A，核对成员关系后，在[当前事务](https://www.postgresql.org/docs/16/functions-admin.html)内设置租户。下面用任务表演示行级安全策略，原文表也应用同样的策略。

```sql
-- 部署时配置。应用账号非表所有者、非超级用户，且无 BYPASSRLS 权限。
ALTER TABLE expected_task ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON expected_task
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

-- 每次请求由服务端绑定租户参数，示例值为 A。
BEGIN;
SELECT set_config('app.tenant_id', 'A', true);
SELECT tenant_id, task_key FROM expected_task
WHERE task_key = 'B002|Gemini|2026-10-10';  -- 只返回 A 的任务
COMMIT;
```

沿用上面的 Mock 请求和初始状态，使用新的命令 ID 和 `X-Request-ID: demo-19`，将 `capture` 改为 `CAP-B-0017`。用户有解析权限，但服务端在 A 的任务下找不到该原文。请求不会入队，响应与原文不存在时相同。

```http
HTTP/1.1 404 Not Found
Content-Type: application/json

{"requestId":"demo-19","code":"NOT_FOUND"}
```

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

**AI 与人工检查**　Codex 辅助需求分析、编码、测试和文档整理。人工复核与 V5 Live 演示待确认。[复核清单](../../README.md#ai-工具与人工检查)
