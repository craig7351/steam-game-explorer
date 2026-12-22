const { test, expect } = require("@playwright/test");
test("first run, verify, pause and resume without AI", async ({ page }) => {
  await page.goto("http://127.0.0.1:18764/");
  const setup = page.locator(".welcome");
  await expect(setup).toBeVisible();
  await page.screenshot({ path: "../results/welcome.png" });
  await setup.locator("input").first().fill("1".repeat(17));
  await setup.locator('input[type="password"]').fill("a".repeat(32));
  await setup.locator(".primary").click();
  await expect(setup).toContainText("找到 60 款遊戲");
  await setup.locator(".primary").click();
  await expect(setup.getByRole("checkbox")).not.toBeChecked();
  await setup.locator(".primary").click();
  await setup.locator(".primary").click();
  await page.getByText("暫停同步", { exact: true }).click();
  await page.getByText("繼續同步", { exact: true }).click();
  await expect(page.locator(".syncReport")).toContainText("同步完成", {
    timeout: 12000,
  });
  await expect(page.locator(".count")).toHaveText("60");
  await page.reload();
  await expect(page.locator(".count")).toHaveText("60");
});
