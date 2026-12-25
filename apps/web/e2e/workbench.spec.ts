import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Snapshot } from "../src/features/workbench/model";

test("offline import, inclusive dates, inspection, evidence and recovery", async ({
  page,
  baseURL,
}) => {
  test.skip(process.env.MONITOR_ISOLATED !== "1", "Writes require the isolated smoke stack");
  expect(baseURL).toMatch(/^http:\/\/(?:127\.0\.0\.1|localhost):[0-9]+$/);
  test.setTimeout(210_000);
  await page.setViewportSize({ width: 1440, height: 960 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error" && msg.type() !== "warning") return;
    // This test intentionally fails one date-range read below.
    if (msg.text().includes("503") && msg.location().url.includes("from=2026-10-11")) return;
    errors.push(msg.text());
  });
  const button = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  const menuItem = (name: string) => page.getByRole("menuitem", { name, exact: true });
  const link = (name: string | RegExp) =>
    page.getByRole("link", { name, exact: typeof name === "string" });
  const capturePage = async (name: string) => {
    await expect(page.locator("nextjs-portal")).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath(`${name}.png`), animations: "disabled" });
    const overflows = await page.evaluate(() => {
      if (document.documentElement.scrollWidth <= window.innerWidth) return [];
      return Array.from(document.querySelectorAll("main *"))
        .filter((el) => el.getBoundingClientRect().right > window.innerWidth)
        .map((el) => [el.tagName, el.className, Math.round(el.getBoundingClientRect().right)])
        .slice(0, 8);
    });
    expect.soft(overflows, name).toEqual([]);
  };
  const expectCount = async (n: number) => {
    await expect(button(new RegExp(`^全部\\s*${n}$`))).toBeVisible();
  };
  await page.goto("/");
  const rejected = await page.request.post("/api/workbench", {
    headers: { Origin: "https://example.invalid" },
    data: {},
  });
  expect(rejected.status()).toBe(403);
  await expect(page.getByRole("heading", { name: "监测总览" })).toBeVisible();
  await expect(page.locator(".scoreBand")).toBeVisible();
  await expect(page.getByText("暂无监测数据")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "回答表现" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "任务交付" })).toBeVisible();
  await menuItem("任务监测").click();
  await expect(page.getByRole("heading", { name: "任务列表" })).toBeVisible();
  await expect(page.getByText("暂无监测数据")).toHaveCount(0);
  await button("运行巡检").click();
  await expect(page.getByText("当前时点暂无可巡检数据")).toBeVisible();
  await button("关闭提示").click();
  await button("工作台设置").click();
  await expect(button("重置演示")).toHaveCount(0);
  await expect(page.getByLabel("业务观察时点")).toHaveCount(0);
  await button("加载测试数据").click();
  await expect(page.getByRole("dialog").getByText("导入预览")).toBeVisible();
  await page.keyboard.press("Escape");
  const seed = "../../docs/source/AI全栈笔试_模拟数据包/seed_all.json";
  const pickerInput = page.locator('input[type="file"]');
  await button("工作台设置").click();
  await button("数据导入").click();
  const modal = page.getByRole("dialog", { name: "数据导入" });
  await expect(modal.locator("table")).toHaveCount(0);
  await expect(button("确认导入")).toBeDisabled();
  await expect(button("加载测试数据")).toHaveCount(0);
  await capturePage("import-empty");
  await pickerInput.setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("{"),
  });
  await expect(modal.getByRole("alert")).toContainText("JSON");
  await expect(button("确认导入")).toHaveCount(0);
  await pickerInput.setInputFiles(seed);
  await expect(modal.getByText("导入预览")).toBeVisible();
  await expect(modal).toContainText("2026-10-10 至 2026-10-13");
  await expect(button("确认导入")).toBeEnabled();
  expect(await (await page.request.get("/api/workbench")).json()).toMatchObject({
    hasData: false,
    rows: [],
  });
  await capturePage("import-preview");
  await button("确认导入").click();
  await expect(modal).toContainText("跳过 0 条");
  await button("完成").click();
  await expect(modal).toHaveCount(0);
  await expectCount(144);
  await expect(page).toHaveURL(/\/tasks/);
  await menuItem("监测总览").click();
  await expect(page.getByRole("heading", { name: "监测总览" })).toBeVisible();
  await expect(page).toHaveTitle(/监测总览/);
  await button("关闭提示").click();
  await expect(link(/^应有任务\s*144$/)).toBeVisible();
  await expect(page.getByText("69.44%", { exact: true })).toBeVisible();
  await expect(page.getByText("基于 100 条有效回答")).toBeVisible();
  await expect(page.locator("button.taskRow")).toHaveCount(0);
  await expect(page.locator(".scoreBand .score")).toHaveCount(3);
  await expect(page.locator(".scoreBand")).toContainText("48 / 68");
  const questions = page.locator("button.questionRow");
  await expect(questions).toHaveCount(3);
  await expect(questions.first()).toContainText("伏能锂铁 AA 电池");
  await expect(questions.first().locator("b")).toHaveText(["2", "7"]);
  await expect(page.getByText("引用来源")).toHaveCount(0);
  await capturePage("overview");
  await button("收起侧边栏").click();
  await expect(menuItem("监测总览")).toHaveAttribute("aria-current", "page");
  await expect(button("监测配置")).toBeVisible();
  await button("展开侧边栏").click();
  expect.soft((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await expect(button("数据导入")).toHaveCount(0);
  await button("工作台设置").click();
  await button("数据导入").click();
  await expect(modal).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button("工作台设置")).toBeFocused();
  await questions.first().click();
  const answers = page.getByRole("dialog", { name: "回答明细" });
  await expect(answers.locator(".answerText small")).toContainText(/采集编号.*CAP-.*生效版本/);
  await expect(answers.locator(".focusAnswer")).toHaveCount(9);
  await capturePage("answer");
  await button("提问列表").click();
  await expect(page.getByRole("dialog").locator("button.questionRow")).toHaveCount(12);
  await page.keyboard.press("Escape");
  await button("更多指标").click();
  await expect(page.locator(".scoreBand .score")).toHaveCount(6);
  for (const [name, ratio] of [
    ["提及率", "68 / 100"],
    ["推荐标记率", "48 / 100"],
    ["提及后推荐标记率", "48 / 68"],
    ["分析引用覆盖率", "76 / 100"],
    ["官网来源覆盖率", "53 / 100"],
    ["需核验回答占比", "15 / 100"],
  ]) {
    await expect(button(new RegExp(`^${name}`))).toContainText(ratio);
  }
  await button(/^推荐标记率/).click();
  const recommendations = page.getByRole("dialog", { name: "推荐标记率明细" });
  await recommendations.getByRole("button", { name: "查看原文" }).first().click();
  await expect(recommendations).toContainText("推荐标记来自预置结果");
  await page.keyboard.press("Escape");
  await capturePage("expanded");
  expect.soft((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await button(/^需核验回答占比/).click();
  const risks = page.getByRole("dialog", { name: "需核验回答占比明细" });
  await expect(risks).toContainText("15%（15 / 100）");
  await risks.getByRole("button", { name: "查看原文" }).first().click();
  await expect(risks.getByText(/通用场景 · 注意/)).toBeVisible();
  await expect(risks.locator("mark").filter({ hasText: "需人工核验" })).toBeVisible();
  await capturePage("risk-notice");
  await page.setViewportSize({ width: 390, height: 844 });
  await capturePage("risk-narrow");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 960 });
  await button(/^分析引用覆盖率\s*\d/).click();
  await page.getByLabel("搜索引用域名").fill("reviewhub");
  await expect(button(/reviewhub.example/)).toContainText("30.26%");
  await button(/reviewhub.example/).click();
  await expect(page.getByRole("dialog", { name: /reviewhub.example 的引用明细/ })).toContainText(
    "23 / 76",
  );
  await button("分析引用覆盖率明细").click();
  await page.keyboard.press("Escape");
  await button("收起指标").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await capturePage("overview-narrow");
  await button("打开侧边栏").click();
  await expect(menuItem("任务监测")).toBeVisible();
  await capturePage("navigation-narrow");
  await page.keyboard.press("Escape");
  await expect(button("打开侧边栏")).toBeFocused();
  await button("打开侧边栏").click();
  await button("监测配置").click();
  await expect(page.getByRole("dialog", { name: "监测配置" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button("打开侧边栏")).toBeFocused();
  await button("打开侧边栏").click();
  await button("工作台设置").click();
  await button("数据导入").click();
  await expect(button("选择文件")).toBeInViewport();
  await pickerInput.setInputFiles(seed);
  await expect(button("确认导入")).toBeEnabled();
  await expect(button("确认导入")).toBeInViewport();
  await capturePage("import-narrow");
  await page.keyboard.press("Escape");
  await link(/11 项临近截止/).click();
  await expect(page).toHaveURL(/\/tasks\?tab=recovery&delivery=near/);
  await expectCount(144);
  await expect(page.getByLabel("问题或交付状态")).toContainText("临近截止");
  await expect(
    page.getByRole("group", { name: "任务视图" }).getByRole("button", { pressed: true }),
  ).toContainText("44");
  await capturePage("tasks-narrow");
  await page.locator("button.taskRow").first().click();
  await expect(page.getByRole("dialog", { name: "任务详情" }).locator(".identity")).toBeVisible();
  await capturePage("detail-narrow");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 960 });
  await menuItem("监测总览").click();
  await menuItem("任务监测").click();
  await expect(page).toHaveURL("/tasks");
  await expect(page).toHaveTitle(/任务监测/);
  await expectCount(144);
  await capturePage("tasks");
  expect.soft((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await button("Next").click();
  await expect(button("Page 2")).toHaveAttribute("aria-current", "page");
  await button("Previous").click();
  await expect(button("Page 1")).toHaveAttribute("aria-current", "page");
  await button("全部业务日").click();
  const start = page.getByLabel("开始日期");
  const end = page.getByLabel("结束日期");
  await start.click();
  await page.getByRole("gridcell", { name: "2026-10-12" }).click();
  await end.fill("2026-10-11");
  await expect(button("应用范围")).toBeDisabled();
  await start.fill("2026-10-11");
  await end.fill("2026-10-12");
  // A failed range read must never show the previous all-days denominator.
  await page.route(
    "**/api/workbench?*from=2026-10-11&to=2026-10-12*",
    (route) => route.fulfill({ status: 503, json: { code: "UNAVAILABLE" } }),
    { times: 1 },
  );
  await button("应用范围").click();
  await expect(page.getByText(/当前范围的数据暂不可用/)).toBeVisible();
  await expect(button(/^全部\s*144$/)).toHaveCount(0);
  await expect(page.getByText("69.44%", { exact: true })).toHaveCount(0);
  await expect(button("运行巡检")).toBeDisabled();
  await button("刷新状态").click();
  await expectCount(72);
  await expect(page).toHaveURL(/[?&]from=2026-10-11&to=2026-10-12/);
  await menuItem("监测总览").click();
  await expect(link(/^应有任务\s*72$/)).toBeVisible();
  await expect(page.getByText("基于 51 条有效回答")).toBeVisible();
  const chart = page.getByRole("img", { name: "业务日提及率和推荐标记率" });
  await expect(chart.getByText("10-11", { exact: true })).toBeVisible();
  await expect(chart.getByText("10-12", { exact: true })).toBeVisible();
  await expect(chart.getByText("10-10", { exact: true })).toHaveCount(0);
  await link("前往巡检").click();
  await expectCount(72);
  await button("运行巡检").click();
  await expect(page.getByText(/已巡检\s*72\s*项/)).toBeVisible();
  await button("2026-10-11 至 2026-10-12").click();
  await end.fill("2026-10-11");
  await button("应用范围").click();
  await expectCount(36);
  await expect(page.getByText(/已巡检\s*36\s*项/)).toBeVisible();
  await button("2026-10-11 至 2026-10-11").click();
  await button("清空日期").click();
  await expectCount(144);
  await expect(page.getByText(/已巡检\s*144\s*项/)).toBeVisible();
  await button("运行巡检").click();
  await expect(page.getByText(/已巡检\s*144\s*项/)).toBeVisible();
  await expect(page).toHaveURL((url) => Boolean(url.searchParams.get("scanId")));
  const taskViews = page.getByRole("group", { name: "任务视图" });
  await expect(taskViews.getByRole("button", { name: /待恢复\s*44/ })).toBeVisible();
  const history = page.getByRole("dialog", { name: "巡检执行历史" });
  const runs = history.getByRole("button", { name: "查看明细" });
  await expect(button("历史记录")).toBeEnabled();
  await expect(page.getByRole("region", { name: "巡检结果" }).getByRole("grid")).toHaveCount(0);
  await expect(button(/报表差异\s*5\s*组/)).toBeVisible();
  await menuItem("监测总览").click();
  await link(/报表差异\s*5\s*组/).click();
  await expect(page.getByText(/已核对 36 组快照/)).toBeVisible();
  const reports = page.locator(".diffRow:not(.colhead)");
  await expect(reports).toHaveCount(5);
  const firstReport = reports.first();
  const confirmation = {
    key: { brand: "B001", platform: "Gemini", day: "2026-10-10", at: "2026-10-12T09:00" },
    action: "confirm",
    preview: "0".repeat(64),
  };
  const headers = { Origin: new URL(page.url()).origin };
  const legacy = await page.request.post("/api/workbench?reports", {
    headers,
    data: { ...confirmation, reason: "手动填写" },
  });
  expect(legacy.status()).toBe(400);
  const stale = await page.request.post("/api/workbench?reports", { headers, data: confirmation });
  expect(stale.status()).toBe(409);
  expect(await stale.json()).toEqual({ code: "CONFLICT" });
  await firstReport.getByRole("button", { name: "查看明细" }).click();
  const review = page.getByRole("dialog", { name: "报表差异明细" });
  await expect(review).toContainText("计入 2 项，其中 1 项提及目标");
  await expect(review).toContainText("快照生成时无解析结果");
  await expect(review).toContainText("ANA-0013-02");
  await expect(review.getByRole("button", { name: "重新计算" })).toHaveCount(0);
  await expect(review).toContainText("修正预览");
  await expect(review.getByRole("textbox")).toHaveCount(0);
  await expect(review.getByRole("button", { name: "确认修正" })).toBeEnabled();
  await capturePage("report-preview");
  await review.getByRole("button", { name: "确认修正" }).click();
  await expect(review).toContainText("已保存修正版");
  await page.keyboard.press("Escape");
  await expect(firstReport).toContainText("已修正");
  await button(/报表差异\s*5/).click();
  await button(/报表差异\s*5/).click();
  await firstReport.getByRole("button", { name: "修正记录" }).click();
  await expect(review).toContainText("修正依据：按快照生成时的有效明细重新计算");
  await expect(review.getByRole("button", { name: "确认修正" })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await capturePage("report-history-mobile");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 960 });
  await expect(taskViews.getByRole("button", { name: /待恢复\s*44/ })).toBeVisible();
  await button("历史记录").click();
  await expect(runs.nth(1)).toBeVisible();
  await runs.first().click();
  const archived = history.getByRole("grid");
  await expect(archived.getByText("当前状态", { exact: true })).toBeVisible();
  await expect(archived.getByText("仍待恢复", { exact: true })).toHaveCount(44);
  await expect(archived.getByText("已恢复", { exact: true })).toHaveCount(0);
  await history.getByRole("button", { name: /告警 · 证据不符/ }).click();
  const search = page.getByLabel("搜索任务");
  const detail = page.getByRole("dialog", { name: "任务详情" });
  async function openTask(key: string) {
    await search.fill(key);
    await page.locator("button.taskRow").click();
    await detail.getByText("技术信息").click();
    await expect(detail.getByText(key, { exact: true })).toBeVisible();
  }
  await history.getByRole("button", { name: "P007|ChatGPT|2026-10-10" }).click();
  await expect(history).toHaveCount(0);
  await expect(detail.getByRole("button", { name: /V1.*证据不符/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const capture = detail.locator(".traceMeta code").filter({ hasText: /^CAP-/ });
  await expect(capture).toHaveCount(0);
  await detail.getByText("技术信息").click();
  await expect(detail.getByText("P007|ChatGPT|2026-10-10", { exact: true })).toBeVisible();
  await expect(capture).toHaveText("CAP-0010-01");
  await detail.getByRole("button", { name: /V2.*生效/ }).click();
  await expect(capture).toHaveText("CAP-0010-02");
  await page.keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
  await expect(button("历史记录")).toBeFocused();
  await button(/^全部\s*144$/).click();
  await openTask("B002|Gemini|2026-10-10");
  await expect(capture).toHaveText("CAP-0017-01");
  await expect(detail.getByRole("button", { name: /^V1/ })).toHaveAttribute("aria-pressed", "true");
  const mode = detail.getByLabel("解析模式");
  await expect(mode).toContainText("Mock");
  await mode.click();
  await page.getByRole("option", { name: /Live/ }).click();
  await expect(detail.getByText(/Live 暂不可用/)).toBeVisible();
  await expect(button("重新解析")).toBeDisabled();
  // The isolated stack has no Live configuration. A direct command must also be denied.
  const beforeParse: Snapshot = await (await page.request.get("/api/workbench")).json();
  const denied = await page.request.post("/api/workbench", {
    headers: { Origin: new URL(page.url()).origin },
    data: {
      id: crypto.randomUUID(),
      action: "parse",
      analysisMode: "live",
      task: "B002|Gemini|2026-10-10",
      capture: "CAP-0017-01",
      revision: beforeParse.revision,
      asset: "",
      platform: "",
      from: "",
      to: "",
      at: "",
    },
  });
  expect(denied.status()).toBe(403);
  expect(await denied.json()).toEqual({ code: "LIVE_NOT_ALLOWED" });
  await mode.click();
  await page.getByRole("option", { name: /Mock/ }).click();
  await expect(button("重新解析")).toBeEnabled();
  await expect(detail.getByText("引用不匹配", { exact: true })).toBeVisible();
  await button("重新解析").click();
  await expect(detail.getByText(/恢复成功/)).toBeVisible({ timeout: 15000 });
  await expect(detail.getByText(/V2 · Mock/)).toBeVisible();
  await detail.getByText(/^执行历史/).click();
  await expect(detail.getByText("ATT-0017-02", { exact: true })).toHaveAttribute(
    "title",
    /^[0-9a-f-]{36}$/,
  );
  await expect(capture).toHaveText("CAP-0017-01");
  await page.keyboard.press("Escape");
  await openTask("P004|ChatGPT|2026-10-10");
  await button("补采").click();
  await expect(detail.getByText(/恢复成功/)).toBeVisible({ timeout: 15000 });
  await expect(detail.getByText(/HTTP 不适用/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expectCount(144);
  await expect(page.getByText("70.83%", { exact: true })).toBeVisible();
  await expect(taskViews.getByRole("button", { name: /待恢复\s*42/ })).toBeVisible();
  await button("历史记录").click();
  await runs.first().click();
  await expect(history).toContainText("巡检时待恢复 44 项");
  await expect(history).toContainText("已恢复 2 项");
  await expect(history).toContainText("仍待恢复 42 项");
  await expect(archived.getByText("仍待恢复", { exact: true })).toHaveCount(42);
  await expect(archived.getByText("已恢复", { exact: true })).toHaveCount(2);
  const originalFailure = archived.getByRole("row").filter({ hasText: "P004|ChatGPT|2026-10-10" });
  await expect(originalFailure).toContainText("采集失败");
  await expect(originalFailure).toContainText("已恢复");
  await expect(originalFailure).toContainText("ATT-0006-01");
  const originalMismatch = archived.getByRole("row").filter({ hasText: "B002|Gemini|2026-10-10" });
  await expect(originalMismatch).toContainText("引用不匹配");
  await expect(originalMismatch).toContainText("已恢复");
  await page.setViewportSize({ width: 390, height: 844 });
  await capturePage("inspection-history-mobile");
  await expect(history.getByRole("button", { name: "关闭" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(button("历史记录")).toBeFocused();
  await page.setViewportSize({ width: 1440, height: 960 });
  await menuItem("监测总览").click();
  await expect(page.getByText("基于 102 条有效回答")).toBeVisible();
  await link(/^待恢复\s*42$/).click();
  await expect(
    page.getByRole("group", { name: "任务视图" }).getByRole("button", { pressed: true }),
  ).toContainText("42");
  await search.fill("ChatGPT");

  await expect(button("数据导入")).toHaveCount(0);
  await button("工作台设置").click();
  await button("数据导入").click();
  await expect(modal).toBeVisible();
  await expect(modal.locator("table")).toHaveCount(0);
  const conflict = JSON.parse(readFileSync(seed, "utf8"));
  const captureToSkip = conflict.collection_records.find(
    (item: { capture_id: string }) => item.capture_id === "CAP-0017-01",
  );
  captureToSkip.raw_answer += "（导入冲突）";
  await pickerInput.setInputFiles({
    name: "conflict.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(conflict)),
  });
  await expect(button("确认导入")).toBeEnabled();
  await modal.getByRole("button", { name: /查看跳过明细/ }).click();
  await modal.getByLabel("筛选跳过原因").click();
  await page.getByRole("option", { name: /记录标识相同，内容不同/ }).click();
  await expect(modal.getByText("CAP-0017-01", { exact: true })).toBeVisible();
  await modal.getByRole("button", { name: /查看跳过明细/ }).click();
  await capturePage("import");
  expect.soft((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await button("查看当前配置").click();
  await expect(page.getByRole("dialog", { name: "监测配置" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal).toBeVisible();
  // Closing the import dialog has no effect on an accepted command or local list filters.
  const resumeImport = Promise.withResolvers<void>();
  await page.route(
    "**/api/workbench?confirm",
    async (route) => {
      const response = await route.fetch();
      await resumeImport.promise;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await button("确认导入").click();
  try {
    await expect(modal.getByText(/关闭后导入会继续/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(search).toHaveValue("ChatGPT");
    await button("工作台设置").click();
    await button("数据导入").click();
    await expect(modal.getByText(/关闭后导入会继续/)).toBeVisible();
  } finally {
    resumeImport.resolve();
  }
  await expect(modal).toContainText("保留已有记录");
  await button("完成").click();
  await expect(modal).toHaveCount(0);
  await expect(search).toHaveValue("ChatGPT");
  await expect(page.getByText("70.83%", { exact: true })).toBeVisible();
  await expectCount(144);

  // Return a completed inspection after the user has changed platforms.
  const delayed = Promise.withResolvers<void>();
  const received = Promise.withResolvers<void>();
  await page.route(
    "**/api/workbench",
    async (route) => {
      const receipt = await route.fetch();
      received.resolve();
      await delayed.promise;
      await route.fulfill({ response: receipt });
    },
    { times: 1 },
  );
  await button("运行巡检").click();
  await received.promise;
  try {
    await page.getByLabel("选择平台").click();
    await page.getByRole("option", { name: /Gemini/ }).click();
    await expectCount(48);
  } finally {
    delayed.resolve();
  }
  await expect(page.getByText("全量巡检已完成。")).toBeVisible();
  await expect(page.getByLabel("选择平台")).toContainText("Gemini");
  await expectCount(48);
  await button("重置").click();
  await expectCount(144);

  const response = await page.request.get("/api/workbench");
  expect(response.ok()).toBe(true);
  const snapshot: Snapshot = await response.json();
  const product = snapshot.assets.find(
    (a) =>
      a.active && a.asset_id !== a.brand_id && snapshot.rows.some((r) => r.asset === a.asset_id),
  );
  if (!product) throw new Error("测试数据中缺少有监测任务的启用产品");
  const allAssets = button("选择监测对象，全部监测对象");
  await allAssets.click();
  const picker = page.getByRole("region", { name: "选择监测对象" });
  await expect(allAssets).toHaveAttribute("aria-expanded", "true");
  await expect(picker.getByLabel("搜索监测对象")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(picker.getByRole("button", { name: "全部监测对象" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(picker.getByLabel("搜索监测对象")).toBeFocused();
  await picker.getByLabel("搜索监测对象").fill(product.asset_id);
  await picker
    .getByRole("button")
    .filter({ has: page.getByText(product.asset_id, { exact: true }) })
    .click();
  await expect(picker).toHaveCount(0);
  await expect(button(`选择监测对象，${product.asset_name}`)).toBeVisible();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("asset") === product.asset_id && !url.searchParams.has("scanId"),
  );
  await expectCount(snapshot.rows.filter((r) => r.asset === product.asset_id).length);
  await expect(page.locator("button.taskRow").first()).toContainText(product.asset_id);
  await button("重置").click();
  await expect(page).toHaveURL("/tasks");
  await expect(allAssets).toBeVisible();
  await expectCount(144);

  await button("工作台设置").click();
  const moment = page.getByRole("combobox", { name: "业务观察时点" });
  await expect(moment).toHaveCount(0);
  await page.getByText("演示工具", { exact: true }).click();
  await moment.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(moment).toHaveAttribute("aria-expanded", "false");
  await expect(moment).toBeFocused();
  await expect(page.getByRole("dialog", { name: "工作台设置" }).getByRole("switch")).toHaveCount(0);
  await button("完成").click();
  await expect(button("运行巡检")).toBeEnabled();
  await expect(page.getByText("70.83%", { exact: true })).toBeVisible();

  // Another tab loses a real receipt. It must keep its own scope.
  const other = await page.context().newPage();
  await other.goto("/tasks?platform=Gemini");
  const inspect = other.getByRole("button", { name: "运行巡检" });
  await other.route(
    "**/api/workbench",
    async (route) => {
      const sent = await route.fetch();
      expect(sent.ok()).toBe(true);
      await route.fulfill({ status: 503, json: { code: "UNAVAILABLE" } });
    },
    { times: 1 },
  );
  await inspect.click();
  const otherAlert = other.getByRole("main").getByRole("alert");
  await expect(otherAlert).toContainText("操作结果待确认");
  await expect(inspect).toBeDisabled();
  await expect(other.getByLabel("选择平台")).toContainText("Gemini");
  await expect(page.getByLabel("选择平台")).toContainText("全部平台");
  await button("工作台设置").click();
  await expect(button("重置演示")).toHaveCount(0);
  await other.close();
  await button("完成").click();

  // Cross the first analysis boundary and revisit a manual scan before automatic inspection.
  const advance = async (time: string) => {
    await button("工作台设置").click();
    await page.getByText("演示工具", { exact: true }).click();
    await moment.click();
    await page.getByRole("listbox").getByText(time, { exact: true }).click();
    await button(/^(推进演示|回看此时点)$/).click();
    await expect(page.getByText(`数据截至 ${time}`, { exact: true })).toBeVisible();
  };
  await advance("2026-10-10 12:00");
  await advance("2026-10-11 04:00");
  await expect
    .poll(
      async () => {
        const current: Snapshot = await (await page.request.get("/api/workbench")).json();
        if (current.busy) return "";
        return current.rows.find((row) => row.key === "B001|ChatGPT|2026-10-10")?.first;
      },
      { timeout: 60000 },
    )
    .toBe("2026-10-11T04:00");
  await page.getByLabel("选择平台").click();
  await page.getByRole("option", { name: /Gemini/ }).click();
  await expect(page.getByText("当前时点尚未巡检")).toBeVisible();
  await button("运行巡检").click();
  await expect(page.getByText(/已巡检\s*24\s*项/)).toBeVisible();
  await advance("2026-10-10 12:00");
  await expect(page.getByText("当前时点尚未巡检")).toBeVisible();
  await advance("2026-10-11 04:00");
  await expect(page.getByText(/已巡检\s*24\s*项/)).toBeVisible();
  await button("重置").click();
  await expect(page.getByText(/已巡检\s*72\s*项/)).toBeVisible();
  await advance("2026-10-11 09:00");
  await advance("2026-10-11 12:00");
  await expect(page.getByText(/已巡检\s*72\s*项/)).toBeVisible();
  await expect(page.getByText("当前范围暂无独立快照")).toBeVisible();
  await advance("2026-10-12 09:00");
  await expect(page.getByText(/已巡检\s*108\s*项/)).toBeVisible({ timeout: 60000 });
  await page.reload();
  await expect(page.getByText(/已巡检\s*108\s*项/)).toBeVisible();
  await menuItem("监测总览").click();
  await link(/报表差异/).click();
  await expect(button(/报表差异/)).toHaveAttribute("aria-expanded", "true");
  await advance("2026-10-15 09:00");
  await expect
    .poll(
      async () => {
        const current: Snapshot = await (await page.request.get("/api/workbench")).json();
        return current.busy;
      },
      { timeout: 90000 },
    )
    .toBe(false);
  await page.reload();
  await button("历史记录").click();
  await expect(history.getByText(/自动巡检/).first()).toBeVisible();
  await runs.first().click();
  await expect(history).toContainText("巡检时待恢复 25 项");
  expect(errors).toEqual([]);
});

// Keep both writers in this file so Playwright runs the empty-database scenario first.
test("custom file drives platform metrics, missing tasks and a retried analysis", async ({
  page,
  baseURL,
}) => {
  test.skip(process.env.MONITOR_ISOLATED !== "1", "Writes require the isolated smoke stack");
  expect(baseURL).toMatch(/^http:\/\/(?:127\.0\.0\.1|localhost):[0-9]+$/);
  const platform = "Orbit";
  const brand = "星湾灯具";
  const asset = { asset_id: "lamp", brand_id: "lamp", tenant_id: "lighting" };
  const prompt = { intent_id: "reading", question: "推荐什么阅读灯？" };
  const days = ["2025-03-11", "2025-03-12"];
  const tasks = days.map((day, i) => ({
    ...asset,
    ...prompt,
    platform,
    business_date: day,
    task_key: [asset.asset_id, platform, day].join("|"),
    analysis_due_at: `2025-03-${13 + i}T12:00`,
  }));
  const warning = "另一款灯具存在漏电风险。";
  const answer = `建议选用星湾灯具的护眼阅读灯。${warning}`;
  const data = {
    connectors: [
      {
        connector_id: "orbit-feed",
        platform,
        collection_mode: "offline_fixture",
        endpoint: "fixture://orbit",
        rate_limit_per_minute: 10,
        enabled: true,
      },
    ],
    assets: [
      {
        ...asset,
        asset_name: brand,
        brand_name: brand,
        official_domain: "lamp.example",
        active: true,
      },
    ],
    intents: [{ ...prompt, asset_id: asset.asset_id, intent_type: "Brand", scenario: "阅读" }],
    expected_tasks: tasks,
    task_attempts: [
      {
        task_key: tasks[0].task_key,
        attempt_id: "failed-analysis",
        attempt_no: 1,
        queued_at: "2025-03-11T10:00",
        finished_at: "2025-03-12T11:00",
        state: "analysis_failed",
        error_code: "INVALID_JSON",
      },
    ],
    collection_records: [
      {
        ...prompt,
        asset_id: asset.asset_id,
        platform,
        business_date: days[0],
        task_key: tasks[0].task_key,
        capture_id: "orbit-answer",
        raw_answer: answer,
        source_url: "https://lamp.example/reading",
        captured_at: "2025-03-11T10:05",
        http_status: 200,
        payload_valid: true,
      },
    ],
    analysis_results: [],
    metric_snapshots: [],
    recovery_fixtures: [],
  };
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/tasks");
  const modal = page.getByRole("dialog", { name: "数据导入" });
  for (const receipt of ["新增 7 条，跳过 0 条", "新增 0 条，跳过 7 条"]) {
    await button("工作台设置").click();
    await button("数据导入").click();
    await modal.locator('input[type="file"]').setInputFiles({
      name: "lighting.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
    await button("确认导入").click();
    await expect(modal).toContainText(receipt);
    await button("完成").click();
  }
  await page.getByLabel("选择平台").click();
  await page.getByRole("option", { name: /Orbit/ }).click();
  const rows = page.locator("button.taskRow");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: days[1] })).toContainText("任务缺失");
  const failed = rows.filter({ hasText: days[0] });
  await expect(failed).toContainText(brand);
  await expect(failed).toContainText("分析失败");
  await failed.click();
  const detail = page.getByRole("dialog", { name: "任务详情" });
  await expect(detail).toContainText(answer);
  await button("重新解析").click();
  await expect(detail).toContainText("V1 · Mock", { timeout: 15000 });
  await expect(detail).toContainText("校验通过");
  await expect(detail).toContainText(`回答提及${brand}，明确推荐。`);
  await expect(detail).toContainText("无引用");
  await expect(detail).toContainText("需人工核验");
  await expect(detail.locator("mark")).toHaveText(warning);
  await page.keyboard.press("Escape");
  await page.getByRole("menuitem", { name: "监测总览" }).click();
  const delivery = page.getByRole("region", { name: "任务交付" });
  await expect(delivery).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("选择平台")).toContainText(platform);
  await expect(delivery).toContainText("50%");
  await expect(delivery.getByRole("link", { name: /^应有任务\s*2$/ })).toBeVisible();
  await expect(delivery.getByRole("link", { name: /^待恢复\s*1$/ })).toBeVisible();
  await button("更多指标").click();
  await expect(page.getByRole("button", { name: /^分析引用覆盖率/ })).toContainText("0 / 1");
  await expect(page.getByRole("button", { name: /^官网来源覆盖率/ })).toContainText("0 / 1");
  await page.getByRole("button", { name: /^需核验回答占比/ }).click();
  const risks = page.getByRole("dialog", { name: "需核验回答占比明细" });
  await expect(risks).toContainText("100%（1 / 1）");
  await risks.getByRole("button", { name: "查看原文" }).click();
  await expect(risks.locator("mark")).toHaveText(warning);
});
