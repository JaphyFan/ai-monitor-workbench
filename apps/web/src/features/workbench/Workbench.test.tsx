import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { TaskMonitorPage } from "@/features/tasks/TaskMonitorPage";
import { Workbench } from "./Workbench";
import { useWorkbench } from "./WorkbenchProvider";

function LoadedContent({ children }: { children: string }) {
  return useWorkbench().readState === "ready" ? children : null;
}

vi.mock("@/features/status/queryStatus", () => ({
  queryStatus: vi.fn(async () => ({
    mode: "mock",
    pending: 0,
    liveState: "disabled",
    liveModel: null,
    liveIssue: null,
  })),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
  useRouter: () => ({
    push: (url: string) => history.pushState(null, "", url),
    replace: (url: string) => history.replaceState(null, "", url),
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

function renderWorkbench() {
  const data = {
    hasData: true,
    rows: [],
    intents: [
      {
        asset_id: "P001",
        intent_id: "I001",
        intent_type: "Brand Intent",
        scenario: "户外",
        question: "如何选购",
      },
    ],
    at: "2026-10-11T09:00",
    moments: ["2026-10-11T09:00"],
    assets: [
      { asset_id: "B001", brand_id: "B001", asset_name: "示例品牌", active: true },
      {
        asset_id: "P001",
        brand_id: "B001",
        asset_name: "示例产品",
        brand_name: "示例品牌",
        active: true,
      },
    ],
    sources: [{ connector_id: "demo", platform: "Gemini", enabled: true }],
    dates: ["2026-10-10", "2026-10-11"],
  };
  vi.stubGlobal("fetch", async () => Response.json(data));
  return render(<Workbench>{null}</Workbench>);
}

test("dismisses the inline object dropdown without changing the scope or trapping focus", async () => {
  renderWorkbench();
  const trigger = await screen.findByRole("button", { name: "选择监测对象，全部监测对象" });
  fireEvent.click(trigger);
  const panel = screen.getByRole("region", { name: "选择监测对象" });
  expect(trigger.getAttribute("aria-controls")).toBe(panel.id);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("dialog", { name: "选择监测对象" }).getAttribute("aria-modal")).not.toBe(
    "true",
  );
  const input = within(panel).getByRole("searchbox");
  expect(document.activeElement).toBe(input);
  fireEvent.keyDown(input, { key: "ArrowDown" });
  const all = within(panel).getByRole("button", { name: "全部监测对象" });
  expect(document.activeElement).toBe(all);
  fireEvent.keyDown(all, { key: "Escape" });
  expect(document.activeElement).toBe(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(trigger);
  fireEvent.click(trigger);
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent.click(trigger);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent.click(trigger);
  const platform = screen.getByLabelText("选择平台");
  fireEvent.focusIn(platform);
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(location.search).toBe("");
});

test("searches for a product and preserves the other filters on selection", async () => {
  history.replaceState(null, "", "/tasks?platform=Gemini&from=2026-10-10&scanId=old");
  renderWorkbench();
  const trigger = await screen.findByRole("button", { name: "选择监测对象，全部监测对象" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: "收起示例品牌" }));
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "P001" } });
  await screen.findByRole("button", { name: "收起示例品牌" });
  const product = screen.getByRole("button", { name: /示例产品/ });
  fireEvent.click(product);
  expect(location.search).toBe("?asset=P001&platform=Gemini&from=2026-10-10");
  expect(document.activeElement).toBe(trigger);
  expect(screen.queryByRole("searchbox")).toBeNull();
});

test("shares the selected object, platform and dates in both directions and clears them together", async () => {
  const query = "?asset=B001&platform=Gemini&from=2026-10-10&to=2026-10-11";
  history.replaceState(null, "", `/${query}`);
  const { rerender } = renderWorkbench();
  for (const [name, path] of [
    ["任务监测", "/tasks"],
    ["监测总览", "/"],
  ]) {
    await screen.findByRole("button", { name: "选择监测对象，示例品牌" });
    const filters = within(screen.getByRole("group", { name: "筛选范围" }));
    expect(filters.getByRole("button", { name: "选择监测对象，示例品牌" })).toBeTruthy();
    expect(filters.getByRole("combobox", { name: "选择平台" }).textContent).toBe("Gemini");
    expect(filters.getByRole("button", { name: "2026-10-10 至 2026-10-11" })).toBeTruthy();
    const link = screen.getByRole<HTMLAnchorElement>("menuitem", { name });
    expect(link.getAttribute("href")).toBe(path + query);
    history.pushState(null, "", link.href);
    rerender(<Workbench>{null}</Workbench>);
  }
  fireEvent.click(screen.getByRole("button", { name: "重置" }));
  rerender(<Workbench>{null}</Workbench>);
  expect(screen.getByRole("button", { name: "选择监测对象，全部监测对象" })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "选择平台" }).textContent).toBe("全部平台");
  expect(screen.getByRole("button", { name: "全部业务日" })).toBeTruthy();
  expect(screen.getByRole("menuitem", { name: "任务监测" }).getAttribute("href")).toBe("/tasks");
});

