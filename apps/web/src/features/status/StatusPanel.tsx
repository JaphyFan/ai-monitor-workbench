"use client";

import { IconRefresh } from "@douyinfe/semi-icons";
import Badge from "@douyinfe/semi-ui/lib/es/badge";
import Descriptions from "@douyinfe/semi-ui/lib/es/descriptions";
import Spin from "@douyinfe/semi-ui/lib/es/spin";
import { useEffect, useState } from "react";
import { Button } from "@/shared/ui/Controls";
import { queryStatus } from "./queryStatus";

const modeLabels = { mock: "Mock" };
const liveLabels = {
  disabled: "已关闭",
  unconfigured: "配置不可用",
  configured: "已配置",
};

export function StatusPanel() {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof queryStatus>>>();

  useEffect(() => {
    if (status !== undefined) return;
    let active = true;

    queryStatus()
      .catch(() => null)
      .then((result) => {
        if (active) setStatus(result);
      });
    return () => {
      active = false;
    };
  }, [status]);
  return (
    <section className="switchLine" aria-label="服务状态">
      <div className="serviceHeader">
        <strong>服务状态</strong>
        <Button variant="link" disabled={status === undefined} onClick={() => setStatus(undefined)}>
          <IconRefresh aria-hidden />
          刷新状态
        </Button>
      </div>
      {status === undefined ? (
        <small role="status">
          <Spin size="small" /> 正在读取服务状态…
        </small>
      ) : status === null ? (
        <small role="alert">
          服务暂不可用，请检查本地业务服务和数据库是否已启动，然后刷新状态。
        </small>
      ) : (
        <div role="status">
          <Descriptions className="serviceDetails" align="justify">
            <Descriptions.Item itemKey="业务服务">
              <Badge dot type="success" /> 已连接
            </Descriptions.Item>
            <Descriptions.Item itemKey="默认解析模式">{modeLabels[status.mode]}</Descriptions.Item>
            <Descriptions.Item itemKey="Live 模型">{status.liveModel ?? "—"}</Descriptions.Item>
            <Descriptions.Item itemKey="模型配置">
              {liveLabels[status.liveState]}
              {status.liveIssue && <small>{status.liveIssue}</small>}
            </Descriptions.Item>
            <Descriptions.Item itemKey="解析队列（排队及执行中）">
              {status.pending} 项
            </Descriptions.Item>
          </Descriptions>
        </div>
      )}
    </section>
  );
}
