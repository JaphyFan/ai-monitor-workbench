import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { emptyScope } from "./model";
import { useSnapshot } from "./useSnapshot";

const request = vi.fn<typeof fetch>();
const data = { revision: 3, at: "2026-10-11T09:00", busy: false, rows: [] };
const unavailable = () => new Response(null, { status: 503 });
const advance = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", request);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  request.mockReset();
});

test("a failed refresh keeps its snapshot, backs off and restores only on a successful GET", async () => {
  const recovered = Promise.withResolvers<Response>();
  request
    .mockResolvedValueOnce(Response.json(data))
    .mockRejectedValueOnce(new TypeError("bad connection"))
    .mockResolvedValueOnce(unavailable())
    .mockReturnValueOnce(recovered.promise);
  const { result } = renderHook(() => useSnapshot(emptyScope, "scan", false));
  await advance();
  const previous = result.current.snapshot;
  act(() => result.current.refreshNow());
  await advance();
  expect(result.current.error).toContain("无法读取");
  expect(result.current.refreshing).toBe(false);
  expect(result.current.snapshot).toBe(previous);
  await advance(3000);
  expect(request).toHaveBeenCalledTimes(3);
  await advance(5999);
  expect(request).toHaveBeenCalledTimes(3);
  await advance(1);
  expect(result.current.refreshing).toBe(true);
  expect(result.current.loading).toBe(false);
  expect(result.current.error).toContain("无法读取");
  expect(result.current.snapshot).toBe(previous);
  recovered.resolve(Response.json({ ...data, revision: 4 }));
  await advance(60000);
  expect(result.current.snapshot?.revision).toBe(4);
  expect(result.current.error).toBe("");
  expect(result.current.refreshing).toBe(false);
  expect(request).toHaveBeenCalledTimes(4);
  for (const [url, init] of request.mock.calls) {
    expect(url).toContain("scanId=scan");
    expect(init?.method ?? "GET").toBe("GET");
  }
});

test("retry delay is bounded, and invalid filters stop automatic and focus reads", async () => {
  request.mockImplementation(async () => unavailable());
  const { result } = renderHook(() => useSnapshot(emptyScope, "", false));
  await advance();
  for (const delay of [3000, 6000, 12000, 24000, 30000, 30000]) {
    const count = request.mock.calls.length;
    await advance(delay - 1);
    act(() => result.current.focusRefresh());
    expect(request).toHaveBeenCalledTimes(count);
    await advance(1);
    expect(request).toHaveBeenCalledTimes(count + 1);
  }
  request.mockResolvedValueOnce(new Response(null, { status: 400 }));
  act(() => result.current.refreshNow());
  await advance();
  expect(result.current.error).toContain("筛选条件");
  const count = request.mock.calls.length;
  await advance(60000);
  act(() => result.current.focusRefresh());
  expect(request).toHaveBeenCalledTimes(count);
});

test("focus and manual refresh share reads but a write invalidates in-flight results", async () => {
  const stale = Promise.withResolvers<Response>();
  request
    .mockResolvedValueOnce(Response.json(data))
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce(Response.json({ ...data, revision: 4 }));
  const { result } = renderHook(() => useSnapshot(emptyScope, "", false));
  const { focusRefresh, refreshNow } = result.current;
  await advance(4999);
  act(focusRefresh);
  expect(request).toHaveBeenCalledTimes(1);
  await advance(1);
  act(focusRefresh);
  act(refreshNow);
  act(focusRefresh);
  expect(result.current.focusRefresh).toBe(focusRefresh);
  expect(result.current.refreshNow).toBe(refreshNow);
  expect(request).toHaveBeenCalledTimes(2);
  act(() => result.current.reload());
  expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);
  stale.resolve(Response.json(data));
  await advance();
  expect(result.current.snapshot?.revision).toBe(4);
  expect(request).toHaveBeenCalledTimes(3);
});

test("retries stop on scope change, simulated disconnect, and unmount", async () => {
  request.mockImplementation(async () => unavailable());
  const { result, rerender, unmount } = renderHook(
    ({ platform, offline }) => useSnapshot({ ...emptyScope, platform }, "", offline),
    { initialProps: { platform: "Gemini", offline: false } },
  );
  await advance();
  rerender({ platform: "ChatGPT", offline: false });
  await advance(3000);
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[2][0]).toContain("platform=ChatGPT");
  rerender({ platform: "ChatGPT", offline: true });
  act(() => result.current.focusRefresh());
  await advance(60000);
  expect(request).toHaveBeenCalledTimes(3);
  rerender({ platform: "ChatGPT", offline: false });
  await advance();
  unmount();
  await advance(60000);
  expect(request).toHaveBeenCalledTimes(4);
});
