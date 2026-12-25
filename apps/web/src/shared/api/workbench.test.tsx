// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { components } from "./generated/schema";
import { readStatus } from "./status";
import { matches } from "./validation";
import { workbenchRequest } from "./workbench";

vi.mock("server-only", () => ({}));
const host = "127.0.0.1:3000";
const origin = `http://${host}`;
const base = `${origin}/api/workbench`;
const cmd: components["schemas"]["Command"] = {
  id: "57158409-10c7-4f50-a6f2-5dc43b535ffa",
  action: "inspect",
  analysisMode: "none",
  asset: "",
  platform: "",
  from: "2026-10-11",
  to: "2026-10-12",
  at: "",
  capture: "",
  task: "",
  revision: 5,
};
const fetcher = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("BUSINESS_URL", "http://business:8080");
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetcher.mockReset();
});

test("requires the complete local status, including Live configuration, without extra fields", async () => {
  const status = {
    pending: 0,
    mode: "mock",
    liveState: "configured",
    liveModel: "model-x",
    liveIssue: null,
  };
  function response(patch: Record<string, unknown>) {
    fetcher.mockImplementationOnce(async (url, init) => {
      expect(String(url)).toBe("http://business:8080/api/v1/status");
      expect(init).toMatchObject({ redirect: "error", cache: "no-store" });
      const id = new Headers(init?.headers).get("X-Request-ID") ?? "";
      return Response.json(
        { ...status, requestId: id, ...patch },
        { headers: { "X-Request-ID": id } },
      );
    });
  }
  response({});
  await expect(readStatus()).resolves.toMatchObject(status);
  for (const bad of [
    { liveModel: undefined },
    { liveModel: false },
    { liveIssue: undefined },
    { liveIssue: { error: "private" } },
    { liveState: "unknown" },
    { liveState: undefined },
    { mode: "live" },
    { requestId: "wrong" },
    { pending: -1 },
    { apiKey: "do not expose" },
  ]) {
    response(bad);
    await expect(readStatus()).rejects.toThrow("Unexpected service response");
  }
});

function post(
  data: unknown = cmd,
  headers: Record<string, string> = { host, origin },
  type = "application/json",
) {
  return workbenchRequest(
    new Request(base, {
      method: "POST",
      body: JSON.stringify(data),
      headers: { ...headers, "Content-Type": type },
    }),
  );
}

test("requires an exact local Host and matching Origin for writes, ignoring forwarding headers", async () => {
  const cases: Record<string, string>[] = [
    { host },
    { host, origin: "null" },
    { host, origin: "http://localhost:3000" },
    { host, origin: "http://127.0.0.1:8000" },
    { host: "invalid.example", origin: "http://invalid.example", "X-Forwarded-Host": host },
  ];
  for (const badHeaders of cases) {
    expect((await post(cmd, badHeaders)).status).toBe(403);
  }
  expect((await post(cmd, { host, origin }, "text/plain")).status).toBe(415);
  expect(fetcher).not.toHaveBeenCalled();
});

test("rejects unexpected actions, untrusted properties and invalid envelope fields", async () => {
  for (const patch of [
    { action: "other" },
    { action: "reset" },
    { path: "/tmp" },
    { id: "bad" },
    { revision: -1 },
    { revision: 0.1 },
    { fail: false },
    { analysisMode: undefined },
    { analysisMode: "mock" },
    { action: "parse", analysisMode: "none" },
    { action: "parse", analysisMode: "live", fail: true },
    { action: "collect", analysisMode: "live" },
    { action: "retry", analysisMode: "none" },
    { from: null },
    { at: undefined },
  ]) {
    expect((await post({ ...cmd, ...patch })).status).toBe(400);
  }
  for (const q of [
    "?from=1&from=2",
    "?task=key&asset=other",
    "?path=/api/v1/status",
    "?history=bad",
    "?history&asset=other",
  ]) {
    expect((await workbenchRequest(new Request(base + q, { headers: { host } }))).status).toBe(400);
  }
  expect(fetcher).not.toHaveBeenCalled();
});

test("only projects the defined error code when Live is unavailable", async () => {
  const command = {
    ...cmd,
    action: "parse",
    task: "task-1",
    capture: "cap-1",
    analysisMode: "live",
  };
  for (const extra of [false, true]) {
    fetcher.mockImplementationOnce(async (_, init) => {
      expect(JSON.parse(String(init?.body))).toEqual(command);
      const id = new Headers(init?.headers).get("X-Request-ID") ?? "";
      return Response.json(
        { requestId: id, code: "LIVE_NOT_ALLOWED", ...(extra ? { prompt: "private" } : {}) },
        { status: 403, headers: { "X-Request-ID": id } },
      );
    });
    const response = await post(command);
    expect(response.status).toBe(extra ? 503 : 403);
    expect(await response.json()).toEqual({ code: extra ? "UNAVAILABLE" : "LIVE_NOT_ALLOWED" });
  }
});