test("brands stay in the object picker and the sidebar preserves the chosen scope", async () => {
  const range = "platform=Gemini&from=2026-10-10&to=2026-10-11";
  history.replaceState(null, "", `/tasks?${range}&scanId=old&tab=recovery`);
  const { rerender } = renderWorkbench();
  const nav = within(screen.getByRole("navigation", { name: "工作台" }));
  expect(nav.getByRole("menuitem", { name: "任务监测" }).getAttribute("aria-current")).toBe("page");
  const picker = await screen.findByRole("button", { name: "选择监测对象，全部监测对象" });
  fireEvent.click(screen.getByRole("button", { name: "收起侧边栏" }));
  for (const name of ["监测配置", "工作台设置"]) {
    expect(nav.getByRole("button", { name }).getAttribute("aria-haspopup")).toBe("dialog");
  }
  expect(nav.queryByText(/示例品牌|示例产品/)).toBeNull();
  fireEvent.click(picker);
  fireEvent.click(screen.getByRole("button", { name: /^示例品牌/ }));
  expect(location.search).toBe(`?asset=B001&${range}`);
  rerender(<Workbench>{null}</Workbench>);
  const toggle = screen.getByRole("button", { name: "展开侧边栏" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(nav.queryByText(/示例品牌|示例产品/)).toBeNull();
  expect(nav.getByRole("menuitem", { name: "监测总览" }).getAttribute("href")).toBe(
    `/?asset=B001&${range}`,
  );
});

test("unavailable configuration keeps the toolbar without treating failure as an empty database", async () => {
  vi.stubGlobal("fetch", async () => Response.error());
  render(<Workbench>{null}</Workbench>);
  expect((await screen.findByRole("alert")).textContent).toContain("无法读取工作台");
  expect(screen.getByRole("button", { name: "刷新状态" })).toBeDefined();
  expect(screen.getByRole("button", { name: "工作台设置" })).toBeDefined();
  const entry = screen.getByRole<HTMLButtonElement>("button", { name: "监测配置" });
  expect(entry.disabled).toBe(false);
  fireEvent.click(entry);
  const modal = within(screen.getByRole("dialog", { name: "监测配置" }));
  expect((await modal.findByRole("alert")).textContent).toContain("无法读取监测配置");
  vi.stubGlobal("fetch", async () => Response.json({ assets: [], intents: [], sources: [] }));
  fireEvent.click(modal.getByRole("button", { name: "重试" }));
  expect(await modal.findByText("只读")).toBeTruthy();
  fireEvent.click(modal.getAllByRole("button", { name: "关闭" })[0]);
  expect(screen.queryByRole("button", { name: "预览演示数据" })).toBeNull();
  expect(screen.queryByRole("button", { name: "数据导入" })).toBeNull();
});

test("configuration loads only on open, independently of the pending page, and cancels on close", () => {
  const fetch = vi.fn((_url: string, _options: RequestInit) => new Promise<Response>(() => {}));
  vi.stubGlobal("fetch", fetch);
  render(<Workbench>{null}</Workbench>);
  expect(fetch).toHaveBeenCalledTimes(1);
  const entry = screen.getByRole("button", { name: "监测配置" });
  fireEvent.click(entry);
  expect(fetch).toHaveBeenCalledTimes(2);
  const [url, options] = fetch.mock.calls[1];
  expect(new URL(url, location.href).search).toBe("");
  const modal = within(screen.getByRole("dialog", { name: "监测配置" }));
  expect(modal.getByRole("status").textContent).toContain("正在读取监测配置");
  fireEvent.click(modal.getByRole("button", { name: "关闭" }));
  expect(options.signal?.aborted).toBe(true);
  expect(fetch.mock.calls[0][1].signal?.aborted).toBe(false);
  fireEvent.click(entry);
  expect(fetch).toHaveBeenCalledTimes(3);
});

test("configuration tabs stay read-only and settings show the clock, import and status", async () => {
  renderWorkbench();
  const entry = screen.getByRole<HTMLButtonElement>("button", { name: "监测配置" });
  expect(entry.disabled).toBe(false);
  fireEvent.click(entry);
  const config = within(screen.getByRole("dialog", { name: "监测配置" }));
  fireEvent.click(await config.findByRole("radio", { name: "监测对象 2" }));
  const brand = config.getByRole("button", { name: /示例品牌.*B001.*1 个产品/ });
  const products = () => within(config.getByRole("list", { name: "示例品牌旗下产品" }));
  expect(products().getByText("示例产品")).toBeTruthy();
  fireEvent.click(brand);
  expect(brand.getAttribute("aria-expanded")).toBe("false");
  expect(config.queryByRole("list")).toBeNull();
  expect(config.queryByText(/提问|意图与场景|如何选购|Brand Intent|户外/)).toBeNull();
  const search = config.getByRole("searchbox", { name: "搜索对象、编号或品牌" });
  fireEvent.change(search, { target: { value: "示例品牌" } });
  expect(products().getByText("已启用")).toBeTruthy();
  fireEvent.change(search, { target: { value: "p001" } });
  expect(products().getByText("示例产品")).toBeTruthy();
  fireEvent.change(search, { target: { value: "如何选购" } });
  expect(config.getByText("没有匹配的监测对象")).toBeTruthy();
  fireEvent.click(config.getByRole("radio", { name: /采集数据源/ }));
  expect(config.getByText("只读")).toBeTruthy();
  fireEvent.click(config.getAllByRole("button", { name: "关闭" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "工作台设置" }));
  const modal = within(screen.getByRole("dialog", { name: "工作台设置" }));
  expect(modal.queryByRole("combobox", { name: "业务观察时点" })).toBeNull();
  fireEvent.click(modal.getByText("演示工具"));
  expect(modal.getByRole("combobox", { name: "业务观察时点" }).textContent).toBe(
    "2026-10-11 09:00",
  );
  expect(await modal.findByText("0 项")).toBeTruthy();
  expect(modal.getByRole<HTMLButtonElement>("button", { name: "数据导入" }).disabled).toBe(false);
  expect(modal.queryByRole("switch")).toBeNull();
  expect(location.search).toBe("");
});

test.each(["/", "/tasks"])("empty state on %s retains the page and import entry", async (path) => {
  history.replaceState(null, "", path);
  vi.stubGlobal("fetch", async () =>
    Response.json({
      hasData: false,
      revision: 1,
      moments: [],
      assets: [],
      sources: [],
      dates: [],
      rows: [],
    }),
  );
  render(
    <Workbench>
      <LoadedContent>页面内容</LoadedContent>
    </Workbench>,
  );
  expect(await screen.findByText("页面内容")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "数据导入" })).toBeNull();
  if (path === "/tasks") {
    expect(screen.getByRole("button", { name: "运行巡检" })).toBeTruthy();
  }
  const filters = within(screen.getByRole("group", { name: "筛选范围" }));
  expect(filters.getByRole("combobox", { name: "选择平台" })).toBeTruthy();
  fireEvent.click(filters.getByRole("button", { name: "选择监测对象，全部监测对象" }));
  expect(screen.getByRole("searchbox")).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByText("暂无监测数据")).toBeNull();
  expect(screen.queryByText("请在工作台设置中导入数据或加载测试数据。")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "工作台设置" }));
  const settings = within(screen.getByRole("dialog", { name: "工作台设置" }));
  expect(settings.queryByRole("button", { name: "重置演示" })).toBeNull();
  expect(settings.queryByRole("combobox", { name: "业务观察时点" })).toBeNull();
  fireEvent.click(settings.getByRole("button", { name: "数据导入" }));
  const upload = within(screen.getByRole("dialog", { name: "数据导入" }));
  expect(upload.getByRole("button", { name: "查看当前配置" })).toBeTruthy();
});

