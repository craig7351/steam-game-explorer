const { test, expect } = require("@playwright/test");
test("first run, verify, pause and resume without AI", async ({ page }) => {
  await page.goto("http://127.0.0.1:18764/");
  const setup = page.locator(".welcome");
  await expect(setup).toBeVisible();
  await page.screenshot({ path: "../results/welcome.png" });
  await setup.getByText("本機 + API Key").click();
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

  const settings = async () => {
    await page.getByRole("button", { name: "設定", exact: true }).click();
    await page.getByRole("button", { name: "親友遊戲庫", exact: true }).click();
    await expect(page.getByLabel("選擇親友快照")).toBeEnabled();
  };
  const report = page.locator(".syncReport");
  await settings();
  await page.locator("dialog").screenshot({ path: "../results/family.png" });
  await page.getByLabel("選擇親友快照").setInputFiles({
    name: "family.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        account: require("node:crypto")
          .createHash("sha256")
          .update("1".repeat(17))
          .digest("hex"),
        date: "2026-12-20",
        included: 2,
        rows: [
          { app: 1, name: "Demo 1" },
          { app: 61, name: "Demo 61" },
        ],
      }),
    ),
  });
  await page.getByText(/匯入 2026-12-20/).click();
  await expect(report).toContainText("僅親友 1 款");
  await expect(report).toContainText("同步完成");
  await expect(page.locator(".count")).toHaveText("61");
  await settings();
  await expect(page.locator(".familyInfo")).toContainText("2 款共享遊戲");
  await expect(page.locator(".familyPanel input")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByLabel("同步 Steam 遊戲庫", { exact: true }).click();
  await expect(report).toContainText("沿用快照");
  await expect(report).toContainText("遊戲庫已是最新狀態");
  await page.getByText("僅親友新增", { exact: true }).click();
  await expect(page.locator(".count")).toHaveText("1");
  await expect(page.locator(".card").first()).toHaveAttribute(
    "title",
    /Demo 61/,
  );
});
