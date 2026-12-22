const { test, expect } = require("@playwright/test");
const { execFileSync } = require("node:child_process");
const script = execFileSync(
  ".venv/Scripts/python.exe",
  ["-c", "import family;print(family.READ)"],
  { cwd: "..", encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } },
).trim();
test("Steam family shelf only expands Included and checks account", async ({
  page,
}) => {
  const sid = "1".repeat(17);
  const run = (id) => page.evaluate(script.replace("__ACCOUNT__", id));
  await page.route("https://store.steampowered.com/**", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `
<div id="global_actions"><a href="https://steamcommunity.com/profiles/${sid}/">個人檔案</a></div>
<div><div><div>包含的遊戲</div><div>2 款遊戲</div></div>
<div><img alt="A" src="/apps/123/header.jpg" width="30"></div>
<div><button onclick="this.parentElement.innerHTML='<img alt=B src=/default.png width=30>'">顯示全部</button></div></div>
<div><div><div>排除的遊戲</div></div><img alt="C" src="/apps/456/header.jpg"><button>顯示全部</button></div>
<div><div>免費遊戲</div><img alt="D" src="/apps/789/header.jpg"></div>`,
    }),
  );
  await page.goto(
    "https://store.steampowered.com/account/familymanagement/?tab=library",
  );
  expect(await run("2".repeat(17))).toEqual({ mismatch: true });
  expect(await run(sid)).toEqual({ expanding: true });
  const result = await run(sid);
  expect(result.total).toEqual(2);
  expect(result.items).toEqual([
    ["A", 123],
    ["B", null],
  ]);
  await page.goto("https://store.steampowered.com/login/");
  expect(await run(sid)).toEqual({ login: true });
});
