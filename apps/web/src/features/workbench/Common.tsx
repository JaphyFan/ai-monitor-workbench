import { IconLineChartStroked } from "@douyinfe/semi-icons";
import type { ReactNode } from "react";
import { Button } from "@/shared/ui/Controls";
import { Callout } from "@/shared/ui/Feedback";

export function MissingReceipt({ stopTracking }: { stopTracking: () => void }) {
  return (
    <Callout role="alert" tone="warning">
      未查到原操作回执。结束跟踪不会取消操作，请先核对处理结果，避免重复提交或计费。
      <Button variant="link" onClick={stopTracking}>
        结束跟踪并刷新
      </Button>
    </Callout>
  );
}

export function Platform({ name }: { name: string }) {
  return (
    <span className="platform">
      <span aria-hidden="true" className="platformLogo">
        {name === "ChatGPT" ? (
          <svg aria-hidden="true" viewBox="0 0 32 32">
            <g stroke="#12846f" strokeWidth="2.2" fill="none" strokeLinejoin="round">
              {[0, 60, 120, 180, 240, 300].map((angle) => (
                <path
                  key={angle}
                  transform={`rotate(${angle} 16 16)`}
                  d="M11.5 18.6V9.4L19 5.1a6.6 6.6 0 0 1 9.7 7.1"
                />
              ))}
            </g>
          </svg>
        ) : name === "Gemini" ? (
          <svg aria-hidden="true" viewBox="0 0 32 32">
            <path
              d="M16 0Q17.2 14.8 32 16Q17.2 17.2 16 32Q14.8 17.2 0 16Q14.8 14.8 16 0"
              fill="#5784f1"
            />
          </svg>
        ) : name === "Perplexity" ? (
          <svg
            aria-hidden="true"
            viewBox="0 0 32 32"
            stroke="#197f95"
            strokeLinejoin="round"
            strokeWidth="2.05"
            fill="none"
          >
            <path d="M16 1v30M8 12V2l16 14v14L8 16v14l16-14V2L8 16M8 24H3V11h26v13h-5" />
          </svg>
        ) : (
          <IconLineChartStroked aria-hidden />
        )}
      </span>
      {name}
    </span>
  );
}
export function Pairs({ items }: { items: Record<string, ReactNode> }) {
  return (
    <div className="pairs">
      {Object.entries(items).map(([k, v]) => (
        <div key={k}>
          <small>{k}</small>
          <span>{v}</span>
        </div>
      ))}
    </div>
  );
}
