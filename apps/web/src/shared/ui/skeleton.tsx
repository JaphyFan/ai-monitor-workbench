"use client";

import { IconInbox } from "@douyinfe/semi-icons";
import Skeleton from "@douyinfe/semi-ui/lib/es/skeleton";

export function ReadPlaceholder({ state }: { state: "loading" | "unavailable" }) {
  return state === "loading" ? (
    <div className="workspaceSkeleton" aria-hidden="true">
      <Skeleton loading placeholder={<Skeleton.Paragraph rows={2} />} />
    </div>
  ) : (
    <span className="readUnavailable" aria-label="数据不可用" role="img">
      <IconInbox aria-hidden size="large" />
    </span>
  );
}
