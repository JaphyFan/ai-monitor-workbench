"use client";

import { IconRefresh } from "@douyinfe/semi-icons";
import Badge from "@douyinfe/semi-ui/lib/es/badge";
import Spin from "@douyinfe/semi-ui/lib/es/spin";
import Tag from "@douyinfe/semi-ui/lib/es/tag";
import { useEffect, useState } from "react";
import { Button } from "@/shared/ui/Controls";
import { queryStatus } from "./queryStatus";

const liveLabels = {
  disabled: "已关闭",
  unconfigured: "配置不可用",
  configured: "已配置",
  exhausted: "额度已用尽",
};

export function StatusPanel({ offline }: { offline: boolean }) {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof queryStatus>>>();

  useEffect(() => {
    if (offline || status !== undefined) return;
    let active = true;

    queryStatus()
      .catch(() => null)
      .then((result) => {
        if (active) setStatus(result);
      });
    return () => {
      active = false;
    };
  }, [offline, status]);
  return (
    <section className="switchLine" aria-label="服务状态">
      <div className="serviceHeader">
        <strong>服务状态</strong>
        <Button
          variant="link"
          disabled={offline || status === undefined}
          onClick={() => setStatus(undefined)}
        >
          <IconRefresh aria-hidden />
          刷新状态
        </Button>
      </div>
      {offline ? (
        <small role="status">已模拟断开连接，关闭模拟后重新查询。</small>
      ) : status === undefined ? (
        <small role="status">
          <Spin size="small" /> 正在读取服务状态…
        </small>
      ) : status === null ? (
        <small role="alert">
          服务暂不可用，请检查本地业务服务和数据库是否已启动，然后刷新状态。
        </small>
      ) : (
        <div role="status">
          <div className="serviceQueue">
            <span>
              <Badge dot type="success" /> 业务服务已连接
            </span>
            <Tag color="blue">Mock · 本地模拟</Tag>
          </div>
          <small className="liveStatus">
            Live · {liveLabels[status.liveState]}
            {status.liveModel && ` · ${status.liveModel}`}
          </small>
          <small>
            解析队列（排队及执行中） <strong>{status.pending} 项</strong>
          </small>
        </div>
      )}
    </section>
  );
}