test.each([
  ["/", "回答表现"],
  ["/tasks", "任务列表"],
])("%s keeps actual controls mounted through loading, failure and retry", async (path, section) => {
  history.replaceState(null, "", path);
  let reject!: (reason: Error) => void;
  vi.stubGlobal(
    "fetch",
    () =>
      new Promise<Response>((_resolve, fail) => {
        reject = fail;
      }),
  );
  render(<Workbench>{path === "/" ? <DashboardPage /> : <TaskMonitorPage />}</Workbench>);
  const heading = screen.getByRole("heading", { name: section });
  expect(screen.getByText("正在读取工作台数据…")).toBeTruthy();
  expect(screen.getByText("数据截至 —")).toBeTruthy();
  const refresh = screen.getByRole("button", { name: "刷新工作台" });
  expect(refresh.getAttribute("aria-busy")).toBe("true");
  expect(screen.getByRole("group", { name: "筛选范围" })).toBeTruthy();
  if (path === "/") fireEvent.click(screen.getByRole("button", { name: "更多指标" }));
  else
    fireEvent.change(screen.getByRole("searchbox", { name: "搜索任务" }), {
      target: { value: "保留条件" },
    });
  await act(async () => reject(new Error("unavailable")));
  expect(refresh.getAttribute("aria-busy")).toBe("false");
  expect(refresh.parentElement?.contains(screen.getByRole("alert"))).toBe(true);
  expect(screen.getByRole("alert").textContent).toContain("无法读取工作台");
  expect(screen.getByRole("heading", { name: section })).toBe(heading);
  expect(
    screen.queryByText(/暂无提问数据|暂无趋势数据|当前范围暂无任务|没有符合条件的任务/),
  ).toBeNull();
  vi.stubGlobal("fetch", async () => Response.json({ ...empty, intents: [] }));
  fireEvent.click(screen.getByRole("button", { name: "刷新状态" }));
  if (path === "/") {
    await screen.findByText("暂无趋势数据");
    expect(screen.getByRole("button", { name: "收起指标" })).toBeTruthy();
  } else {
    await screen.findByText("没有符合条件的任务");
    expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "搜索任务" }).value).toBe(
      "保留条件",
    );
  }
  expect(screen.getByRole("heading", { name: section })).toBe(heading);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("demo preview shows totals and skipped identifiers without confirming the import", async () => {
  const fetch = vi.fn(async (url: string) =>
    Response.json(
      url.endsWith("?preview")
        ? {
            revision: 1,
            digest: "sample",
            added: 1,
            planned: 2,
            from: "2026-10-10",
            to: "2026-10-11",
            counts: [{ section: "assets", total: 2, added: 1 }],
            skipped: [{ section: "assets", key: "B001", reason: "重复记录" }],
          }
        : {
            hasData: false,
            revision: 1,
            moments: [],
            assets: [],
            sources: [],
            dates: [],
            rows: [],
          },
    ),
  );
  vi.stubGlobal("fetch", fetch);
  render(
    <Workbench>
      <LoadedContent>页面内容</LoadedContent>
    </Workbench>,
  );
  expect(await screen.findByText("页面内容")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "工作台设置" }));
  fireEvent.click(screen.getByRole("button", { name: "加载测试数据" }));
  const modal = within(screen.getByRole("dialog", { name: "加载测试数据" }));
  expect(await modal.findByRole("row", { name: /监测对象 2 1 1/ })).toBeTruthy();
  fireEvent.click(modal.getByText(/查看跳过明细/));
  expect(modal.getByRole("row", { name: /监测对象 B001 重复记录/ })).toBeTruthy();
  expect(modal.getByRole("combobox", { name: "筛选跳过原因" }).textContent).toBe("全部跳过原因");
  expect(modal.getByRole("button", { name: "确认导入" }).hasAttribute("disabled")).toBe(false);
  fireEvent.click(modal.getByRole("button", { name: "取消" }));
  expect(fetch.mock.calls.some(([url]) => url.includes("?confirm"))).toBe(false);
});