test("only an identified NOT_FOUND response can report a missing operation", async () => {
  for (const [status, code, wrongId, expected] of [
    [404, "NOT_FOUND", false, 404],
    [404, "UNAVAILABLE", false, 503],
    [404, "NOT_FOUND", true, 503],
    [503, "NOT_FOUND", false, 503],
  ] as const) {
    fetcher.mockImplementationOnce(async (url, init) => {
      expect(String(url)).toBe(`http://business:8080/api/v1/workbench/operations?id=${cmd.id}`);
      const id = new Headers(init?.headers).get("X-Request-ID") ?? "";
      return Response.json(
        { code, requestId: wrongId ? "other" : id },
        { status, headers: { "X-Request-ID": id } },
      );
    });
    const result = await workbenchRequest(
      new Request(`${base}?id=${cmd.id}`, { headers: { host } }),
    );
    expect(result.status).toBe(expected);
    expect(await result.json()).toEqual({ code: expected === 404 ? "NOT_FOUND" : "UNAVAILABLE" });
  }
});

test("forwards only the checked command, strips private headers and returns only the typed receipt", async () => {
  const data = { success: true, message: "巡检完成", scanId: cmd.id };
  fetcher.mockImplementationOnce(async (url, options) => {
    expect(String(url)).toBe("http://business:8080/api/v1/workbench/commands");
    expect(options).toMatchObject({ method: "POST", redirect: "error", cache: "no-store" });
    expect(JSON.parse(String(options?.body))).toEqual(cmd);
    const headers = new Headers(options?.headers);
    expect(headers.get("cookie")).toBeNull();
    expect(headers.get("origin")).toBeNull();
    const id = headers.get("X-Request-ID") ?? "";
    expect(id).not.toBe("");
    return Response.json({ requestId: id, data }, { headers: { "X-Request-ID": id } });
  });
  const response = await post(cmd, { host, origin, cookie: "private=1" });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual(data);
});
test("rejects a mismatched request ID or undeclared nested response fields without projecting them", async () => {
  for (const variant of ["header", "body", "extra"]) {
    fetcher.mockImplementationOnce(async (_, options) => {
      const id = new Headers(options?.headers).get("X-Request-ID") ?? "";
      return Response.json(
        {
          requestId: variant === "body" ? "bad" : id,
          data: {
            success: true,
            message: "ok",
            scanId: "",
            ...(variant === "extra" ? { raw_answer: "unexpected" } : {}),
          },
        },
        { headers: { "X-Request-ID": variant === "header" ? "bad" : id } },
      );
    });
    const response = await post();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("unexpected");
  }
  expect(matches("Receipt", { success: 1, message: "ok", scanId: "" })).toBe(false);
});

test("bounds file imports and rejects bypassing the confirmation endpoint", async () => {
  const preview = (file: string, demo: boolean, query = "?preview") =>
    workbenchRequest(
      new Request(base + query, {
        method: "POST",
        headers: { host, origin, "Content-Type": "application/json" },
        body: JSON.stringify({ file, demo }),
      }),
    );
  expect((await preview("{}", true)).status).toBe(400);
  expect((await preview("", false)).status).toBe(400);
  expect((await preview("{}", false, "?preview&confirm")).status).toBe(400);
  expect((await preview("汉".repeat(350000), false)).status).toBe(400);
  expect((await post({ ...cmd, action: "import" })).status).toBe(400);
  const confirmation = { file: "", demo: true, digest: "preview" };
  expect(matches("Command", { ...cmd, action: "check", analysisMode: "none" })).toBe(false);
  const command = { ...cmd, action: "import" };
  expect(matches("ImportConfirmation", { ...confirmation, command })).toBe(true);
  expect(
    matches("ImportConfirmation", {
      ...confirmation,
      command: { ...command, analysisMode: "live" },
    }),
  ).toBe(false);
  expect(fetcher).not.toHaveBeenCalled();
});

test("checks the archived inspection independently of the live task list", () => {
  const scan = {
    scope: "all",
    time: "2026-10-15T09:00",
    total: 2,
    missing: 1,
    duplicates: 0,
    evidence: 0,
    citations: 0,
    checked: 0,
    differences: [],
  };
  const issue = {
    key: "B001|ChatGPT|2026-10-10",
    problem: "缺少结果",
    warnings: [],
    attemptIds: ["ATT-0001-01"],
    resultIds: [],
  };
  expect(matches("Scan", { ...scan, issues: [issue] })).toBe(true);
  expect(matches("Scan", { ...scan, issues: null })).toBe(false);
  expect(matches("Scan", { ...scan, missing: 0, issues: [] })).toBe(true);
  const warningOnly = { ...issue, problem: "", warnings: ["曾恢复"] };
  expect(matches("Scan", { ...scan, missing: 0, issues: [warningOnly] })).toBe(true);
  expect(matches("Scan", scan)).toBe(false);
  expect(matches("Scan", { ...scan, issues: [] })).toBe(false);
  expect(matches("Scan", { ...scan, issues: [{ ...issue, key: "" }] })).toBe(false);
  expect(matches("Scan", { ...scan, missing: 0, issues: [{ ...issue, problem: "" }] })).toBe(false);
  expect(matches("Scan", { ...scan, missing: 2, issues: [issue, issue] })).toBe(false);
  expect(matches("Scan", { ...scan, issues: [{ ...issue, resultIds: [1] }] })).toBe(false);
  expect(matches("Scan", { ...scan, issues: [{ ...issue, raw_answer: "unexpected" }] })).toBe(
    false,
  );
});

