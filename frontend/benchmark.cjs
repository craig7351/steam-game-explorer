const { chromium } = require("@playwright/test");
const { stripTypeScriptTypes } = require("node:module");
const fs = require("node:fs");
(async () => {
  const model = stripTypeScriptTypes(fs.readFileSync("model.ts", "utf8"));
  const { defaults, selectGames } = await import(
    "data:text/javascript;base64," + Buffer.from(model).toString("base64")
  );
  const url = "http://127.0.0.1:18865";
  const data = await (await fetch(url + "/api/games")).json();
  const tests = [
    "",
    "a",
    "動作",
    "多人",
    "遊戲",
    "adventure",
    "steam",
    "開放 世界",
    "單人",
    "stardew",
  ].map((query, i) => ({
    ...defaults,
    query,
    sort: i % 2 ? "名稱 A–Z" : "精選排序",
  }));
  const counts = tests.map((f) => selectGames(data, f).length);
  const times = [];
  for (let i = 0; i < 200; i++) {
    const t = performance.now();
    selectGames(data, tests[i % 10]);
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  console.log({
    games: data.length,
    counts,
    medianMs: times[100],
    p95Ms: times[190],
  });
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 940 } });
    await p.goto(url);
    await p.waitForSelector("article");
    await p.mouse.move(10, 10);
    console.log(
      await p.evaluate(async () => {
        const el = document.querySelector(".scroll");
        const frames = [],
          tick = () => new Promise((resolve) => requestAnimationFrame(resolve));
        let peak = 0,
          missing = 0,
          last = await tick();
        for (let i = 0; i < 120; i++) {
          el.scrollTop += 115;
          const now = await tick();
          frames.push(now - last);
          last = now;
          const cards = [...el.querySelectorAll("article")];
          peak = Math.max(peak, cards.length);
          const top = el.getBoundingClientRect().top;
          if (
            !cards.some((c) => {
              const b = c.getBoundingClientRect();
              return b.top < top + el.clientHeight && b.bottom > top;
            })
          )
            missing++;
        }
        frames.sort((a, b) => a - b);
        return {
          peak,
          framesOver25ms: frames.filter((t) => t > 25).length,
          p95FrameMs: frames[114],
          emptyViewports: missing,
        };
      }),
    );
  } finally {
    await browser.close();
  }
})();