const empty = {
  hasData: false,
  revision: 2,
  at: "2026-10-11T09:00",
  moments: ["2026-10-11T09:00", "2026-10-12T09:00"],
  assets: [],
  sources: [{ platform: "Gemini", enabled: true }],
  dates: [],
  rows: [],
};

test.each(["全局", "工作台设置"])(
  "a missing receipt can be released from %s with a fresh read and no replay",
  async (panel) => {
    const id = crypto.randomUUID();
    sessionStorage.setItem(
      "workbench.pending",
      JSON.stringify({ id, action: "import", origin: "/", at: empty.at }),
    );
    const fetch = vi.fn(async (url: string, options: RequestInit) => {
      expect(options.method ?? "GET").toBe("GET");
      return url === `/api/workbench?id=${id}`
        ? Response.json({ code: "NOT_FOUND" }, { status: 404 })
        : Response.json(empty);
    });
    vi.stubGlobal("fetch", fetch);
    render(
      <Workbench>
        <LoadedContent>页面内容</LoadedContent>
      </Workbench>,
    );
    const stop = { name: "结束跟踪并刷新" };
    await screen.findByRole("button", stop);
    if (panel === "工作台设置") {
      fireEvent.click(screen.getByRole("button", { name: panel }));
      expect(screen.getByRole<HTMLButtonElement>("button", { name: "数据导入" }).disabled).toBe(
        true,
      );
    }
    const scope = panel === "全局" ? screen : within(screen.getByRole("dialog", { name: panel }));
    expect(scope.getByText(/不会取消操作.*避免重复提交/)).toBeTruthy();
    expect(sessionStorage.getItem("workbench.pending")).toContain(id);
    fireEvent.click(scope.getByRole("button", stop));
    expect(await screen.findByText(/已结束跟踪，原操作未取消/)).toBeTruthy();
    expect(screen.queryByRole("button", stop)).toBeNull();
    expect(sessionStorage.getItem("workbench.pending")).toBeNull();
    expect(fetch.mock.calls.filter(([url]) => url.includes("?asset="))).toHaveLength(2);
    expect(fetch.mock.calls.filter(([url]) => url.includes("?id="))).toHaveLength(1);
  },
);

