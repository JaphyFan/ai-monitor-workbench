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
      liveIssue: null,
    })
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({
      mode: "mock",
      pending: 0,
      liveState: "disabled",
      liveModel: null,
      liveIssue: null,
    });
  render(<StatusPanel />);
  const refresh = screen.getByRole("button", { name: "刷新状态" });
  expect(refresh.hasAttribute("disabled")).toBe(true);
  expect(await screen.findByText("7 项")).toBeTruthy();
  for (const name of [
    /业务服务.*已连接/,
    /默认解析模式.*Mock/,
    /Live 模型.*chat-1/,
    /模型配置.*已配置/,
  ]) {
    expect(screen.getByRole("row", { name })).toBeTruthy();
  }
  expect(screen.queryByText("Mock · 本地模拟")).toBeNull();
  fireEvent.click(refresh);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText(/\d+ 项/)).toBeNull();
  expect(screen.queryByText(/chat-1/)).toBeNull();
  fireEvent.click(refresh);
  expect(await screen.findByText("0 项")).toBeTruthy();
  expect(screen.getByRole("row", { name: /Live 模型.*—/ })).toBeTruthy();
  expect(screen.getByText("已关闭")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("explains missing Live configuration without treating it as a queue outage", async () => {
  vi.mocked(queryStatus).mockResolvedValue({
    mode: "mock",
    pending: 0,
    liveState: "unconfigured",
    liveModel: null,
    liveIssue: "请配置模型名称。",
  });
  render(<StatusPanel />);
  expect(await screen.findByText("配置不可用")).toBeTruthy();
  expect(screen.getByText("请配置模型名称。")).toBeTruthy();
  expect(screen.getByText("0 项")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("does not expose transport errors or invent a count", async () => {
  vi.mocked(queryStatus).mockRejectedValue(new Error("private"));
  render(<StatusPanel />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText(/private|\d+ 项/)).toBeNull();
});
