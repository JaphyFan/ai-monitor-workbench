"use client";
import { Button } from "@/shared/ui/Controls";
import { SystemPage } from "@/shared/ui/SystemPage";
export default function ErrorBoundary({ reset }: { reset: () => void }) {
  return (
    <SystemPage>
      <h1>工作台加载失败</h1>
      <p role="alert">暂时无法显示此页面，请重新加载。</p>
      <div className="actions">
        <Button variant="primary" onClick={reset}>
          重新加载
        </Button>
      </div>
    </SystemPage>
  );
}
