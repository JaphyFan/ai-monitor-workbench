import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { ImportPreview, Receipt, Snapshot } from "../src/features/workbench/model";

test("desktop widths keep the full brand and all four entries together at the top", async ({
  page,
}) => {
  await page.goto("/");
  const sidebar = page.getByRole("complementary");
  const brand = sidebar.getByText("AI 监测工作台");
  const nav = sidebar.getByRole("navigation");
  const entries = nav.locator('a[role="menuitem"], button');
  await expect(entries).toHaveText(["监测总览", "任务监测", "监测配置", "工作台设置"]);

  for (const [width, rail] of [
    [861, 200],
    [1100, 200],
    [1101, 208],
    [1439, 208],
    [1440, 216],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(sidebar).toHaveCSS("width", `${rail}px`);
    await expect(brand).toBeVisible();
    expect(await brand.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const rows = await entries.evaluateAll((items) =>
      items.map((item) => {
        const { top, height, left } = item.getBoundingClientRect();
        return { top, height, left, color: getComputedStyle(item).color };
      }),
    );
    expect(rows.map((row) => row.top)).toEqual([88, 136, 205, 253]);
    expect(rows.every((row) => row.height >= 44 && row.left === rows[0].left)).toBe(true);
    expect(rows[0].color).not.toBe(rows[1].color);
    expect(rows[2].color).toBe(rows[1].color);
    expect(rows[3].color).toBe(rows[1].color);
  }
  expect((await new AxeBuilder({ page }).include("aside").analyze()).violations).toEqual([]);
});

test("sidebar shortcut respects modal focus and mobile navigation keeps the desktop preference", async ({
  page,
}) => {
  await page.goto("/");
  const sidebar = page.getByRole("complementary");
  await sidebar.getByRole("button", { name: "监测配置" }).click();
  await page.keyboard.press("Control+b");
  await page.keyboard.press("Escape");
  await expect(sidebar).toHaveAttribute("data-state", "expanded");
  await page.keyboard.press("Control+b");
  await expect(sidebar).toHaveAttribute("data-collapsible", "icon");
  for (const width of [390, 860, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(sidebar).toHaveCount(0);
    await page.keyboard.press("Control+b");
    const menu = page.getByRole("dialog", { name: "AI 监测工作台" });
    await expect(menu).toBeVisible();
    await page.keyboard.press("Control+b");
    await expect(menu).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
  }
});

test("keyboard hints follow the focused item when the sidebar scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 861, height: 260 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "工作台" });
  await expect(nav.getByRole("button", { name: "监测配置" })).toBeEnabled();
  await page.getByRole("button", { name: "收起侧边栏" }).press("Enter");
  await expect(page.getByRole("complementary")).toHaveCSS("width", "64px");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  const item = nav.getByRole("button", { name: "工作台设置" });
  const hint = page.getByRole("tooltip", { name: "工作台设置" });
  await expect(item).toBeFocused();
  await expect(hint).toBeInViewport({ ratio: 1 });
  const row = await item.boundingBox();
  const label = await hint.boundingBox();
  if (!row || !label) throw new Error("Missing focused item or its hint");
  expect(Math.abs(row.y + row.height / 2 - (label.y + label.height / 2))).toBeLessThan(2);
});

test("desktop toggle follows the right edge and remembers the layout", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const sidebar = page.getByRole("complementary");
  const collapse = sidebar.getByRole("button", { name: "收起侧边栏" });
  const expand = sidebar.getByRole("button", { name: "展开侧边栏" });
  await expect(sidebar.getByRole("button", { name: "监测配置" })).toBeEnabled();
  const initial = await collapse.boundingBox();
  expect(initial?.x).toBeGreaterThan(160);
  await collapse.click();
  await expect(sidebar).toHaveCSS("transition-property", "width");
  await expect(sidebar).toHaveCSS("width", "64px");
  expect(await expand.boundingBox()).toMatchObject({ x: 12, y: initial?.y, width: 40, height: 40 });

  // Inspect the server HTML before hydration, then delay the page snapshot.
  const scripts = Promise.withResolvers<void>();
  const snapshot = Promise.withResolvers<void>();
  await page.route("**/_next/static/**/*.js", async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await page.route(
    "**/api/workbench?asset=*",
    async (route) => {
      await snapshot.promise;
      await route.fallback();
    },
    { times: 1 },
  );
  await page.reload({ waitUntil: "commit" });
  const settings = sidebar.getByRole("button", { name: "工作台设置" });
  const entry = sidebar.getByRole("button", { name: "监测配置" });
  try {
    await expect(sidebar).toHaveCSS("width", "64px");
    await expect(entry).toBeEnabled();
    const appearance = () =>
      entry.evaluate((button) => {
        const style = getComputedStyle(button);
        return [style.color, style.opacity, style.backgroundColor];
      });
    await expect(page.getByRole("group", { name: "筛选范围" })).toBeVisible();
    await expect(page.locator(".scoreBand .score")).toHaveCount(3);
    await expect(page.getByRole("img", { name: "业务日提及率和推荐标记率" })).toBeVisible();
    await expect(page.getByRole("button", { name: "查看全部 — 条" })).toBeVisible();
    const initialStyle = await appearance();
    const position = await settings.boundingBox();
    scripts.resolve();
    await expect(expand).toBeVisible();
    await expect(entry).toBeEnabled();
    expect(await settings.boundingBox()).toEqual(position);
    expect(await appearance()).toEqual(initialStyle);
    await expect(page.getByText("数据截至 —")).toBeVisible();
    await expect(page.getByRole("button", { name: "刷新工作台" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await entry.click();
    const dialog = page.getByRole("dialog", { name: "监测配置" });
    await expect(dialog.getByText("只读")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.mouse.move(400, 40);
    // Finish the hover transition before checking that data loading leaves the rail unchanged.
    await expect.poll(appearance).toEqual(initialStyle);
    snapshot.resolve();
    await expect(page.getByText("正在读取工作台数据…")).toHaveCount(0);
    await expect(entry).toBeEnabled();
    expect(await settings.boundingBox()).toEqual(position);
    expect(await appearance()).toEqual(initialStyle);
  } finally {
    scripts.resolve();
    snapshot.resolve();
  }
  await expect(sidebar).toHaveCSS("width", "64px");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expand.click();
  await expect(sidebar).toHaveCSS("transition-duration", "0s");
  await expect(sidebar).toHaveCSS("width", "216px");
  expect(await collapse.boundingBox()).toEqual(initial);
  await page.reload();
  await expect(sidebar.getByRole("button", { name: "监测配置" })).toBeEnabled();
  await expect(collapse).toBeVisible();
});

test("collapsed navigation shows names on hover and keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "工作台" });
  await expect(nav.getByRole("button", { name: "监测配置" })).toBeEnabled();
  await page.getByRole("button", { name: "收起侧边栏" }).press("Enter");
  await expect(page.getByRole("complementary")).toHaveCSS("width", "64px");
  for (const name of ["监测总览", "任务监测", "监测配置", "工作台设置"]) {
    const item = nav.getByLabel(name, { exact: true });
    const label = page.getByRole("tooltip", { name, exact: true });
    await expect(item).toBeInViewport();
    await expect(label).toBeHidden();
    await item.hover();
    await expect(label).toBeInViewport();
    expect((await label.boundingBox())?.x).toBeGreaterThan(64);
    await page.mouse.move(300, 40);
    await expect(label).toBeHidden();
  }
  await page.keyboard.press("Tab");
  await expect(nav.getByRole("menuitem", { name: "监测总览" })).toBeFocused();
  await expect(page.getByRole("tooltip", { name: "监测总览" })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(nav.getByRole("menuitem", { name: "任务监测" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(nav.getByRole("menuitem", { name: "监测总览" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tooltip", { name: "监测总览" })).toBeHidden();
  await expect(page.getByRole("tooltip", { name: "任务监测" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/tasks");
  await expect(nav.getByRole("menuitem", { name: "任务监测" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("button", { name: "展开侧边栏" })).toBeVisible();
  expect((await new AxeBuilder({ page }).include("aside").analyze()).violations).toEqual([]);
});

test.describe("touch navigation", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("focuses the current page and only dismisses the menu on backdrop tap", async ({ page }) => {
    await page.goto("/tasks");
    const trigger = page.getByRole("button", { name: "打开侧边栏" });
    const menu = page.getByRole("dialog", { name: "AI 监测工作台" });
    await trigger.tap();
    await expect(menu.getByRole("menuitem", { name: "任务监测" })).toBeFocused();
    await expect(menu.getByText("监测总览")).toBeVisible();
    await page.touchscreen.tap(370, 100);
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.tap();
    await menu.getByRole("button", { name: "监测配置" }).tap();
    const config = page.getByRole("dialog", { name: "监测配置" });
    await expect(config).toBeVisible();
    await page.touchscreen.tap(370, 10);
    await expect(config).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });

  test("returns focus to the current link when resizing to desktop", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "打开侧边栏" }).tap();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.setViewportSize({ width: 861, height: 540 });
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByRole("menuitem", { name: "监测总览", exact: true })).toBeFocused();
  });
});

test("empty workspace keeps both pages interactive across viewport sizes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  // The import scenario writes to the same isolated stack in another worker.
  await page.route("**/api/workbench*", (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      expect(request.postDataJSON()).toMatchObject({
        action: "inspect",
        analysisMode: "none",
        revision: 0,
      });
      return route.fulfill({
        json: { success: true, message: "当前时点暂无可巡检数据", scanId: "" },
      });
    }
    return route.fulfill({
      json: {
        hasData: false,
        revision: 0,
        busy: false,
        at: "2026-10-11T09:00",
        rows: [],
        assets: [],
        intents: [],
        sources: [],
        dates: [],
        moments: [],
      },
    });
  });
  await page.goto("/");
  const main = page.getByRole("main");
  for (const name of ["监测总览", "任务监测"]) {
    if (name === "任务监测") await page.getByRole("menuitem", { name }).click();
    await expect(main.getByText(name, { exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: "数据导入" })).toHaveCount(0);
    await main.getByRole("button", { name: "全部业务日" }).click();
    const range = page.getByRole("dialog", { name: "业务日期范围" });
    await expect(range).toBeVisible();
    await expect(range.getByRole("grid")).toHaveCount(2);
    await expect(range.locator(".semi-datepicker-month-grid")).toHaveCSS("display", "flex");
    await expect(range.getByLabel("开始日期")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    if (name === "任务监测") {
      await main.getByRole("button", { name: "运行巡检" }).click();
      await expect(main.getByText(/当前时点暂无可巡检数据/)).toBeVisible();
      await main.getByRole("button", { name: "关闭提示" }).click();
    }
    for (const width of [390, 861, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(
        main.getByText(name === "监测总览" ? "暂无趋势数据" : "当前范围暂无任务", { exact: true }),
      ).toBeVisible();
      if (width === 390) {
        await main.getByRole("button", { name: "全部业务日" }).click();
        await expect(range.getByRole("button", { name: "应用范围" })).toBeInViewport();
        await expect(range.locator(".rangePanel")).toBeInViewport({ ratio: 0.99 });
        await range.getByRole("button", { name: "取消" }).click();
      }
      if (name === "任务监测" && width >= 1280) {
        const lines = await main
          .locator(".stages b")
          .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top));
        expect(new Set(lines).size).toBe(1);
        const tools = main.locator(".listTools");
        await expect(tools).toBeVisible();
        expect(await tools.evaluate((element) => element.clientHeight)).toBeLessThan(50);
      }
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
  }
  await page.getByRole("button", { name: "工作台设置" }).click();
  const settings = page.getByRole("dialog", { name: "工作台设置" });
  await settings.getByRole("button", { name: "数据导入" }).click();
  await expect(page.getByRole("dialog", { name: "数据导入" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "工作台设置" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("task settings reopen an active import without a second confirmation", async ({ page }) => {
  const finish = Promise.withResolvers<void>();
  let confirmations = 0;
  // The parallel workbench scenario changes the real workspace revision during this preview.
  const snapshot: Snapshot = {
    hasData: false,
    busy: false,
    revision: 7,
    planned: 0,
    attempts: 0,
    captures: 0,
    analyses: 0,
    reports: 0,
    fixtures: 0,
    at: "2026-10-12T09:00",
    moments: [],
    dates: [],
    sources: [],
    assets: [],
    intents: [],
    rows: [],
    scan: null,
  };
  await page.route(
    (url) => url.pathname === "/api/workbench" && url.searchParams.has("asset"),
    (route) => route.fulfill({ json: snapshot }),
  );
  await page.route("**/api/workbench?preview", (route) =>
    route.fulfill({
      json: {
        revision: snapshot.revision,
        digest: "sample",
        error: "",
        added: 1,
        planned: 1,
        from: "2026-10-10",
        to: "2026-10-10",
        counts: [{ section: "assets", total: 1, added: 1 }],
        skipped: [],
      } satisfies ImportPreview,
    }),
  );
  await page.route("**/api/workbench?confirm", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      command: { action: "import", analysisMode: "none", revision: snapshot.revision },
      digest: "sample",
    });
    confirmations++;
    await finish.promise;
    await route.fulfill({
      json: { success: true, message: "已合并记录", scanId: "" } satisfies Receipt,
    });
  });
  await page.goto("/tasks");
  const openImport = async () => {
    await page.getByRole("button", { name: "工作台设置" }).click();
    const settings = page.getByRole("dialog", { name: "工作台设置" });
    await settings.getByRole("button", { name: "数据导入" }).click();
  };
  await openImport();
  const modal = page.getByRole("dialog", { name: "数据导入" });
  await modal.locator('input[type="file"]').setInputFiles({
    name: "sample.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  const confirm = modal.getByRole("button", { name: "确认导入" });
  await confirm.click();
  try {
    await expect(modal).toContainText("关闭后导入会继续");
    await page.keyboard.press("Escape");
    await openImport();
    await expect(modal).toContainText("关闭后导入会继续");
    await expect(confirm).toHaveCount(0);
    await expect(modal.getByRole("button", { name: "选择文件" })).toHaveCount(0);
  } finally {
    finish.resolve();
  }
  await expect(modal).toContainText("已合并记录");
  expect(confirmations).toBe(1);
});

test("an unavailable Live reparse refreshes configuration without resending on a narrow screen", async ({
  page,
}) => {
  const row = {
    key: "B|Gemini|2026-10-10",
    asset: "B",
    platform: "Gemini",
    day: "2026-10-10",
    state: "analysis_failed",
    problem: "分析失败",
    attempts: 1,
    warnings: [],
    action: "parse",
    capture: "C1",
    version: 0,
  };
  let writes = 0;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/workbench*", (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      writes++;
      expect(req.postDataJSON()).toMatchObject({
        action: "parse",
        analysisMode: "live",
        task: row.key,
        capture: "C1",
      });
      return route.fulfill({ status: 403, json: { code: "LIVE_NOT_ALLOWED" } });
    }
    if (new URL(req.url()).searchParams.has("task")) {
      return route.fulfill({
        json: {
          row,
          captures: [
            {
              capture_id: "C1",
              captured_at: "2026-10-10T09:00",
              raw_answer: "示例".repeat(256),
              payload_valid: true,
            },
          ],
          versions: [],
          attempts: [],
          invocations: [],
          liveOptions: [
            { captureId: "C1", allowed: !writes, reason: writes ? "模型配置已变化。" : "" },
          ],
        },
      });
    }
    return route.fulfill({
      json: {
        hasData: true,
        revision: 1,
        busy: false,
        at: "2026-10-12T09:00",
        moments: [],
        dates: [row.day],
        sources: [],
        assets: [],
        intents: [],
        rows: [row],
        scan: null,
      },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tasks");
  await page.locator("button.taskRow").click();
  const drawer = page.getByRole("dialog", { name: "任务详情" });
  const mode = drawer.getByLabel("解析模式");
  const parse = drawer.getByRole("button", { name: "重新解析" });
  await expect(mode).toContainText("Mock");
  await mode.click();
  await page.getByRole("option", { name: /Live/ }).click();
  await expect(drawer.getByText(/可能产生费用/)).toBeVisible();
  await expect(parse).toBeInViewport({ ratio: 1 });
  await parse.click();
  await expect(drawer.getByText(/Live 解析暂不可用/)).toBeVisible();
  await drawer.getByRole("button", { name: "查询操作状态" }).click();
  await expect(drawer.getByText(/模型配置已变化/)).toBeVisible();
  await expect(parse).toBeDisabled();
  expect(writes).toBe(1);
  expect(await drawer.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("read failures show one recovery action and never replace data with blank panels", async ({
  page,
}) => {
  let fail = true;
  const sample = {
    hasData: false,
    revision: 1,
    busy: false,
    at: "2026-10-12T09:00",
    dates: ["2026-10-10", "2026-10-11"],
    moments: [],
    sources: [{ platform: "Gemini", enabled: true }],
    assets: [],
    intents: [],
    rows: [],
    scan: null,
  };
  await page.route("**/api/workbench*", (route) =>
    fail ? route.fulfill({ status: 503 }) : route.fulfill({ json: sample }),
  );
  for (const path of ["/", "/tasks"]) {
    fail = true;
    await page.setViewportSize({ width: path === "/" ? 1280 : 390, height: 540 });
    await page.goto(path);
    const main = page.getByRole("main");
    const warning = main.getByRole("alert");
    await expect(warning).toContainText("无法读取工作台");
    await expect(main.getByRole("group", { name: "筛选范围" })).toBeVisible();
    await expect(main.locator(".readUnavailable").first()).toBeVisible();
    if (path === "/") await main.getByRole("button", { name: "更多指标" }).click();
    else await main.getByRole("searchbox", { name: "搜索任务" }).fill("保留内容");
    const bar = main.locator(".scopeBar");
    const initialHeight = await bar.evaluate((element) => element.clientHeight);
    const retry = main.getByRole("button", { name: "刷新状态" });
    await expect(retry).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (path === "/tasks") {
      await page.evaluate(() => window.scrollTo(0, 300));
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    }
    fail = false;
    if (path === "/") await retry.click();
    const section = main.getByRole("heading", { name: path === "/" ? "平台表现" : "任务列表" });
    await expect(section).toBeVisible();
    await expect(main.getByText(/数据截至 2026/)).toBeVisible({ timeout: 8000 });
    if (path === "/tasks") expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    if (path === "/") await expect(main.getByRole("button", { name: "收起指标" })).toBeVisible();
    else await expect(main.getByRole("searchbox", { name: "搜索任务" })).toHaveValue("保留内容");
    await expect(warning).toHaveCount(0);
    if (path === "/")
      expect(await bar.evaluate((element) => element.clientHeight)).toBe(initialHeight);
    fail = true;
    await main.getByRole("button", { name: "刷新工作台" }).click();
    await expect(warning).toContainText("当前显示上次读取的结果");
    if (path === "/")
      expect(await bar.evaluate((element) => element.clientHeight)).toBe(initialHeight);
    await expect(section).toBeVisible();
  }
});

test("business dates follow the simulated day and persist across both pages", async ({ page }) => {
  await page.route("**/api/workbench*", (route) =>
    route.fulfill({
      json: {
        hasData: false,
        revision: 0,
        busy: false,
        at: "2026-10-12T09:00",
        moments: [],
        dates: [],
        assets: [],
        intents: [],
        sources: [],
        rows: [],
      },
    }),
  );
  await page.goto("/");
  const main = page.getByRole("main");
  const button = (name: string) => main.getByRole("button", { name, exact: true });
  await button("全部业务日").click();
  const range = page.getByRole("dialog", { name: "业务日期范围" });
  await range.getByRole("button", { name: "近7天" }).click();
  await expect(range.getByLabel("开始日期")).toHaveValue("2026-10-06");
  await range.getByRole("button", { name: "应用范围" }).click();
  await expect(page).toHaveURL(/from=2026-10-06&to=2026-10-12/);
  await page.getByRole("menuitem", { name: "任务监测" }).click();
  await button("2026-10-06 至 2026-10-12").click();
  await range.getByRole("button", { name: "全部日期" }).click();
  await range.getByRole("gridcell", { name: "2026-10-10" }).click();
  await range.getByRole("gridcell", { name: "2026-10-11" }).click();
  await range.getByRole("button", { name: "应用范围" }).click();
  await expect(page).toHaveURL(/from=2026-10-10&to=2026-10-11/);
  await button("2026-10-10 至 2026-10-11").click();
  await range.getByRole("button", { name: "清空日期" }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await page.getByRole("menuitem", { name: "监测总览" }).click();
  await expect(main.getByRole("heading", { name: "监测总览" })).toBeVisible();
  await expect(button("全部业务日")).toBeVisible();
});

test("configured empty data, zero results and successful data share interactive views", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  const day = "2026-10-10";
  const row = {
    key: "B|Gemini|2026-10-10",
    asset: "B",
    brand: "B",
    platform: "Gemini",
    day,
    delivery: "按时交付",
    attempts: 1,
    effective: true,
    executed: true,
    collected: true,
    analyzed: true,
    mentioned: false,
    recommended: false,
    state: "completed",
    warnings: [],
    risks: [],
    domains: [],
    problem: "",
    past: false,
  };
  let hasData = false;
  let failScan = true;
  const run = {
    id: "8b363d6b-b2b2-4192-abc0-ec2fda8262ec",
    createdAt: "2026-10-12T01:01:00Z",
    manual: true,
    total: 2,
    time: "2026-10-12T09:00",
    missing: 0,
    differenceCount: 0,
  };
  const scan = {
    scope: "all",
    total: run.total,
    time: run.time,
    missing: run.missing,
    issues: [],
    duplicates: 0,
    evidence: 0,
    citations: 0,
    checked: 1,
    differences: [],
  };
  await page.route("**/api/workbench*", (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      expect(req.postDataJSON().action).toBe("inspect");
      return route.fulfill({
        json: failScan
          ? { success: false, message: "巡检失败，请重试", scanId: "" }
          : { success: true, message: "巡检完成", scanId: run.id },
      });
    }
    const params = new URL(req.url()).searchParams;
    const history = params.get("history");
    if (history !== null) {
      if (history) expect(history).toBe(run.id);
      return route.fulfill({ json: failScan ? [] : [{ ...run, scan: history ? scan : null }] });
    }
    // The dashboard shows a trend only when tasks span multiple business days.
    const rows =
      hasData && !params.get("platform")
        ? [row, { ...row, key: "B|Gemini|2026-10-11", day: "2026-10-11" }]
        : [];
    return route.fulfill({
      json: {
        hasData,
        revision: 1,
        busy: false,
        at: "2026-10-12T09:00",
        moments: [],
        dates: [day, "2026-10-11"],
        sources: [
          { platform: "Gemini", enabled: true },
          { platform: "ChatGPT", enabled: true },
        ],
        assets: [
          {
            asset_id: "B",
            asset_name: "示例品牌",
            brand_id: "B",
            active: true,
            official_domain: "example.test",
          },
        ],
        intents: [{ intent_id: "Q", asset_id: "B", question: "如何选择合适的产品？".repeat(8) }],
        rows,
        scan: params.get("scanId") === run.id ? scan : null,
      },
    });
  });
  await page.goto("/");
  const main = page.getByRole("main");
  const button = (name: string) => main.getByRole("button", { name, exact: true });
  await expect(main.getByText("暂无平台数据")).toBeVisible();
  await expect(main.getByText("暂无趋势数据")).toBeVisible();
  await expect(button("筛选平台 ChatGPT")).toHaveCount(0);
  await expect(main.locator(".trend")).not.toContainText("10-10");
  await expect(main.locator(".trend circle")).toHaveCount(0);
  await button("查看全部 — 条").click();
  await expect(page.getByRole("dialog")).toContainText("共 — 个提问");
  await page.keyboard.press("Escape");
  await button("更多指标").click();
  await main.locator("button.score").filter({ hasText: "分析引用覆盖率" }).click();
  await expect(page.getByRole("dialog")).toContainText("暂无引用域名");
  await page.keyboard.press("Escape");
  hasData = true;
  await button("刷新工作台").click();
  await expect(button("筛选平台 ChatGPT")).toBeVisible();
  await expect(main.locator(".trend")).toContainText("10-10");
  await expect(main.locator(".trend")).toContainText("10-11");
  await expect(main.locator(".trend circle")).toHaveCount(4);
  await button("筛选平台 ChatGPT").click();
  await expect(main.getByText("筛选范围内无任务")).toBeVisible();
  await expect(button("查看全部 0 条")).toBeVisible();
  await button("重置").click();
  await expect(button("查看全部 1 条")).toBeVisible();
  await expect(main.locator(".score").first()).toContainText("0%");
  const guide = page.getByRole("dialog", { name: "指标说明" });
  await button("指标说明").click();
  await expect(guide).toContainText("提及目标的有效回答数 ÷ 全部有效回答数");
  await expect(guide).toContainText("T+2 09:00");
  await expect(guide).not.toContainText(/\d+\s*\/\s*\d+|\d+\s*[项条]|\d+\.\d+%/);
  await page.keyboard.press("Escape");
  await page.getByRole("menuitem", { name: "任务监测" }).click();
  await expect(main.locator("button.taskRow")).toHaveCount(2);
  await expect(button("数据导入")).toHaveCount(0);
  await button("运行巡检").click();
  await expect(main.getByText("本次巡检失败")).toBeVisible();
  const history = page.getByRole("dialog", { name: "巡检执行历史" });
  await button("历史记录").click();
  await expect(history).toContainText("暂无已完成的巡检记录");
  await page.keyboard.press("Escape");
  failScan = false;
  await button("运行巡检").click();
  await expect(main.getByText("已巡检 2 项")).toBeVisible();
  await button("报表差异 0 组").click();
  await expect(main.getByText("报表与明细一致。")).toBeVisible();
  await main.getByRole("searchbox", { name: "搜索任务" }).fill("未命中");
  await button("清空搜索").click();
  await expect(main.locator("button.taskRow")).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await button("历史记录").click();
  const inspectRun = history.getByRole("button", { name: "查看明细" });
  await expect(inspectRun).toBeInViewport();
  await inspectRun.click();
  await expect(history).toContainText("本次巡检未发现任务问题或告警。");
  await history.getByRole("button", { name: "返回执行列表" }).click();
  await expect(inspectRun).toBeVisible();
  await expect(history.getByRole("button", { name: "关闭" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(history).toHaveCount(0);
  await expect(button("历史记录")).toBeFocused();
  await button("指标说明").click();
  await expect(guide).toContainText("有效完成任务数 ÷ 应有任务数");
  await expect(guide).toContainText("T+2 09:00");
  await expect(guide).not.toContainText(/\d+\s*\/\s*\d+|\d+\s*[项条]|\d+\.\d+%/);
  await page.keyboard.press("Escape");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});

test("task feedback stays in the drawer without moving the answer", async ({ page }) => {
  let busy = true;
  await page.route("**/api/workbench*", (route) => {
    const row = {
      key: "B|Gemini|2026-10-10",
      asset: "B",
      platform: "Gemini",
      day: "2026-10-10",
      state: busy ? "parsing" : "completed",
      busy,
      attempts: 2,
      warnings: [],
      action: "parse",
      capture: "C1",
      version: busy ? 1 : 2,
      effective: true,
      mentioned: true,
    };
    if (new URL(route.request().url()).searchParams.has("task")) {
      return route.fulfill({
        json: {
          row,
          captures: [
            {
              capture_id: "C1",
              captured_at: "2026-10-10T09:00",
              raw_answer: "示例".repeat(512),
              payload_valid: true,
            },
          ],
          versions: Array.from({ length: row.version }, (_, index) => ({
            problem: "",
            value: {
              result_version: index + 1,
              capture_id: row.capture,
              model_mode: "mock",
              analyzed_at: "2026-10-12T09:00",
              brand_mentioned: true,
              recommended: false,
              summary: "提及示例",
              evidence_text: "示例",
              citation_urls: [],
              risk_flags: [],
            },
          })),
          attempts: [
            {
              attempt_id: "A2",
              attempt_code: "ATT-0001-02",
              action: "parse",
              state: row.state,
              queued_at: "2026-10-12T09:00",
              before_state: "有效完成",
            },
          ],
          invocations: [],
          liveOptions: [],
        },
      });
    }
    return route.fulfill({
      json: {
        hasData: true,
        revision: row.version,
        busy,
        at: "2026-10-12T09:00",
        moments: [],
        dates: [row.day],
        sources: [],
        assets: [],
        intents: [],
        rows: [row],
        scan: null,
      },
    });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/tasks");
  await page.locator("button.taskRow").click();
  const drawer = page.getByRole("dialog", { name: "任务详情" });
  await expect(drawer.getByLabel("处理进度")).toBeInViewport({ ratio: 1 });
  busy = false;
  const notice = drawer.locator(".notice");
  await expect(notice).toHaveText(/复核成功，V2 已生效/);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(notice).toBeInViewport({ ratio: 1 });
    const bounds = await drawer.boundingBox();
    const box = await notice.boundingBox();
    if (!bounds || !box) throw new Error("Missing task feedback");
    expect(Math.abs(box.x + box.width / 2 - bounds.x - bounds.width / 2)).toBeLessThan(2);
    expect(box.y - bounds.y).toBeLessThan(100);
  }
  const answer = drawer.getByText("回答与分析");
  const before = await answer.boundingBox();
  await notice.getByRole("button", { name: "关闭提示" }).click();
  await expect(notice).toBeHidden();
  expect(await answer.boundingBox()).toEqual(before);
});