test("isolates inspection summaries and verifies the selected run and its counts", async () => {
  const run = {
    id: cmd.id,
    createdAt: "2026-10-16T00:00:00Z",
    time: "2026-10-15T09:00",
    manual: true,
    total: 2,
    missing: 0,
    differenceCount: 0,
    scan: null,
  };
  const scan = {
    scope: "all",
    time: run.time,
    total: 2,
    missing: 0,
    duplicates: 0,
    evidence: 0,
    citations: 0,
    checked: 0,
    differences: [],
    issues: [],
  };
  async function read(id: string, data: components["schemas"]["InspectionRun"][]) {
    fetcher.mockImplementationOnce(async (_, init) => {
      const requestId = new Headers(init?.headers).get("X-Request-ID");
      return Response.json({ requestId, data }, { headers: { "X-Request-ID": requestId ?? "" } });
    });
    const result = await workbenchRequest(
      new Request(`${base}?history=${id}`, { headers: { host } }),
    );
    const path = "http://business:8080/api/v1/workbench/inspections";
    expect(String(fetcher.mock.calls.at(-1)?.[0])).toBe(id ? `${path}?history=${id}` : path);
    return result;
  }
  const detail = { ...run, scan };
  expect(await (await read("", [run])).json()).toEqual([run]);
  expect(await (await read(run.id, [detail])).json()).toEqual([detail]);
  expect((await read("", [detail])).status).toBe(503);
  expect((await read(crypto.randomUUID(), [detail])).status).toBe(503);
  expect((await read(run.id, [{ ...detail, total: 3 }])).status).toBe(503);
});

test("isolates report requests, verifies the exact snapshot, evidence and confirmation", async () => {
  const key = { brand: "B001", platform: "Gemini", day: "2026-10-10", at: "2026-10-12T09:00" };
  const difference = {
    ...key,
    expected: 1,
    actualExpected: 1,
    reported: 0,
    actual: 1,
    reportedRate: null,
    actualRate: 0,
  };
  const entry = {
    task: "P001|Gemini|2026-10-10",
    question: "问题",
    version: 1,
    result: "R1",
    analyzedAt: "2026-10-11T10:00",
    mentioned: false,
    exclusion: "",
  };
  const preview = "a".repeat(64);
  const payload = { key, action: "recalculate", preview: "" };
  const data = { difference, entries: [entry], preview, history: [], rule: 2 };
  const send = (input: unknown, query = "reports") =>
    workbenchRequest(
      new Request(`${base}?${query}`, {
        method: "POST",
        headers: { host, origin, "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    );
  function respond(value: unknown) {
    fetcher.mockImplementationOnce(async (url, init) => {
      expect(String(url)).toBe("http://business:8080/api/v1/workbench/reports");
      const id = new Headers(init?.headers).get("X-Request-ID");
      return Response.json(
        { requestId: id, data: value },
        { headers: { "X-Request-ID": id ?? "" } },
      );
    });
  }
  expect((await send(payload, "reports&preview")).status).toBe(400);
  expect((await send({ ...payload, actual: 3 })).status).toBe(400);
  expect((await send({ ...payload, action: "confirm" })).status).toBe(400);
  expect(fetcher).not.toHaveBeenCalled();
  respond([key]);
  expect(
    await (await workbenchRequest(new Request(`${base}?reports`, { headers: { host } }))).json(),
  ).toEqual([key]);
  respond(data);
  expect(await (await send(payload)).json()).toEqual(data);
  for (const patch of [
    { difference: { ...difference, brand: "other" } },
    { entries: [entry, entry] },
    { entries: [{ ...entry, task: "P001|ChatGPT|2026-10-10" }] },
    { entries: [{ ...entry, analyzedAt: "2026-10-13T10:00" }] },
    { preview: "" },
  ]) {
    respond({ ...data, ...patch });
    expect((await send(payload)).status).toBe(503);
  }
  const confirm = { ...payload, action: "confirm", preview };
  expect((await send({ ...confirm, reason: "人为指定" })).status).toBe(400);
  respond({ ...data, preview: "" });
  expect((await send(confirm)).status).toBe(503);
  respond({
    ...data,
    preview: "",
    history: [
      {
        id: "1",
        correctedAt: "2026-12-25T04:00:00Z",
        rule: 2,
        reason: "按快照生成时的有效明细重新计算",
        difference,
      },
    ],
  });
  expect((await send(confirm)).status).toBe(200);
});
