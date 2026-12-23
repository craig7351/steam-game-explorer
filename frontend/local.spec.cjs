const { test, expect } = require("@playwright/test");
test("offline setup, decisions, one-click rescan and API switch", async ({
  page: p,
}) => {
  async function closeSettings() {
    await expect(p.locator(".settings")).toHaveAttribute("aria-busy", "false");
    await p.keyboard.press("Escape");
    await expect(p.locator("dialog")).toHaveCount(0);
  }
  await p.goto("http://127.0.0.1:18763/");
  const setup = p.locator(".welcome");
  await expect(setup.locator("input[type=password]")).toHaveCount(0);
  await expect(setup).toBeVisible();
  await p.screenshot({ path: "../results/local-setup.png" });
  await setup.getByText("手動指定資料夾或開啟現有遊戲庫").click();
  await expect(setup).toContainText("custom");
  await setup.getByText("掃描本機遊戲庫").click();
  await expect(setup).toContainText("另有 2 款待確認");
  await setup.locator(".primary").click();
  await setup.getByRole("button", { name: "開始同步" }).click();
  await expect(p.locator(".count")).toHaveText("1");
  await expect(
    p.locator('img[src="/api/local/cover/1"]').first(),
  ).toHaveJSProperty("naturalWidth", 300);
  await p.getByText("檢查本機遊戲").click();
  const list = p.locator(".reviewList");
  await expect(list).toContainText("Sample 2");
  await p.locator("dialog").screenshot({ path: "../results/local-review.png" });
  await list.getByText("加入", { exact: true }).first().click();
  await expect(p.locator(".count")).toHaveText("2");
  await list.getByText("忽略", { exact: true }).click();
  await expect(p.getByText("已忽略 1")).toBeVisible();
  await closeSettings();
  await p.getByLabel("同步 Steam 遊戲庫", { exact: true }).click();
  await expect(p.locator(".syncReport")).toContainText("待確認 0 款");
  await p.reload();
  await expect(p.locator(".count")).toHaveText("2");
  await p.getByRole("button", { name: "設定", exact: true }).click();
  await p.getByText("本機掃描", { exact: true }).click();
  await p.getByText("已忽略 1").click();
  await list.getByText("還原").click();
  await expect(p.locator(".count")).toHaveText("3");
  const folder = async () => {
    await p.getByText("資料位置", { exact: true }).first().click();
    await p.getByRole("button", { name: "選擇資料夾", exact: true }).click();
  };
  await folder();
  await expect(p.locator(".dataFolder")).toContainText("custom");
  await p.getByText("複製並切換").click();
  await expect(p.locator("dialog")).toHaveCount(0);
  await expect(p.locator(".count")).toHaveText("3");
  await p.getByRole("button", { name: "設定", exact: true }).click();
  await folder();
  await expect(p.locator(".dataFolder")).toContainText("copied");
  await p.getByText("從空白遊戲庫開始").click();
  await p.getByText("切換並重新設定").click();
  await expect(setup).toBeVisible();
  p.once("dialog", (d) => d.accept());
  await setup.getByText("手動指定資料夾或開啟現有遊戲庫").click();
  await expect(p.locator(".count")).toHaveText("3");
  await p.getByRole("button", { name: "設定", exact: true }).click();
  await p.getByText("Steam 帳號", { exact: true }).first().click();
  await p.getByLabel("Steam ID", { exact: true }).fill("1".repeat(17));
  await p.getByLabel("Steam Web API Key", { exact: true }).fill("a".repeat(32));
  await p.getByText("儲存 Steam 設定").click();
  await expect(p.locator(".account [role=status]")).toContainText("已儲存");
  await p.getByText("本機掃描", { exact: true }).click();
  await p.getByText("本機 + API Key").click();
  await expect(p.getByText("本機 + API Key")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await closeSettings();
  await p.getByLabel("同步 Steam 遊戲庫", { exact: true }).click();
  await expect(p.locator(".count")).toHaveText("60");
});
