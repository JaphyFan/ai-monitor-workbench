import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type Command, emptyScope, type Receipt, type Snapshot } from "./model";
import { useCommands } from "./useCommands";
import { useSnapshot } from "./useSnapshot";

const scope = { asset: "B002", platform: "Gemini", from: "2026-10-11", to: "2026-10-12" };
const snapshot: Snapshot = {
  hasData: true,
  busy: false,
  revision: 6,
  planned: 0,
  attempts: 0,
  captures: 0,
  analyses: 0,
  reports: 0,
  fixtures: 0,
  at: "2026-10-14T09:00",
  moments: [],
  dates: [],
  sources: [],
  assets: [],
  intents: [],
  rows: [],
  scan: null,
};
const ok: Receipt = { success: true, message: "导入成功", scanId: "" };
const request = vi.fn<typeof fetch>();
const complete = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", request);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  request.mockReset();
  complete.mockReset();
  sessionStorage.clear();
});

function commands(fail = false, consumeFailure = vi.fn()) {
  return renderHook(
    (view: string) =>
      useCommands({
        snapshot,
        scope,
        view,
        blocked: false,
        fail,
        consumeFailure,
        complete,
      }),
    { initialProps: "/tasks" },
  );
}

function posted(index: number): Command {
  const [url, init] = request.mock.calls[index];
  expect(url).toBe("/api/workbench");
  expect(init?.method).toBe("POST");
  return JSON.parse(String(init?.body));
}

const upload = { file: '{"sample":"private"}', demo: false, digest: "test-digest", revision: 7 };

test("only an approved preview is confirmed, with its revision and no filters or duplicate writes", async () => {
  const delayed = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(delayed.promise);
  const { result } = commands();
  let sent: Promise<boolean>;
  await act(async () => {
    await expect(result.current.submit("import")).resolves.toBe(false);
    sent = result.current.submit("import", { upload });
    await expect(result.current.submit("import", { upload })).resolves.toBe(false);
  });
  expect(result.current.progress).toBe("import");
  expect(request).toHaveBeenCalledTimes(1);
  const [url, init] = request.mock.calls[0];
  expect(url).toBe("/api/workbench?confirm");
  const body = JSON.parse(String(init?.body));
  expect(body).toEqual({
    command: expect.objectContaining({
      ...emptyScope,
      action: "import",
      analysisMode: "none",
      revision: 7,
    }),
    file: upload.file,
    digest: upload.digest,
    demo: false,
  });
  expect(sessionStorage.getItem("workbench.pending")).not.toContain("private");
  await act(async () => {
    delayed.resolve(Response.json(ok));
    await expect(sent).resolves.toBe(true);
  });
  expect(complete).toHaveBeenCalledExactlyOnceWith({
    op: expect.objectContaining({ id: body.command.id, action: "import" }),
    receipt: ok,
  });
  expect(result.current.progress).toBeUndefined();
});

test("a stale preview requires revalidation and releases the write lock", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 409 }));
  const { result } = commands();
  await act(async () => {
    await expect(result.current.submit("import", { upload })).resolves.toBe(false);
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(result.current.failure).toContain("重新校验");
  expect(result.current.unknown).toBe(false);
  expect(sessionStorage.getItem("workbench.pending")).toBeNull();
  expect(complete).not.toHaveBeenCalled();
});

test.each([
  ["parse", "mock"],
  ["collect", "mock"],
  ["retry", "mock"],
  ["inspect", "none"],
  ["check", "none"],
  ["time", "none"],
] as const)("sends the explicit offline mode for %s", async (action, mode) => {
  request.mockResolvedValueOnce(Response.json(ok));
  const { result } = commands();
  await act(async () => {
    await expect(result.current.submit(action)).resolves.toBe(true);
  });
  expect(posted(0)).toMatchObject({ action, analysisMode: mode });
});

const selection = {
  task: "B002|Gemini|2026-10-11",
  capture: "cap-1",
  analysisMode: "live",
} as const;

