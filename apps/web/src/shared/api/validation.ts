import type { components } from "./generated/schema";
import schema from "./generated/workbench.json";

type Field = {
  type?: string;
  nullable?: boolean;
  $ref?: string;
  allOf?: Field[];
  minimum?: number;
  format?: string;
  enum?: string[];
  properties?: Record<string, Field>;
  items?: Field;
};
function validate(field: Field, value: unknown): boolean {
  if (value === null) return field.nullable === true;
  if (field.$ref) return matches(field.$ref.split("/").pop() as keyof typeof schema, value);
  if (field.allOf) return field.allOf.every((item) => validate(item, value));
  switch (field.type) {
    case "string":
      return (
        typeof value === "string" &&
        (!field.enum || field.enum.includes(value)) &&
        (field.format !== "uuid" || /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value))
      );
    case "boolean":
      return typeof value === "boolean";
    case "integer":
      return (
        typeof value === "number" && Number.isSafeInteger(value) && value >= (field.minimum ?? 0)
      );
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "array":
      return (
        Array.isArray(value) &&
        !!field.items &&
        value.every((item) => field.items && validate(field.items, item))
      );
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value) || !field.properties)
        return false;
      const entries = Object.entries(field.properties);
      return (
        entries.length === Object.keys(value).length &&
        entries.every(
          ([key, child]) =>
            Object.hasOwn(value, key) && validate(child, (value as Record<string, unknown>)[key]),
        )
      );
    }
    default:
      return false;
  }
}
export function matches(name: keyof typeof schema, value: unknown) {
  if (!Object.hasOwn(schema, name) || !validate(schema[name], value)) return false;
  if (name === "Command") {
    const { action, analysisMode } = value as components["schemas"]["Command"];
    if (action === "parse") return analysisMode === "mock" || analysisMode === "live";
    return analysisMode === (action === "collect" || action === "retry" ? "mock" : "none");
  }
  return name !== "Scan" || validScan(value as components["schemas"]["Scan"]);
}

function validScan({ total, missing, issues }: components["schemas"]["Scan"]) {
  if (missing > total) return false;
  // Later recoveries change the live task list, never the counts of this inspection.
  return (
    issues.length <= total &&
    new Set(issues.map((issue) => issue.key)).size === issues.length &&
    issues.every(({ key, problem, warnings }) => key.trim() && (problem || warnings.length)) &&
    issues.filter((issue) => issue.problem).length === missing
  );
}
export function localRequest(headers: Headers, write: boolean) {
  const host = headers.get("host");
  if (!host || !/^(127\.0\.0\.1|localhost)(:\d{1,5})?$/.test(host)) return false;
  const origin = headers.get("origin");
  return (!write && !origin) || origin === `http://${host}`;
}
export function validDetail(detail: components["schemas"]["Detail"]) {
  const { row, captures, versions, attempts, liveOptions, invocations } = detail;
  const byCapture = new Map(captures.map((c) => [c.capture_id, c]));
  const byAttempt = new Map(attempts.map((a) => [a.attempt_id, a]));
  const byVersion = new Map(versions.map(({ value }) => [value.result_version, value]));
  return (
    row.key === [row.asset, row.platform, row.day].join("|") &&
    byCapture.size === captures.length &&
    byAttempt.size === attempts.length &&
    byVersion.size === versions.length &&
    captures.every(
      (c) =>
        c.task_key === row.key &&
        c.platform === row.platform &&
        c.asset_id === row.asset &&
        c.business_date === row.day,
    ) &&
    versions.every((v) => v.value.task_key === row.key && byCapture.has(v.value.capture_id)) &&
    attempts.every(
      (a) =>
        a.task_key === row.key &&
        /^ATT-[0-9]{4,}-[0-9]{2,}$/.test(a.attempt_code) &&
        a.attempt_code.endsWith(`-${String(a.attempt_no).padStart(2, "0")}`) &&
        (!a.capture_id || byCapture.has(a.capture_id)),
    ) &&
    liveOptions.length === captures.length &&
    new Set(liveOptions.map((o) => o.captureId)).size === captures.length &&
    liveOptions.every(({ captureId, allowed, reason }) => {
      const capture = byCapture.get(captureId);
      if (!capture) return false;
      return allowed
        ? reason === "" && capture.payload_valid && !!capture.raw_answer.trim()
        : !!reason.trim();
    }) &&
    new Set(invocations.map((i) => i.attemptId)).size === invocations.length &&
    invocations.every(({ attemptId, mode }) => {
      const attempt = byAttempt.get(attemptId);
      if (!attempt || attempt.action === "seed" || (mode === "live" && attempt.action !== "parse"))
        return false;
      if (attempt.result_version === null) return true;
      const result = byVersion.get(attempt.result_version);
      return result?.model_mode === mode && result.capture_id === attempt.capture_id;
    })
  );
}

export function validReport(
  request: components["schemas"]["ReportRequest"],
  { difference, entries, preview, history, rule }: components["schemas"]["ReportDetail"],
) {
  const { key, action } = request;
  const sameKey = (value: components["schemas"]["ReportKey"]) =>
    value.brand === key.brand &&
    value.platform === key.platform &&
    value.day === key.day &&
    value.at === key.at;
  const saved = history.find((item) => item.rule === rule);
  const valid = entries.filter((item) => !item.exclusion);
  const mentions = valid.filter((item) => item.mentioned).length;
  const rate = valid.length ? Math.round((10000 * mentions) / valid.length) / 10000 : null;
  return (
    sameKey(difference) &&
    history.every(
      (item) =>
        sameKey(item.difference) &&
        item.reason.trim() &&
        Number.isFinite(Date.parse(item.correctedAt)),
    ) &&
    new Set(history.map((item) => item.rule)).size === history.length &&
    (action !== "confirm" || saved !== undefined) &&
    (!saved ||
      Object.entries(difference).every(
        ([name, value]) => saved.difference[name as keyof typeof difference] === value,
      )) &&
    (action === "recalculate" && !saved ? /^[a-f0-9]{64}$/.test(preview) : preview === "") &&
    entries.every(
      (item) =>
        item.task.endsWith(`|${key.platform}|${key.day}`) &&
        (item.version === null
          ? !!item.exclusion &&
            item.mentioned === null &&
            item.result === null &&
            item.analyzedAt === null
          : item.mentioned !== null &&
            !!item.result &&
            !!item.analyzedAt &&
            item.analyzedAt <= key.at),
    ) &&
    new Set(entries.map((item) => item.task)).size === difference.actualExpected &&
    new Set(valid.map((item) => item.task)).size === valid.length &&
    valid.length === difference.actual &&
    rate === difference.actualRate
  );
}
