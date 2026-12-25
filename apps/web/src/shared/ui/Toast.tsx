import { IconClose, IconInfoCircle } from "@douyinfe/semi-icons";
import Button from "@douyinfe/semi-ui/lib/es/button";
import Space from "@douyinfe/semi-ui/lib/es/space";
import Typography from "@douyinfe/semi-ui/lib/es/typography";
import type { ReactNode } from "react";

export function Toast({ children, close }: { children: ReactNode; close: () => void }) {
  // Semi Toast always uses role="alert". Routine receipts use polite announcements.
  return (
    <div className="notice" role="status">
      <Space>
        <IconInfoCircle aria-hidden />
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
