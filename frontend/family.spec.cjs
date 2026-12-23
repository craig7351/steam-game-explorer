const { test, expect } = require("@playwright/test");
test("only saved snapshots can be submitted to family import", async ({
  request,
}) => {
  const response = await request.post("/api/sync/family", {
    headers: { "X-Game-Explorer": "1" },
    data: { online: true, provider: "codex", model: "gpt-6-luna" },
  });
  expect(response.status()).toBe(422);
});
