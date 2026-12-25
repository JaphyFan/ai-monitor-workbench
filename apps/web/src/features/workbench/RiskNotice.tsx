import type { Ref } from "react";
import { Button } from "@/shared/ui/Controls";
import type { Detail } from "./model";

type Result = Detail["versions"][number]["value"];

// Imported and older Mock analyses can cite only a name as evidence. Locate the separate, explicit
// general notice verbatim without inventing an attribution or changing the saved flags.
export function generalNotice(result: Result, raw: string) {
  if (!result.risk_flags.includes("needs_verification") || result.model_mode === "live") return "";
  const notice = raw.match(
    /(?:^|[。！？\n])\s*(注意[：:](?:该类型|此类|这类)[^。！？\n]{1,100}[，,]需人工核验。)/u,
  );
  const quote = notice?.[1] ?? "";
  return result.model_mode === "mock" && result.evidence_text.includes(quote) ? "" : quote;
}

export function RiskNotice({
  result,
  notice,
  locate,
}: {
  result: Result;
  notice: string;
  locate?: () => void;
}) {
  if (!result.risk_flags.includes("needs_verification")) return null;
  if (!notice && result.model_mode !== "seed_mock") {
    return (
      <>
        <small>分析摘要与风险提示</small>
        <p>{result.summary}</p>
        <small>若摘要未说明风险归属，请对照原文核实涉及对象。</small>
      </>
    );
  }
  return (
    <>
      <small>风险提示与涉及对象</small>
      <p>
        {notice ? (
          <>
            通用场景 · {notice}
            {locate && (
              <Button variant="link" onClick={locate}>
                定位风险原句
              </Button>
            )}
          </>
        ) : (
          "预置结果未单列风险依据，请对照原文核实涉及对象。"
        )}
      </p>
    </>
  );
}

export function MarkedAnswer({
  raw,
  evidence,
  notice,
  evidenceRef,
  noticeRef,
}: {
  raw: string;
  evidence: string;
  notice: string;
  evidenceRef?: Ref<HTMLElement>;
  noticeRef?: Ref<HTMLElement>;
}) {
  const at = evidence.trim() ? raw.indexOf(evidence) : -1;
  const markNotice = (text: string) => {
    const start = notice ? text.indexOf(notice) : -1;
    if (start < 0) return text;
    return (
      <>
        {text.slice(0, start)}
        <mark ref={noticeRef}>{notice}</mark>
        {text.slice(start + notice.length)}
      </>
    );
  };
  if (at < 0) return markNotice(raw);
  return (
    <>
      {markNotice(raw.slice(0, at))}
      <mark ref={evidenceRef}>{evidence}</mark>
      {markNotice(raw.slice(at + evidence.length))}
    </>
  );
}
