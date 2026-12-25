import "server-only";
import type { components } from "./generated/schema";
import { localRequest, matches, validDetail, validReport } from "./validation";

const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const problem = (status: number) =>
  reply(
    { code: status === 409 ? "CONFLICT" : status === 400 ? "INVALID_INPUT" : "UNAVAILABLE" },
    status,
  );

async function boundedJson(request: Request, limit: number): Promise<unknown> {
  if (!request.body || Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function workbenchRequest(request: Request) {
  const write = request.method === "POST";
  if (!localRequest(request.headers, write)) return problem(403);
  const query = new URL(request.url).searchParams;
  const history = query.get("history");
  if (
    history !== null &&
    (write ||
      query.size !== 1 ||
      (history && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(history)))
  )
    return problem(400);
  const reports = query.has("reports");
  if (reports && (query.get("reports") !== "" || query.size !== 1)) return problem(400);
  const detail = query.has("task");
  const operation = query.has("id");
  const upload =
    write && (query.has("preview") ? "preview" : query.has("confirm") ? "confirm" : "");
  if (upload && query.get(upload) !== "") return problem(400);
  const allowed =
    history !== null
      ? ["history"]
      : reports
        ? ["reports"]
        : write
          ? upload
            ? [upload]
            : []
          : detail
            ? ["task"]
            : operation
              ? ["id"]
              : ["asset", "platform", "from", "to", "scanId"];
  if (
    [...query.keys()].some(
      (k) =>
        !allowed.includes(k) || query.getAll(k).length !== 1 || (query.get(k)?.length ?? 0) > 200,
    )
  )
    return problem(400);
  let body: string | undefined;
  let live = false;
  let report: components["schemas"]["ReportRequest"] | undefined;
  if (write) {
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
      return problem(415);
    const limit = upload ? 2 * 1024 * 1024 + 4096 : 4096;
    const input = await boundedJson(request, limit);
    if (
      !matches(
        reports
          ? "ReportRequest"
          : upload === "preview"
            ? "ImportFile"
            : upload
              ? "ImportConfirmation"
              : "Command",
        input,
      )
    )
      return problem(400);
    if (reports) {
      report = input as components["schemas"]["ReportRequest"];
      const { action, preview } = report;
      if (action === "confirm" ? !/^[a-f0-9]{64}$/.test(preview) : preview !== "")
        return problem(400);
    } else if (upload) {
      const { file, demo, command } = input as components["schemas"]["ImportConfirmation"];
      if (
        demo !== (file === "") ||
        new TextEncoder().encode(file).length > 1048576 ||
        (upload === "confirm" && command.action !== "import")
      )
        return problem(400);
    } else {
      const command = input as components["schemas"]["Command"];
      if (command.action === "import") return problem(400);
      live = command.analysisMode === "live";
    }
    body = JSON.stringify(input);
    if (new TextEncoder().encode(body).length > limit) return problem(400);
  }
  const base = process.env.BUSINESS_URL ?? "http://127.0.0.1:8080";
  if (!/^http:\/\/(127\.0\.0\.1|localhost|business):\d{1,5}$/.test(base)) return problem(503);
  const id = crypto.randomUUID();
  const path =
    history !== null
      ? "/inspections"
      : reports
        ? "/reports"
        : upload
          ? `/imports/${upload}`
          : write
            ? "/commands"
            : detail
              ? "/detail"
              : operation
                ? "/operations"
                : "";
  const url = new URL(`/api/v1/workbench${path}`, base);
  if (!reports && !upload && history !== "") url.search = query.toString();
  try {
    const result = await fetch(url, {
      method: write ? "POST" : "GET",
      body,
      headers: {
        "X-Local-Client": "workbench",
        "X-Request-ID": id,
        ...(write ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    const json = await result.json();
    if (result.headers.get("x-request-id") !== id || json?.requestId !== id) return problem(503);
    if (!result.ok) {
      if (!matches("WorkbenchError", json)) return problem(503);
      if (live && result.status === 403 && json.code === "LIVE_NOT_ALLOWED")
        return reply({ code: "LIVE_NOT_ALLOWED" }, 403);
      if ((operation || reports || history) && result.status === 404)
        return json.code === "NOT_FOUND" ? reply({ code: "NOT_FOUND" }, 404) : problem(503);
      return problem(result.status);
    }
    if (
      !matches(
        history !== null
          ? "InspectionsResponse"
          : reports
            ? write
              ? "ReportResponse"
              : "CorrectedResponse"
            : upload === "preview"
              ? "ImportPreviewResponse"
              : write || operation
                ? "ReceiptResponse"
                : detail
                  ? "DetailResponse"
                  : "SnapshotResponse",
        json,
      )
    )
      return problem(503);
    if (
      detail &&
      (!validDetail(json.data) ||
        (json.data as components["schemas"]["Detail"]).row.key !== query.get("task"))
    )
      return problem(503);
    if (history !== null) {
      const runs = json.data as components["schemas"]["InspectionRun"][];
      if (history && (runs.length !== 1 || runs[0].id !== history.toLowerCase()))
        return problem(503);
      if (
        new Set(runs.map((run) => run.id)).size !== runs.length ||
        runs.some(
          ({ scan, createdAt, time, total, missing, differenceCount }) =>
            !Number.isFinite(Date.parse(createdAt)) ||
            !Number.isFinite(Date.parse(time)) ||
            missing > total ||
            (history
              ? !scan ||
                scan.time !== time ||
                scan.total !== total ||
                scan.missing !== missing ||
                scan.differences.length !== differenceCount
              : scan !== null),
        )
      )
        return problem(503);
    }
    if (report && !validReport(report, json.data)) return problem(503);
    return reply(json.data);
  } catch {
    return problem(503);
  }
}