test("posts Live only for the selected capture and clears a denied request without replay", async () => {
  request.mockResolvedValueOnce(Response.json({ code: "LIVE_NOT_ALLOWED" }, { status: 403 }));
  const { result } = commands();
  await act(async () => {
    await expect(result.current.submit("parse", selection)).resolves.toBe(false);
  });
  expect(posted(0)).toMatchObject({ ...selection, action: "parse", fail: false });
  expect(result.current.failure).toContain("Live 解析未获授权");
  expect(result.current.unknown).toBe(false);
  expect(sessionStorage.getItem("workbench.pending")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
  expect(complete).not.toHaveBeenCalled();
});

test("a simulated failure prevents Live submission and is not consumed", async () => {
  const consume = vi.fn();
  const { result } = commands(true, consume);
  await act(async () => {
    await expect(result.current.submit("parse", selection)).resolves.toBe(false);
  });
  expect(request).not.toHaveBeenCalled();
  expect(consume).not.toHaveBeenCalled();
});

test("a lost Live response is reconciled by the original identifier without sending again", async () => {
  request
    .mockRejectedValueOnce(new TypeError("disconnected"))
    .mockResolvedValueOnce(Response.json(ok));
  const { result } = commands();
  await act(async () => {
    await expect(result.current.submit("parse", selection)).resolves.toBe(false);
    await expect(result.current.submit("parse", selection)).resolves.toBe(false);
  });
  expect(result.current.unknown).toBe(true);
  const op = posted(0);
  expect(op).toMatchObject(selection);
  await act(async () => result.current.reconcile());
  expect(result.current.unknown).toBe(false);
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    "/api/workbench",
    `/api/workbench?id=${op.id}`,
  ]);
  expect(complete).toHaveBeenCalledOnce();
});

test("leaving and returning to the original view invalidates an in-flight inspection", async () => {
  const delayed = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(delayed.promise);
  const { result, rerender } = commands();
  let sent: Promise<boolean>;
  await act(async () => {
    sent = result.current.submit("inspect");
  });
  rerender("/tasks?platform=ChatGPT");
  rerender("/tasks");
  await act(async () => {
    delayed.resolve(Response.json({ ...ok, scanId: crypto.randomUUID() }));
    await expect(sent).resolves.toBe(true);
  });
  expect(complete.mock.calls[0][0].op.origin).toBe("");
});

test("lost inspection responses survive reload and a missing receipt never replays the write", async () => {
  const receipt = { ...ok, message: "巡检完成", scanId: crypto.randomUUID() };
  request
    .mockRejectedValueOnce(new TypeError("disconnected"))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json(receipt));
  const initial = commands();
  await act(async () => {
    await expect(initial.result.current.submit("inspect")).resolves.toBe(false);
  });
  const op = posted(0);
  expect(op).toMatchObject({ ...scope, action: "inspect", revision: snapshot.revision });
  expect(initial.result.current.unknown).toBe(true);
  initial.unmount();

  const restored = commands();
  await waitFor(() => expect(restored.result.current.failure).toContain("尚未查到"));
  expect(restored.result.current.unknown).toBe(true);
  await act(async () => {
    await expect(restored.result.current.submit("inspect")).resolves.toBe(false);
    restored.result.current.reconcile();
  });
  expect(restored.result.current.unknown).toBe(false);
  expect(restored.result.current.failure).toBe("");
  expect(complete).toHaveBeenCalledExactlyOnceWith({
    op: expect.objectContaining({ id: op.id, action: "inspect" }),
    receipt,
  });
  restored.unmount();
  commands();
  const lookup = `/api/workbench?id=${op.id}`;
  expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/workbench", lookup, lookup]);
  for (const [, init] of request.mock.calls.slice(1)) expect(init?.method ?? "GET").toBe("GET");
});

