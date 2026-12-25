import type { Detail } from "./model";

export const modeName = { seed_mock: "预置", mock: "Mock", live: "Live" };

type Props = {
  result: Detail["versions"][number]["value"];
  capture: Detail["captures"][number];
  invalid?: boolean;
};

export function AnalysisEvidence({ result, capture, invalid }: Props) {
  return (
    <>
      <small>分析引用</small>
      <p className={invalid ? "url invalidText" : "url"}>
        {result.citation_urls.length
          ? result.citation_urls
              .map((url) => (url === capture.source_url ? `${url}（采集来源）` : url))
              .join("、")
          : "无引用"}
      </p>
      {result.model_mode === "seed_mock" && result.recommended && (
        <small>推荐标记来自预置结果，请核对原文是否明确推荐。</small>
      )}
    </>
  );
}
