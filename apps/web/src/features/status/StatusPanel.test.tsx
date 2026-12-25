import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { queryStatus } from "./queryStatus";
import { StatusPanel } from "./StatusPanel";

vi.mock("./queryStatus", () => ({ queryStatus: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

test("refreshes the queue without keeping stale counts and recovers from failure", async () => {
  vi.mocked(queryStatus)
    .mockResolvedValueOnce({
      mode: "mock",
      pending: 7,
      liveState: "configured",
      liveModel: "chat-1",
    })
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ mode: "mock", pending: 0, liveState: "disabled", liveModel: null });
  render(<StatusPanel offline={false} />);
  const refresh = screen.getByRole("button", { name: "刷新状态" });
  expect(refresh.hasAttribute("disabled")).toBe(true);
  expect(await screen.findByText("7 项")).toBeTruthy();
  expect(screen.getByText("Live · 已配置 · chat-1")).toBeTruthy();
  fireEvent.click(refresh);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText(/\d+ 项/)).toBeNull();
  expect(screen.queryByText(/chat-1/)).toBeNull();
  fireEvent.click(refresh);
  expect(await screen.findByText("0 项")).toBeTruthy();
  expect(screen.getByText("Mock · 本地模拟")).toBeTruthy();
  expect(screen.getByText("Live · 已关闭")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

test.each([
  ["unconfigured", "配置不可用"],
  ["exhausted", "额度已用尽"],
] as const)("renders %s without treating it as a queue outage", async (liveState, label) => {
  vi.mocked(queryStatus).mockResolvedValue({
    mode: "mock",
    pending: 0,
    liveState,
    liveModel: null,
  });
  render(<StatusPanel offline={false} />);
  expect(await screen.findByText(`Live · ${label}`)).toBeTruthy();
  expect(screen.getByText("0 项")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("distinguishes simulated disconnection from an unavailable service", () => {
  render(<StatusPanel offline />);
  expect(screen.getByText(/已模拟断开连接/)).toBeTruthy();
  expect(queryStatus).not.toHaveBeenCalled();
  expect(screen.queryByText(/\d+ 项/)).toBeNull();
});

test("does not expose transport errors or invent a count", async () => {
  vi.mocked(queryStatus).mockRejectedValue(new Error("private"));
  render(<StatusPanel offline={false} />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText(/private|\d+ 项/)).toBeNull();
});
