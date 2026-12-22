const { test, expect } = require("@playwright/test");
test.use({
  channel: "msedge",
  viewport: { width: 1440, height: 940 },
});
test.beforeEach(async ({ page: p }) => {
  await p.goto("/");
  await expect(p.locator(".count")).toHaveText("1000");
});
test("resize preview, preserve a scrolled game, remember and reset", async ({
  page: p,
}) => {
  const bar = p.getByRole("separator"),
    panel = p.locator(".preview");
  const width = async () => Math.round((await panel.boundingBox()).width);
  const drag = async (d) => {
    const b = await bar.boundingBox(),
      x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + d, y, { steps: 12 });
    await p.mouse.up();
  };
  const original = await width();
  await p.locator(".scroll").evaluate((el) => (el.scrollTop = 8700));
  await expect(p.locator("article").nth(9)).toBeInViewport();
  const first = await p
    .locator("article")
    .evaluateAll(
      (a) =>
        a
          .find((el) => el.getBoundingClientRect().bottom > 190)
          ?.querySelector("strong")?.textContent,
    );
  expect(first).toBeTruthy();
  await drag(-203);
  await expect.poll(width).toBe(original + 203);
  await expect(
    p.locator("article").filter({ hasText: first }).first(),
  ).toBeInViewport();
  await p.reload();
  await expect.poll(width).toBe(original + 203);
  await drag(600);
  await expect.poll(width).toBe(320);
  await bar.press("ArrowLeft");
  await expect.poll(width).toBe(336);
  await bar.dblclick();
  await expect.poll(width).toBe(original);
  await p.setViewportSize({ width: 860, height: 800 });
  await expect(bar).toBeHidden();
});
test("arrow burst cancels intermediate streams; prefetch is local", async ({
  page: p,
}) => {
  const requests = [];
  p.on("request", (r) => {
    if (r.url().includes(".m3u8")) requests.push(r.url());
  });
  await p.route("**/*.m3u8*", (r) => r.abort());
  await p.mouse.move(1, 1);
  await expect
    .poll(() =>
      p.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .some((a) => a.name.includes("/2358720/shot_0.webp")),
      ),
    )
    .toBe(true);
  expect(requests).toHaveLength(0);
  for (let i = 0; i < 3; i++) await p.keyboard.press("ArrowRight");
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  expect(requests.every((r) => r.includes("/588650/"))).toBe(true);
});
