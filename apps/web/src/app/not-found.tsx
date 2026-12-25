import { ActionLink } from "@/shared/ui/Controls";
import { SystemPage } from "@/shared/ui/SystemPage";
export default function NotFound() {
  return (
    <SystemPage showHome={false}>
      <h1>未找到页面</h1>
      <p>请检查访问地址，或返回工作台。</p>
      <div className="actions">
        <ActionLink variant="primary" href="/">
          前往监测总览
        </ActionLink>
      </div>
    </SystemPage>
  );
}
