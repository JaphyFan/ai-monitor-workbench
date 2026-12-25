import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { emptyScope } from "./model";
import { Range } from "./Range";

const dates = ["2026-10-10", "2026-10-11", "2026-10-12", "2026-10-13"];
const scope = { ...emptyScope, asset: "B002", platform: "Gemini" };
afterEach(cleanup);

test("rejects reversed dates before applying and accepts a single day without changing object or platform", () => {
  const apply = vi.fn();
  render(<Range dates={dates} scope={scope} apply={apply} />);
  fireEvent.click(screen.getByRole("button", { name: "全部业务日" }));
  const from = screen.getByLabelText("开始日期");
  const to = screen.getByLabelText("结束日期");
  expect(document.activeElement).toBe(from);
  fireEvent.change(from, { target: { value: dates[2] } });
  fireEvent.change(to, { target: { value: dates[1] } });
  const submit = screen.getByRole("button", { name: "应用范围" });
  expect(screen.getByRole("alert").textContent).toContain("结束日期不能早于开始日期");
  expect(submit.hasAttribute("disabled")).toBe(true);
  fireEvent.click(submit);
  expect(apply).not.toHaveBeenCalled();
  fireEvent.change(to, { target: { value: dates[2] } });
  fireEvent.click(submit);
  expect(apply).toHaveBeenCalledExactlyOnceWith({ ...scope, from: dates[2], to: dates[2] });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("closing discards a date draft, clearing only removes date boundaries", () => {
  const apply = vi.fn();
  render(<Range dates={dates} scope={{ ...scope, from: dates[1], to: dates[2] }} apply={apply} />);
  const button = screen.getByRole("button", { name: "2026-10-11 至 2026-10-12" });
  fireEvent.click(button);
  fireEvent.change(screen.getByLabelText("开始日期"), { target: { value: dates[0] } });
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(screen.getByLabelText<HTMLInputElement>("开始日期").value).toBe(dates[1]);
  fireEvent.click(screen.getByRole("button", { name: "清空日期" }));
  expect(apply).toHaveBeenCalledExactlyOnceWith(scope);
});

test("applies a single boundary without changing the business day", () => {
  const apply = vi.fn();
  render(<Range dates={dates} scope={scope} apply={apply} />);
  fireEvent.click(screen.getByRole("button", { name: "全部业务日" }));
  const end = screen.getByLabelText("结束日期");
  fireEvent.change(end, { target: { value: dates[3] } });
  fireEvent.click(screen.getByRole("button", { name: "应用范围" }));
  expect(apply).toHaveBeenCalledExactlyOnceWith({ ...scope, to: dates[3] });
});

test("prevents submitting an out-of-bounds typed date as an open range", () => {
  const apply = vi.fn();
  render(<Range dates={dates} scope={scope} apply={apply} />);
  fireEvent.click(screen.getByRole("button", { name: "全部业务日" }));
  fireEvent.change(screen.getByLabelText("开始日期"), { target: { value: "2026-10-09" } });
  const submit = screen.getByRole("button", { name: "应用范围" });
  expect(submit.hasAttribute("disabled")).toBe(true);
  fireEvent.click(submit);
  expect(apply).not.toHaveBeenCalled();
});

test("opens the data month and disables days outside the package", async () => {
  const apply = vi.fn();
  render(<Range dates={dates} scope={scope} apply={apply} />);
  fireEvent.click(screen.getByRole("button", { name: "全部业务日" }));
  fireEvent.click(screen.getByLabelText("开始日期"));
  const earlier = await screen.findByRole("gridcell", { name: "2026-10-09" });
  expect(earlier.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(screen.getByRole("gridcell", { name: dates[0] }));
  fireEvent.click(screen.getByRole("button", { name: "应用范围" }));
  expect(apply).toHaveBeenCalledExactlyOnceWith({ ...scope, from: dates[0] });
});

test("Escape closes the active calendar before dismissing the date draft", async () => {
  render(<Range dates={dates} scope={scope} apply={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "全部业务日" }));
  const from = screen.getByLabelText("开始日期");
  fireEvent.click(from);
  await screen.findByRole("grid");
  await waitFor(() =>
    expect(screen.getAllByRole("combobox")[0].getAttribute("aria-expanded")).toBe("true"),
  );
  fireEvent.keyDown(from, { key: "Escape", keyCode: 27 });
  await waitFor(() =>
    expect(screen.getAllByRole("combobox")[0].getAttribute("aria-expanded")).toBe("false"),
  );
  expect(screen.getByLabelText("开始日期")).toBe(from);
});
