const { test, expect } = require("@playwright/test");
test.use({ viewport: { width: 1366, height: 900 } });
test.beforeEach(async ({ page: p }) => {
  await p.goto("/");
  await expect(p.locator(".count")).toHaveText("1000");
});
test("duration bands, advanced combinations, and manual traits", async ({
  page: p,
}) => {
  const games = await (await p.request.get("/api/games")).json();
  const count = p.locator(".count");
  await p.getByLabel("主線通關時間").selectOption("0-5");
  await expect(count).toHaveText(
    String(
      games.filter((g) => g.duration?.main && g.duration.main <= 18000).length,
    ),
  );
  await p.getByLabel("主線通關時間").selectOption("未知");
  await expect(count).toHaveText(
    String(games.filter((g) => !g.duration?.main).length),
  );
  await p.getByLabel("主線通關時間").selectOption("");
  await p.locator(".duration summary").last().click();
  await p.locator(".duration").getByText("隨時存檔").click();
  await p.locator(".advanced summary").click();
  const select = async (name) =>
    p.locator(".advanced").getByRole("button", { name, exact: true }).click();
  await select("隨時存檔＊");
  await expect(count).toHaveText("1");
  await select("必要 · 隨時存檔＊");
  await select("控制器");
  await select("任一");
  await select("快節奏");
  await select("放鬆");
  await select("排除");
  await select("休閒");
  await expect(count).toHaveText(
    String(
      games.filter(
        (g) =>
          (g.controller || g.tags.includes("控制器")) &&
          g.tags.some((t) => ["放鬆", "快節奏"].includes(t)) &&
          !g.tags.includes("休閒"),
      ).length,
    ),
  );
});
test("similar titles and recommendations open preview", async ({ page: p }) => {
  await p.locator(".nearToggle").click();
  const rows = p.locator(".similar .pickRow");
  await expect(rows).toHaveCount(5);
  const name = await rows.first().locator("b").innerText();
  await rows.first().click();
  await expect(p.locator(".preview h2")).toHaveText(name);
  await p.locator(".recommend").click();
  await p.getByText("動腦策略").click();
  await p.getByText("15 分鐘").click();
  await expect(p.locator(".recs .pickRow")).toHaveCount(5);
  const title = await p.locator(".recs .pickRow b").first().innerText();
  await p.locator(".recs .pickRow").first().click();
  await expect(p.locator(".preview h2")).toHaveText(title);
});
test("trailer audio can be enabled, adjusted, and muted", async ({
  page: p,
}) => {
  await p.locator(".card").first().click();
  const video = p.locator("video.playing");
  await expect(video).toBeVisible({ timeout: 11000 });
  await p.getByLabel("開啟聲音").click();
  await expect
    .poll(() =>
      video.evaluate(
        (v) => !v.muted && v.volume > 0 && v.webkitAudioDecodedByteCount > 0,
      ),
    )
    .toBe(true);
  await p.getByLabel("預告片音量").press("ArrowRight");
  await expect
    .poll(() => video.evaluate((v) => Math.round(100 * v.volume)))
    .toBe(46);
  await p.getByLabel("靜音", { exact: true }).click();
  await expect.poll(() => video.evaluate((v) => v.muted)).toBe(true);
});
