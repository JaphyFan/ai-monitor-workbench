import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Button, SearchInput } from "./Controls";
import { Pagination } from "./Pagination";

afterEach(cleanup);

test("only an explicit submit button submits its form", () => {
  const submitted = vi.fn();
  render(
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submitted();
      }}
    >
      <Button variant="primary">预览</Button>
      <Button variant="primary" type="submit">
        保存
      </Button>
    </form>,
  );
  fireEvent.click(screen.getByRole("button", { name: "预览" }));
  expect(submitted).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "保存" }));
  expect(submitted).toHaveBeenCalledTimes(1);
});

test("search fields retain their individual accessible names and label associations", () => {
  const changed = vi.fn();
  render(
    <>
      <SearchInput
        aria-label="搜索任务"
        placeholder="输入关键词"
        onChange={(e) => changed(e.target.value)}
      />
      <SearchInput aria-label="搜索监测对象" placeholder="输入关键词" />
    </>,
  );
  const task = screen.getByRole("searchbox", { name: "搜索任务" });
  const asset = screen.getByRole("searchbox", { name: "搜索监测对象" });
  expect(task.closest("label")?.control).toBe(task);
  expect(asset.closest("label")?.control).toBe(asset);
  fireEvent.change(asset, { target: { value: "产品" } });
  expect(changed).not.toHaveBeenCalled();
  fireEvent.change(task, { target: { value: "P007" } });
  expect(changed).toHaveBeenCalledWith("P007");
});

test("pagination shows the final partial page and clamps when fewer rows remain", () => {
  const list = (length: number) => (
    <Pagination items={Array.from({ length }, (_, i) => i + 1)}>
      {(id) => <p key={id}>任务 {id}</p>}
    </Pagination>
  );
  const { rerender } = render(list(23));
  const button = (name: string) => screen.getByRole("button", { name });
  expect(button("Previous").hasAttribute("disabled")).toBe(true);
  fireEvent.click(button("Page 3"));
  expect(button("Page 3").getAttribute("aria-current")).toBe("page");
  expect(button("Next").hasAttribute("disabled")).toBe(true);
  expect(screen.getAllByText(/^任务 /).map((el) => el.textContent)).toEqual([
    "任务 21",
    "任务 22",
    "任务 23",
  ]);
  rerender(list(12));
  expect(button("Page 2").getAttribute("aria-current")).toBe("page");
  expect(button("Next").hasAttribute("disabled")).toBe(true);
  expect(screen.getAllByText(/^任务 /).map((el) => el.textContent)).toEqual(["任务 11", "任务 12"]);
  fireEvent.click(button("Previous"));
  expect(button("Page 1").getAttribute("aria-current")).toBe("page");
  expect(screen.getAllByText(/^任务 /)).toHaveLength(10);
  rerender(list(1));
  expect(screen.getByText("任务 1")).toBeTruthy();
  expect(button("Page 1").getAttribute("aria-current")).toBe("page");
  expect(button("Previous").hasAttribute("disabled")).toBe(true);
  expect(button("Next").hasAttribute("disabled")).toBe(true);
  rerender(list(0));
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByText(/^任务 /)).toBeNull();
});
