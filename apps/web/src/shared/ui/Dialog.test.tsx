import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Button, Select } from "./Controls";
import { Dialog } from "./Dialog";
import { Callout, EmptyState } from "./Feedback";
import { Toast } from "./Toast";

afterEach(cleanup);

test("modal focuses the marked action, ignores mask clicks and returns focus on close", () => {
  const close = vi.fn();
  render(<Button variant="primary">打开</Button>);
  const trigger = screen.getByRole("button");
  trigger.focus();
  const modal = render(
    <Dialog kind="modal confirm" title="确认" close={close}>
      <Button variant="default" data-first>
        取消
      </Button>
    </Dialog>,
  );
  const dialog = screen.getByRole("dialog", { name: "确认" });
  expect(within(dialog).getByRole("heading", { level: 2, name: "确认" })).toBeTruthy();
  expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "取消" }));
  fireEvent.click(screen.getByRole("none"));
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "关闭" }));
  expect(close).toHaveBeenCalledOnce();
  modal.unmount();
  expect(document.activeElement).toBe(trigger);
});

test("Escape closes the select before the drawer", () => {
  const close = vi.fn();
  render(
    <Dialog kind="drawer" title="任务详情" close={close}>
      <Select aria-label="解析模式" value="mock" onChange={vi.fn()}>
        <Select.Option value="mock">模拟</Select.Option>
      </Select>
    </Dialog>,
  );
  const select = screen.getByRole("combobox");
  fireEvent.click(select);
  expect(select.getAttribute("aria-expanded")).toBe("true");
  fireEvent.keyDown(select, { key: "Escape", keyCode: 27 });
  expect(select.getAttribute("aria-expanded")).toBe("false");
  expect(close).not.toHaveBeenCalled();
  fireEvent.keyDown(select, { key: "Escape", keyCode: 27 });
  expect(close).toHaveBeenCalledOnce();
});

test("only blocking feedback interrupts assistive technology", () => {
  const close = vi.fn();
  render(
    <>
      <Callout tone="error" role="alert">
        核对失败
      </Callout>
      <Callout tone="success" role="status">
        已恢复
      </Callout>
      <EmptyState role="status" aria-busy="true">
        正在读取
      </EmptyState>
      <Toast close={close}>操作已受理</Toast>
    </>,
  );
  expect(screen.getByRole("alert").textContent).toBe("核对失败");
  expect(screen.getAllByRole("status").map((item) => item.textContent)).toEqual([
    "已恢复",
    "正在读取",
    "操作已受理",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "关闭提示" }));
  expect(close).toHaveBeenCalledOnce();
});