test("equal criteria reuse the snapshot and a late response cannot replace a new scope", async () => {
  const stale = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(stale.promise).mockResolvedValueOnce(Response.json(snapshot));
  const { result, rerender } = renderHook((s) => useSnapshot(s, "", false), {
    initialProps: scope,
  });
  rerender({ ...scope });
  expect(request).toHaveBeenCalledTimes(1);
  rerender(emptyScope);
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  await waitFor(() => expect(result.current.snapshot).toEqual(snapshot));
  await act(async () => {
    stale.resolve(Response.json({ ...snapshot, revision: 2, busy: true }));
  });
  expect(result.current.snapshot).toEqual(snapshot);
  expect(result.current.config).toEqual(snapshot);
  expect(request).toHaveBeenCalledTimes(2);
});

test("changing the scan clears the previous result until a failed query is retried", async () => {
  request
    .mockResolvedValueOnce(Response.json(snapshot))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ...snapshot, revision: 7 }));
  const { result, rerender } = renderHook((scanId) => useSnapshot(scope, scanId, false), {
    initialProps: "",
  });
  await waitFor(() => expect(result.current.snapshot).toEqual(snapshot));
  const scanId = crypto.randomUUID();
  rerender(scanId);
  expect(result.current.snapshot).toBeUndefined();
  await waitFor(() => expect(result.current.error).toContain("无法读取"));
  expect(result.current.snapshot).toBeUndefined();
  expect(result.current.config).toEqual(snapshot);
  act(() => result.current.reload());
  await waitFor(() => expect(result.current.snapshot?.revision).toBe(7));
  expect(result.current.error).toBe("");
  expect(request.mock.calls[2][0]).toContain(`scanId=${scanId}`);
});

test("busy polling stops on completion, disconnect and unmount", async () => {
  vi.useFakeTimers();
  const busy = { ...snapshot, busy: true };
  request
    .mockResolvedValueOnce(Response.json(busy))
    .mockResolvedValueOnce(Response.json(snapshot))
    .mockResolvedValueOnce(Response.json(busy))
    .mockResolvedValueOnce(Response.json(busy));
  const { result, rerender, unmount } = renderHook((offline) => useSnapshot(scope, "", offline), {
    initialProps: false,
  });
  const advance = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };
  await advance(0);
  expect(result.current.snapshot?.busy).toBe(true);
  await advance(1000);
  expect(result.current.snapshot?.busy).toBe(false);
  expect(request).toHaveBeenCalledTimes(2);
  act(() => result.current.reload());
  await advance(0);
  expect(result.current.snapshot?.busy).toBe(true);
  rerender(true);
  await advance(1000);
  expect(request).toHaveBeenCalledTimes(3);
  rerender(false);
  await advance(0);
  expect(request).toHaveBeenCalledTimes(4);
  unmount();
  await advance(1000);
  expect(request).toHaveBeenCalledTimes(4);
});

test("only a confirmed failure marks the inspection for this scope, until retry or navigation", async () => {
  const failed = { success: false, message: "巡检失败，请重试", scanId: "" };
  request
    .mockResolvedValueOnce(Response.json(failed))
    .mockRejectedValueOnce(new TypeError("disconnected"))
    .mockResolvedValueOnce(Response.json(failed))
    .mockResolvedValueOnce(Response.json(ok));
  const { result, rerender } = commands();
  await act(async () => {
    await result.current.submit("inspect");
  });
  expect(result.current.inspectionFailed).toBe(true);
  await act(async () => {
    await result.current.submit("inspect");
  });
  expect(result.current.inspectionFailed).toBe(false);
  expect(result.current.unknown).toBe(true);
  await act(async () => result.current.reconcile());
  expect(result.current.inspectionFailed).toBe(true);
  expect(result.current.unknown).toBe(false);
  rerender("/tasks?platform=ChatGPT");
  rerender("/tasks");
  expect(result.current.inspectionFailed).toBe(false);
  await act(async () => {
    await result.current.submit("inspect");
  });
  expect(result.current.inspectionFailed).toBe(false);
});
