import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { answerGroups, answerMetrics, pct, type Row, tasks } from "@/features/workbench/model";
import { useWorkbench } from "@/features/workbench/WorkbenchProvider";
import { Button } from "@/shared/ui/Controls";
import { DataPlaceholder } from "@/shared/ui/Feedback";
import { ReadPlaceholder } from "@/shared/ui/skeleton";
import type { Drill } from "./MetricDrawer";

const series = [
  { name: answerMetrics.mentions.name, color: "var(--primary)" },
  { name: answerMetrics.recommendations.name, color: "var(--plot-secondary)" },
];
const height = 224;
const y = (rate: number) => 166 - rate * 1.44;

export function trendPoints(rows: Row[], width = 720, axisDays: string[] = []) {
  const dates = Map.groupBy(rows, (row) => row.day);
  for (const day of axisDays) if (!dates.has(day)) dates.set(day, []);
  const days = [...dates].sort(([a], [b]) => a.localeCompare(b));
  if (!days.length) return [];
  const start = Date.parse(days[0][0]);
  const span = Date.parse(days[days.length - 1][0]) - start;
  return days.map(([day, dayRows], i) => {
    const { valid, mentions, recommendations } = answerGroups(dayRows);
    const total = valid.length;
    const counts = [mentions.length, recommendations.length];
    const x = 68 + (width - 104) * (span ? (Date.parse(day) - start) / span : 0.5);
    return {
      day,
      total,
      counts,
      x,
      values: total ? counts.map((n) => y((100 * n) / total)) : [],
      adjacent: i > 0 && Date.parse(day) - Date.parse(days[i - 1][0]) === 86400000,
    };
  });
}

export function Trend({ rows, drill }: { rows: Row[]; drill: Drill }) {
  const { snapshot, scope, tasksHref, readState = "ready" } = useWorkbench();
  const gradient = useId();
  const canvas = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    if (!canvas.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(240, Math.floor(entry.contentRect.width)));
    });
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);
  const axisDays = (rows.length ? snapshot.dates : []).filter(
    (day) =>
      day <= snapshot.at.slice(0, 10) &&
      (!scope.from || day >= scope.from) &&
      (!scope.to || day <= scope.to),
  );
  const points = trendPoints(rows, width, axisDays);
  const dense = points.some((p, i) => i > 0 && p.x - points[i - 1].x < 60);
  return (
    <section className="homeTrend">
      <div className="panelHead">
        <h2>提及与推荐标记趋势</h2>
        <div className="plotKey">
          {series.map(({ name }) => (
            <span className="plotKeyItem" key={name}>
              {name}
            </span>
          ))}
        </div>
      </div>
      <div className="trendCanvas" ref={canvas}>
        <svg
          className="trend"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`业务日${series[0].name}和${series[1].name}`}
        >
          <defs>
            {series.map(({ name, color }, k) => (
              <linearGradient
                id={gradient + k}
                key={name}
                gradientUnits="userSpaceOnUse"
                x1="0"
                x2="0"
                y1={y(100)}
                y2={y(0)}
              >
                <stop stopColor={color} stopOpacity="0.16" />
                <stop offset="1" stopColor={color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line
                x1="44"
                y1={y(v)}
                x2={width - 6}
                y2={y(v)}
                stroke="var(--rule)"
                strokeDasharray={v ? "4 4" : "none"}
              />
              <text x="35" y={y(v) + 5} textAnchor="end">
                {v}%
              </text>
            </g>
          ))}
          {points.map(({ day, x, values, adjacent }, i) => {
            const prev = points[i - 1];
            if (!adjacent || !prev.total) return null;
            return values.map((py, k) => (
              <g key={day + series[k].name}>
                <path
                  d={`M${prev.x} ${prev.values[k]} L${x} ${py} V${y(0)} H${prev.x} Z`}
                  fill={`url(#${gradient}${k})`}
                />
                <line
                  x1={prev.x}
                  y1={prev.values[k]}
                  x2={x}
                  y2={py}
                  stroke={series[k].color}
                  strokeWidth="2.5"
                />
              </g>
            ));
          })}
          {points.map(({ day, x, total, counts, values }, i) => {
            const label = !dense || !i || i === points.length - 1;
            return (
              <g key={day}>
                {label && (
                  <>
                    <text x={x} y="197">
                      {day.slice(5)}
                    </text>
                    <text x={x} y="216">
                      有效 {snapshot.hasData ? total : "—"} 项
                    </text>
                  </>
                )}
                {values.map((py, k) => {
                  const { name, color } = series[k];
                  const upper = py < values[1 - k] || (values[0] === values[1] && k === 0);
                  return (
                    <g key={name}>
                      <circle
                        cx={x}
                        cy={py}
                        r="4"
                        fill="var(--surface)"
                        stroke={color}
                        strokeWidth="2.5"
                      />
                      {!dense && (
                        <text
                          className="directLabel"
                          x={x}
                          y={upper ? Math.max(14, py - 14) : Math.min(180, py + 20)}
                          fill={color}
                        >
                          {pct(counts[k], total)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
        {!points.some((point) => point.total) && (
          <div className="trendPlaceholder">
            {readState !== "ready" ? (
              <div className="trendRead">
                <ReadPlaceholder state={readState} />
              </div>
            ) : (
              <DataPlaceholder kind="trend">
                {!snapshot.hasData
                  ? "暂无趋势数据"
                  : !rows.length
                    ? "当前范围暂无任务。"
                    : "暂无有效回答，无法展示趋势"}
                {tasks(snapshot).length > 0 && (
                  <Link className="link" href={tasksHref("recovery")}>
                    查看待恢复任务
                  </Link>
                )}
              </DataPlaceholder>
            )}
          </div>
        )}
        {points.map(({ day, total, x, counts, values }) =>
          values.map((py, index) => {
            const upper = py < values[1 - index] || (values[0] === values[1] && index === 0);
            const label = `${day} ${series[index].name} ${pct(counts[index], total)}（${counts[index]} / ${total}）`;
            return (
              <Button
                className={upper ? "pointHit upper" : "pointHit"}
                key={day + series[index].name}
                aria-label={label}
                onClick={() => drill({ index, day })}
                style={{ left: `${(100 * x) / width}%`, top: `${(100 * py) / height}%` }}
              >
                <span
                  aria-hidden="true"
                  style={{ transform: `translateX(-${(100 * x) / width}%)` }}
                >
                  {label}
                </span>
              </Button>
            );
          }),
        )}
      </div>
      <div className="sr-only">
        <table>
          <caption>业务日表现明细</caption>
          <thead>
            <tr>
              <th>业务日</th>
              <th>有效回答</th>
              {series.map(({ name }) => (
                <th key={name}>{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {points.map(({ day, total, counts }) => (
              <tr key={day}>
                <td>{day}</td>
                <td>{snapshot.hasData ? total : "—"}</td>
                {counts.map((count, k) => (
                  <td key={series[k].name}>
                    {snapshot.hasData ? `${pct(count, total)}（${count} / ${total}）` : "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
