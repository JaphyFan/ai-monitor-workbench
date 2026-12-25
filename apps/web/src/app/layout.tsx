import "@douyinfe/semi-ui/lib/es/_base/base.css";
import "./globals.css";
import type { ReactNode } from "react";
export const metadata = { title: "AI 数据采集与分析工作台" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
