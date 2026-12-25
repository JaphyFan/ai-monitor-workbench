import {
  IconAlertCircle,
  IconAlertTriangle,
  IconBarChartVStroked,
  IconCheckList,
  IconCommentStroked,
  IconInfoCircle,
  IconLineChartStroked,
  IconTickCircle,
} from "@douyinfe/semi-icons";
import Banner from "@douyinfe/semi-ui/lib/es/banner";
import Empty from "@douyinfe/semi-ui/lib/es/empty";
import Space from "@douyinfe/semi-ui/lib/es/space";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

const tones = {
  info: { icon: IconInfoCircle, color: "blue" },
  success: { icon: IconTickCircle, color: "green" },
  warning: { icon: IconAlertTriangle, color: "yellow" },
  error: { icon: IconAlertCircle, color: "red" },
};

export function Callout({
  tone,
  children,
  role,
}: {
  tone: keyof typeof tones;
  children: ReactNode;
  role?: "alert" | "status";
}) {
  // Banner always announces an alert. Routine progress must remain polite.
  if (role === "alert") {
    return (
      <Banner
        className="callout"
        type={tone === "error" ? "danger" : tone}
        fullMode={false}
        closeIcon={null}
        description={children}
      />
    );
  }
  const { icon: Icon, color } = tones[tone];
  return (
    <div role={role} className={cn("callout", color)}>
      <Space align="start" spacing={10}>
        <Icon aria-hidden />
        <div>{children}</div>
      </Space>
    </div>
  );
}

export function EmptyState({ className, children, ...props }: ComponentProps<"div">) {
  return (
    <div {...props} className={cn("empty", className)}>
      <Empty description={children} />
    </div>
  );
}

const placeholderIcons = {
  platform: IconBarChartVStroked,
  trend: IconLineChartStroked,
  questions: IconCommentStroked,
  tasks: IconCheckList,
};

export function DataPlaceholder({
  kind,
  children,
}: {
  kind: keyof typeof placeholderIcons;
  children: ReactNode;
}) {
  const Icon = placeholderIcons[kind];
  return (
    <Empty
      className="dataPlaceholder"
      image={<Icon aria-hidden="true" size="extra-large" />}
      description={children}
    />
  );
}
