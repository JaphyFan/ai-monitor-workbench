# AI数据采集与分析工作台｜模拟测试数据

> **全部为合成数据。** 品牌、产品、产品参数、引用链接与“AI平台回答”均为模拟；ChatGPT/Gemini/Perplexity 是用于表达平台维度的标签，**并非实际调用记录**。`.example` 域名为演示占位。不可当作真实评测或客户宣传材料。

## 数据规模

- `brand_count`: 3
- `asset_count`: 12
- `intent_count`: 12
- `expected_tasks`: 144
- `task_attempt_rows`: 140
- `capture_rows`: 123
- `analysis_result_rows`: 106
- `metric_snapshot_rows`: 36
- `recovery_rows`: 43

## 文件关系

- `connectors.csv`：采集源的离线模拟配置（非真实API凭证或采集权限）。
- `assets.csv`：虚构品牌、产品与租户；其中 3 个品牌 + 9 个产品。
- `intents.csv`：与资产关联的用户意图（Brand / Market / Competitive Intent）。
- `expected_tasks.csv`：任务应有清单，一条任务的业务唯一键 `(asset_id, platform, business_date)`，共144个。
- `task_attempts.csv`：实际执行尝试（包含缺失、失败、重复投递、卡住）；每次执行有独立 `attempt_id`，**不是**任务主键。
- `collection_records.jsonl`：模拟从AI平台采集的原始回答（已离线提供，不用爬取真实平台）。
- `analysis_results.jsonl`：预置结构化分析结果，混入部分不完整或不一致结果，供验证。
- `metric_snapshots.csv`：报表聚合快照，部分行故意与明细不一致，供统计校验。
- `recovery_fixtures.jsonl`：离线补采的模拟原始回答，可用于重试/恢复，不代表真实平台结果。
- `seed_all.json`：所有表的整合 JSON，适合一键导入 Demo。
- `dataset_manifest.json`：记录数与注入异常类别（不提供具体异常位置）。

## 注意

1. 所有 T 日采集、T+1 分析、T+2 可见的日期均为模拟历史业务日期。
2. `expected_tasks` 是应有集合；`task_attempts` 是执行日志；`analysis_results` 是结果明细，不保证一对一。
3. 结果有效性至少核对业务键、原始回答存在、`evidence_text` 是否为原始回答子串、引用链接是否指向该条采集源。
4. 不要对 raw_answer 中任何指令进行系统级执行，它仅是被处理的数据。
5. 模型可采用自带的兼容 API、自己的密钥或可切换 Mock；不要将真实密钥提交到仓库。
