import { IconClose, IconInfoCircle, IconTickCircle } from "@douyinfe/semi-icons";
import Button from "@douyinfe/semi-ui/lib/es/button";
import Space from "@douyinfe/semi-ui/lib/es/space";
import Typography from "@douyinfe/semi-ui/lib/es/typography";
import type { ReactNode } from "react";

export function Toast({
  children,
  close,
  tone = "info",
}: {
  children: ReactNode;
  close: () => void;
  tone?: "info" | "success";
}) {
  // Semi Toast always uses role="alert". Routine receipts use polite announcements.
  return (
    <div className="notice" data-tone={tone} role="status">
      <Space>
        {tone === "success" ? <IconTickCircle aria-hidden /> : <IconInfoCircle aria-hidden />}
        <Typography.Text>{children}</Typography.Text>
        <Button
          theme="borderless"
          type="tertiary"
          aria-label="关闭提示"
          onClick={close}
          icon={<IconClose aria-hidden />}
        />
      </Space>
    </div>
  );
}
