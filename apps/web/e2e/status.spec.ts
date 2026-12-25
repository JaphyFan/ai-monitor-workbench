import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("service status refreshes inside demo settings", async ({ page }) => {
  expect((await page.request.get("/status")).status()).toBe(404);
  await page.goto("/");
  const settings = page.getByRole("dialog", { name: "工作台设置" });
  const status = settings.getByRole("region", { name: "服务状态" });
  await page.getByRole("button", { name: "工作台设置" }).click();
  await expect(status.getByRole("row", { name: /业务服务.*已连接/ })).toBeVisible();
  await expect(status.getByRole("row", { name: /默认解析模式.*Mock/ })).toBeVisible();
  await expect(status.getByRole("row", { name: /模型配置.*已关闭/ })).toBeVisible();
  const response = page.waitForResponse((r) => !!r.request().headers()["next-action"]);
  await status.getByRole("button", { name: "刷新状态" }).click();
  expect((await response).headers()["cache-control"]).toContain("no-store");
  await expect(status.getByText("0 项")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(settings).toBeHidden();
  await expect(page).toHaveURL("/");
});