test("settings use available times even without tasks", async () => {
  vi.stubGlobal("fetch", async () => Response.json(empty));
  render(
    <Workbench>
      <LoadedContent>页面内容</LoadedContent>
    </Workbench>,
  );
  await screen.findByText("页面内容");
  fireEvent.click(screen.getByRole("button", { name: "工作台设置" }));
  const settings = within(screen.getByRole("dialog", { name: "工作台设置" }));
  fireEvent.click(settings.getByText("演示工具"));
  expect(settings.getByRole("combobox", { name: "业务观察时点" }).textContent).toBe(
    "2026-10-11 09:00",
  );
  expect(settings.queryByRole("button", { name: "重置演示" })).toBeNull();
});

test("closing settings discards an uncommitted historical selection", async () => {
  const commands: unknown[] = [];
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
    if (options.method === "POST") commands.push(options.body);
    return Response.json({ ...empty, moments: ["2026-10-10T12:00", empty.at] });
  });
  render(
    <Workbench>
      <LoadedContent>页面内容</LoadedContent>
    </Workbench>,
  );
  await screen.findByText("页面内容");
  fireEvent.click(screen.getByRole("button", { name: "工作台设置" }));
  fireEvent.click(screen.getByText("演示工具"));
  fireEvent.click(screen.getByRole("combobox", { name: "业务观察时点" }));
  fireEvent.click((await screen.findAllByRole("option"))[0]);
  expect(screen.getByRole("button", { name: "回看此时点" })).toBeTruthy();
  fireEvent.click(screen.getByText("演示工具"));
  fireEvent.click(screen.getByRole("button", { name: "完成" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(commands).toEqual([]);
});

test("settings distinguish inspections in the same minute and submit the full timestamp", async () => {
  const selected = "2026-10-11T09:00:28.123400";
  const moments = ["2026-10-11T09:00:00", "2026-10-11T09:00:28", selected];
  const commands: unknown[] = [];
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
    if (options.method === "POST") {
      commands.push(JSON.parse(String(options.body)));
      return Response.json({ success: true, message: "时点已切换", scanId: "" });
    }
    return Response.json({ ...empty, moments });
  });
  render(
    <Workbench>
      <LoadedContent>页面内容</LoadedContent>
    </Workbench>,
  );
  await screen.findByText("页面内容");
  fireEvent.click(screen.getByRole("button", { name: "工作台设置" }));
  fireEvent.click(screen.getByText("演示工具"));
  const picker = screen.getByRole("combobox", { name: "业务观察时点" });
  expect(screen.getByText(/T\+1 04:00 开始排队（Mock），12:00 首次巡检/)).toBeTruthy();
  expect(screen.getByText("T+2 09:00 交付前巡检")).toBeTruthy();
  expect(picker.textContent).toBe("2026-10-11 09:00");
  fireEvent.click(picker);
  const options = await screen.findAllByRole("option");
  expect(options.map((option) => option.textContent)).toEqual([
    "2026-10-11 09:00",
    "2026-10-11 09:00:28",
    "2026-10-11 09:00:28.1234",
  ]);
  fireEvent.click(options[2]);
  expect(picker.textContent).toBe("2026-10-11 09:00:28.1234");
  expect(commands).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "推进演示" }));
  await screen.findByText("时点已切换");
  expect(commands).toEqual([expect.objectContaining({ action: "time", at: selected })]);
});

