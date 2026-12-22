const { test, expect } = require("@playwright/test");
test.use({
  channel: "msedge",
  viewport: { width: 1440, height: 945 },
});
test.beforeEach(async ({ page: p }) => {
  await p.goto("/");
  await expect(p.locator(".count")).toHaveText("1000");
});
test("SQLite counts, rating, search, saved filters", async ({ page: p }) => {
  const count = p.locator(".count");
  await p.getByText("90%+", { exact: true }).click();
  await p.getByText("1,000+", { exact: true }).click();
  await expect(count).toHaveText("500");
  await p.getByText("僅親友新增", { exact: true }).click();
  await expect(count).toHaveText("300");
  await p.getByTitle("儲存及載入篩選").click();
  await p.locator("form input").fill("熱門親友遊戲");
  await p.getByRole("button", { name: "儲存", exact: true }).click();
  await p.reload();
  await p.getByTitle("儲存及載入篩選").click();
  await p.getByText("熱門親友遊戲").click();
  await expect(count).toHaveText("300");
  await p.getByText("重設").click();
  await p.getByLabel("搜尋遊戲").fill("1332010");
  await expect(count).toHaveText("1");
  await expect(p.locator("h2")).toHaveText("Stray");
  await p.getByLabel("清除搜尋").click();
  await p.getByText("未遊玩", { exact: true }).first().click();
  await expect(count).toHaveText("200");
  await p.locator(".filters").getByText("時間未知", { exact: true }).click();
  await expect(count).toHaveText("600");
});
test("tag union intersection exclusion, language and score", async ({
  page: p,
}) => {
  const games = await (await p.request.get("/api/games")).json();
  const count = p.locator(".count");
  const tags = p.locator(".tagrow button:first-child");
  await tags.first().click();
  await expect(count).toHaveText("1000");
  await tags.nth(1).click();
  await expect(count).toHaveText(
    String(
      games.filter((g) => g.tags.includes("動作") || g.tags.includes("單人"))
        .length,
    ),
  );
  await p.getByText("符合全部").click();
  await p.getByTitle("排除冒險").click();
  await p.getByLabel("語言", { exact: true }).selectOption("7");
  await expect(count).toHaveText(
    String(
      games.filter(
        (g) =>
          g.langs.includes(7) &&
          g.tags.includes("單人") &&
          g.tags.includes("動作") &&
          !g.tags.includes("冒險"),
      ).length,
    ),
  );
  await p.getByText("重設").click();
  await p.getByLabel("評分狀態", { exact: true }).selectOption("無評分");
  await expect(count).toHaveText("100");
});
test("preview, pin, lightbox, likes and virtual scroll", async ({
  page: p,
}) => {
  await p.locator(".card").nth(1).hover();
  await expect(p.locator("h2")).toHaveText("黑神話：悟空");
  await p.locator(".card").nth(1).click();
  await p.locator(".card").nth(2).hover();
  await p.getByLabel("下一張").click();
  await p.getByLabel("放大截圖").click();
  await expect(p.locator(".big")).toHaveAttribute("src", /2358720\/shot_1/);
  await p.keyboard.press("Escape");
  await p.getByLabel("切換最愛").click();
  await p.reload();
  await p.getByText(/我的最愛/).click();
  await expect(p.locator(".count")).toHaveText("1");
  await p.locator("nav button").first().click();
  await p.getByLabel("詳細列表").click();
  await p.locator(".scroll").evaluate((e) => (e.scrollTop = e.scrollHeight));
  await expect(p.locator("article").last()).toBeInViewport();
  await p.keyboard.press("ArrowRight");
  await expect(p.locator("article.selected")).toBeInViewport();
});
test("mobile navigation and restricted paths", async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.reload();
  await p.locator(".card").first().click();
  await expect(p.locator(".preview")).toBeVisible();
  await p.getByTitle("關閉預覽").click();
  await p.getByTitle("篩選條件").click();
  await p.getByText("95%+").click();
  await p.locator(".filters .compact").click();
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  for (const path of [
    "/.env",
    "/data/game_explorer.db",
    "/cache/10/.env",
    "/results/library.json",
  ]) {
    expect((await p.request.get(path)).status()).toBe(404);
  }
});
test("AI batch, local summary and natural filters", async ({ page: p }) => {
  await p.getByLabel("搜尋遊戲").fill("1332010");
  await expect(p.locator(".count")).toHaveText("1");
  await p.locator(".aiEntry").click();
  await p.getByText(/批次分析 ·/).click();
  await p.getByText("分析未完成的 1 款").click();
  await expect(p.getByText("1 / 1000 款已分析")).toBeVisible();
  await p.locator("dialog .dismiss").click();
  await expect(p.locator(".insight")).toContainText("失落貓城");
  await p.getByLabel("搜尋遊戲").fill("失落貓城");
  await expect(p.locator(".count")).toHaveText("1");
  await p.locator(".aiEntry").click();
  await p.locator(".brain textarea").fill("單人探索失落貓城");
  await p.getByText("解析搜尋條件").click();
  await expect(p.locator(".intent")).toContainText("包含 失落貓城");
  await p.getByText("套用到全部遊戲").click();
  await expect(p.locator(".count")).toHaveText("1");
  await expect(p.locator("h2")).toHaveText("Stray");
  await p.locator(".insight button").first().click();
  await expect(p.getByLabel("篩選 AI 機制")).toHaveValue("解謎");
});
test("one-click Steam sync keeps filters and reports no new games", async ({
  page: p,
}) => {
  await p.getByLabel("搜尋遊戲").fill("1332010");
  await expect(p.locator(".count")).toHaveText("1");
  await p.getByLabel("同步 Steam 遊戲庫").click();
  await expect(p.locator(".syncReport")).toContainText("遊戲庫已是最新狀態");
  await expect(p.locator(".syncReport")).toContainText("AI 完成 0 款");
  await expect(p.locator(".count")).toHaveText("1");
  await p.getByLabel("收起同步進度").click();
  await expect(p.locator(".syncReport")).toHaveCount(0);
});
