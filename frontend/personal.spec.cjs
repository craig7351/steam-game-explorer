const { test, expect } = require("@playwright/test");
test.use({ viewport: { width: 1440, height: 940 } });
test("edit, save, filter, batch, rename and remove a collection", async ({
  page: p,
}) => {
  await p.goto("/");
  const name = (s) => p.getByRole("button", { name: s, exact: true });
  const count = p.locator(".count");
  await expect(count).toHaveText("1000");
  await p.locator(".mygame button").click();
  await p
    .getByRole("combobox", { name: "遊玩狀態", exact: true })
    .selectOption("遊玩中");
  await p
    .getByRole("combobox", { name: "個人評分", exact: true })
    .selectOption("9.5");
  await p.getByLabel("遊戲筆記").fill("下一站 · 屋頂");
  await p.getByLabel("新增並加入收藏集").fill("週末清單");
  await p.screenshot({ path: "../results/phase5-editor.png" });
  await name("儲存變更").click();
  await expect(p.locator("dialog")).toHaveCount(0);
  await p.reload();
  await expect(p.locator(".mygame")).toContainText("下一站 · 屋頂");
  await p.getByLabel("篩選個人評分").selectOption("9");
  await expect(count).toHaveText("1");
  await name("重設").click();
  await p.getByTitle("批次管理").click();
  await p.locator(".card").first().click();
  await p.locator(".card").nth(1).click();
  await name("編輯所選").click();
  await p.locator(".groupChoices button").click();
  await p
    .getByRole("combobox", { name: "遊玩狀態", exact: true })
    .selectOption("待玩");
  await name("套用至 2 款").click();
  await expect(p.locator("dialog")).toHaveCount(0);
  await p.getByLabel("篩選遊玩狀態").selectOption("待玩");
  await expect(count).toHaveText("2");
  await name("收藏集").click();
  await name("重新命名 週末清單").click();
  await p.getByLabel("收藏集名稱").fill("兩款");
  await name("更新名稱").click();
  await p.locator(".groupLine button").first().click();
  await expect(count).toHaveText("2");
  await expect(p.locator(".mygame")).toContainText("9.5");
  await expect(p.locator(".mygame")).toContainText("下一站 · 屋頂");
  await p.screenshot({ path: "../results/phase5.png" });
  await name("收藏集").click();
  p.once("dialog", (d) => d.accept());
  await name("刪除收藏集 兩款").click();
  await expect(p.locator(".groupLine")).toHaveCount(0);
  await name("關閉").click();
  await expect(count).toHaveText("1000");
  await expect(p.locator(".mygame")).toContainText("下一站 · 屋頂");
});
test("merge browser favorites only once", async ({ page: p }) => {
  await p.addInitScript(() => localStorage.setItem("ge.hearts", "[1332010]"));
  await p.goto("/");
  await expect(p.getByLabel("切換最愛")).toHaveClass(/loved/);
  await p.getByLabel("切換最愛").click();
  await expect(p.getByLabel("切換最愛")).not.toHaveClass(/loved/);
  await p.reload();
  await expect(p.getByLabel("切換最愛")).not.toHaveClass(/loved/);
});

test("search private notes and batch-add the full catalog without overwriting individual fields", async ({
  page: p,
}) => {
  await p.goto("/");
  await p.locator(".mygame button").click();
  await p.getByLabel("遊戲筆記").fill("測試筆記 屋頂");
  await p
    .getByRole("combobox", { name: "個人評分", exact: true })
    .selectOption("9.5");
  await p.getByText("儲存變更").click();
  await expect(p.locator("dialog")).toHaveCount(0);
  await p.getByLabel("搜尋遊戲").fill("Stray 屋頂");
  await expect(p.locator(".count")).toHaveText("1");
  await p.getByLabel("清除搜尋").click();
  await p.getByTitle("批次管理").click();
  await p.getByText("全選結果", { exact: true }).click();
  await p.getByText("編輯所選").click();
  await p.getByLabel("新增並加入收藏集").fill("全庫測試");
  await p.getByText("套用至 1000 款").click();
  await expect(p.locator("dialog")).toHaveCount(0);
  const info = await (await p.request.get("/api/personal")).json();
  expect(info.groups.find((c) => c.name === "全庫測試").apps.length).toBe(1000);
  expect(info.records[1332010].rating).toBe(9.5);
});