test.each([false, true])(
  "inspection submits the full scope even without task rows (hasData=%s)",
  async (hasData) => {
    history.replaceState(null, "", "/tasks?platform=Gemini&scanId=old&panel=diff");
    const receipt = hasData
      ? { success: true, message: "巡检完成", scanId: "new" }
      : { success: true, message: "当前时点暂无可巡检数据", scanId: "" };
    const commands: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
      if (options.method === "POST") {
        commands.push(JSON.parse(String(options.body)));
        return Response.json(receipt);
      }
      return Response.json({ ...empty, hasData });
    });
    render(
      <Workbench>
        <LoadedContent>页面内容</LoadedContent>
      </Workbench>,
    );
    await screen.findByText("页面内容");
    fireEvent.click(screen.getByRole("button", { name: "运行巡检" }));
    expect(await screen.findByText(receipt.message)).toBeTruthy();
    expect(commands).toEqual([
      expect.objectContaining({ action: "inspect", platform: "", revision: 2 }),
    ]);
    expect(location.pathname + location.search).toBe(
      hasData ? "/tasks?platform=Gemini&scanId=new" : "/tasks?platform=Gemini",
    );
  },
);

function VisibleData() {
  const { snapshot } = useWorkbench();
  return snapshot.hasData ? <span>旧数据</span> : null;
}

class Channel {
  static current: Channel;
  onmessage?: (event: { data: string }) => void;
  postMessage = vi.fn();
  close = vi.fn();
  constructor() {
    Channel.current = this;
  }
}

test.each(["same tab", "another tab"])(
  "import from %s keeps the page and filters but drops the stale inspection",
  async (origin) => {
    history.replaceState(null, "", "/tasks?platform=Gemini&scanId=old&tab=recovery");
    vi.stubGlobal("BroadcastChannel", Channel);
    const id = crypto.randomUUID();
    if (origin === "same tab") {
      sessionStorage.setItem(
        "workbench.pending",
        JSON.stringify({
          id,
          action: "import",
          origin: location.pathname + location.search,
          at: empty.at,
        }),
      );
    }
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(
        url.endsWith(`?id=${id}`) ? { success: true, message: "导入完成", scanId: "" } : empty,
      ),
    );
    render(
      <Workbench>
        <LoadedContent>页面内容</LoadedContent>
      </Workbench>,
    );
    if (origin === "same tab") await screen.findByText("导入完成");
    else {
      await screen.findByText("页面内容");
      act(() => Channel.current.onmessage?.({ data: "import" }));
    }
    expect(location.pathname + location.search).toBe("/tasks?platform=Gemini&tab=recovery");
  },
);

test("an import that invalidates the current platform leaves a scope reset and hides stale data", async () => {
  history.replaceState(null, "", "/tasks?platform=Gemini");
  vi.stubGlobal("BroadcastChannel", Channel);
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ...empty, hasData: true }))
    .mockResolvedValueOnce(new Response(null, { status: 400 }));
  vi.stubGlobal("fetch", fetch);
  render(
    <Workbench>
      <VisibleData />
    </Workbench>,
  );
  await screen.findByText("旧数据");
  act(() => Channel.current.onmessage?.({ data: "import" }));
  const reset = await screen.findByRole("button", { name: "重置筛选" });
  expect(screen.queryByText("旧数据")).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "运行巡检" }).disabled).toBe(true);
  fireEvent.click(reset);
  expect(location.pathname + location.search).toBe("/tasks");
});
