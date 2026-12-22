const { test, expect } = require("@playwright/test");
test.use({
  channel: "msedge",
  viewport: { width: 1440, height: 930 },
});
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".count")).toHaveText("1000");
});
test("muted Steam stream after dwell, stops on leave", async ({ page: p }) => {
  const card = p.locator(".card").first();
  const video = p.locator(".hero video");
  await card.hover();
  await p.waitForTimeout(260);
  await expect(video).toHaveCount(0, { timeout: 100 });
  await expect(video).toHaveCount(1, { timeout: 1200 });
  await expect(p.locator("video.playing")).toBeVisible({ timeout: 11000 });
  await expect
    .poll(() =>
      video.evaluate(
        (v) => v.muted && !v.paused && v.currentTime > 0.2 && v.videoWidth > 0,
      ),
    )
    .toBe(true);
  await p.screenshot({ path: "../results/phase3.png" });
  await p.locator("h1").hover();
  await expect(video).toHaveCount(0);
});
test("no trailer rotates, manual choice stops rotation", async ({
  page: p,
}) => {
  await p.getByLabel("搜尋遊戲").fill("Counter-Strike");
  await p
    .locator(".card")
    .filter({ has: p.getByText("Counter-Strike", { exact: true }) })
    .hover();
  await expect(p.locator(".mediaState")).toContainText("截圖輪播");
  await expect(p.locator(".hero img")).toHaveAttribute("src", /shot_1/);
  await p.getByLabel("查看截圖 3").click();
  await expect(p.locator(".hero img")).toHaveAttribute("src", /shot_2/);
  await expect(p.locator(".mediaState")).toHaveCount(0);
});
test("failed trailer falls back to local shots, fast hover cancels", async ({
  page: p,
}) => {
  const urls = [];
  await p.route("**/*.m3u8*", (route) => {
    urls.push(route.request().url());
    return route.fulfill({
      status: 404,
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await p.locator(".card").nth(1).hover();
  await p.locator(".card").first().hover();
  await expect(p.locator(".mediaState")).toContainText("影片無法播放", {
    timeout: 11500,
  });
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.every((url) => url.includes("/1332010/"))).toBe(true);
  await expect(p.locator(".hero img")).toHaveAttribute("src", /shot_1/);
});
test("seek using click, drag and keyboard, reset on game change", async ({
  page: p,
}) => {
  await p.locator(".card").first().click();
  const video = p.locator("video.playing");
  await expect(video).toBeVisible({ timeout: 11000 });
  const slider = p.getByLabel("預告片進度");
  await expect(slider).toBeEnabled();
  const duration = await video.evaluate((v) => v.duration);
  expect(duration).toBeGreaterThan(20);
  const b = await slider.boundingBox(),
    x = (f) => b.x + 5.5 + (b.width - 11) * f,
    y = b.y + b.height / 2;
  await p.mouse.click(x(0.65), y);
  await expect
    .poll(() => video.evaluate((v) => v.currentTime / v.duration))
    .toBeGreaterThan(0.6);
  await expect
    .poll(
      () => video.evaluate((v) => !v.seeking && !v.paused && v.readyState >= 3),
      { timeout: 8500 },
    )
    .toBe(true);
  await p.mouse.move(x(0.65), y);
  await p.mouse.down();
  await p.mouse.move(x(0.2), y, { steps: 10 });
  await expect
    .poll(() => slider.evaluate((e) => e.valueAsNumber / Number(e.max)))
    .toBeLessThan(0.24);
  await p.mouse.up();
  await expect
    .poll(() => video.evaluate((v) => v.currentTime / v.duration))
    .toBeLessThan(0.3);
  await expect
    .poll(
      () => video.evaluate((v) => !v.seeking && !v.paused && v.readyState >= 3),
      { timeout: 8500 },
    )
    .toBe(true);
  const before = await video.evaluate((v) => v.currentTime);
  await slider.press("ArrowRight");
  await expect
    .poll(() => video.evaluate((v) => v.currentTime))
    .toBeGreaterThan(before + 4);
  await slider.press("ArrowLeft");
  await expect
    .poll(() => video.evaluate((v) => v.currentTime))
    .toBeLessThan(before + 3);
  await expect(p.locator(".preview h2")).toHaveText("Stray");
  await p.screenshot({ path: "../results/seek.png" });
  await p.locator(".card").nth(1).click();
  await expect(p.locator(".preview h2")).not.toHaveText("Stray");
  await expect
    .poll(() => slider.evaluate((e) => e.valueAsNumber))
    .toBeLessThan(4);
});
test("settings persist, disable automatic media and allow manual playback", async ({
  page: p,
}) => {
  const settings = p.getByRole("button", { name: "設定", exact: true });
  await settings.click();
  await p.getByLabel("滑鼠停留時間").selectOption("1000");
  await p.getByLabel("截圖輪播間隔").selectOption("5");
  await p.getByLabel("自動播放影片或輪播截圖").uncheck();
  await p.getByLabel("預設開啟影片聲音").check();
  await p.getByLabel("設定影片音量").press("ArrowRight");
  await p.getByLabel("預設 AI 模型").selectOption("codex/gpt-5.6-luna");
  await p.getByText("儲存設定").click();
  await p.reload();
  await p.locator(".card").first().hover();
  await p.waitForTimeout(1150);
  await expect(p.locator("video")).toHaveCount(0);
  await p.locator(".card").first().click();
  await expect(p.locator("video")).toHaveCount(0);
  await p.getByTitle("播放影片預覽").click();
  await expect(p.locator("video.playing")).toBeVisible({ timeout: 11000 });
  await expect
    .poll(() =>
      p
        .locator("video")
        .evaluate((v) => !v.muted && Math.round(v.volume * 100) === 46),
    )
    .toBe(true);
  await settings.click();
  await expect(p.getByLabel("預設 AI 模型")).toHaveValue("codex/gpt-5.6-luna");
  await expect(p.getByLabel("滑鼠停留時間")).toHaveValue("1000");
  await expect(p.getByLabel("截圖輪播間隔")).toHaveValue("5");
  await p.getByText("還原預設值").click();
  await expect(p.getByLabel("滑鼠停留時間")).toHaveValue("500");
  await expect(p.getByLabel("自動播放影片或輪播截圖")).toBeChecked();
  await expect(p.getByLabel("預設開啟影片聲音")).not.toBeChecked();
  await p.getByText("儲存設定").click();
  await p.locator(".aiEntry").click();
  await expect(p.getByLabel("AI 模型")).toHaveValue("codex/gpt-6-luna");
});
