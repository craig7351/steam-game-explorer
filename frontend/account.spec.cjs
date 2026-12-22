const { test, expect } = require("@playwright/test");
test("Steam settings and backup round trip in temporary profile", async ({
  page: p,
}) => {
  await p.goto("/");
  await p.getByRole("button", { name: "設定", exact: true }).click();
  await p.getByRole("button", { name: "Steam 帳號", exact: true }).click();
  const sid = p.getByLabel("Steam ID", { exact: true }),
    key = p.getByLabel("Steam Web API Key", { exact: true });
  await sid.fill("1".repeat(17));
  await key.fill("a".repeat(32));
  await p.getByRole("button", { name: "測試連線" }).click();
  await expect(p.locator(".account [role=status]")).toContainText("驗證成功");
  await p.getByText("儲存 Steam 設定").click();
  await expect(key).toHaveValue("");
  await expect(key).toHaveAttribute("placeholder", /留空/);
  const response = await (await p.request.get("/api/settings/steam")).text();
  expect(response).not.toContain("a".repeat(32));
  await p.getByRole("button", { name: "備份與還原" }).click();
  await p.getByLabel("加密備份 Steam ID 和金鑰").check();
  await p.getByText("立即備份").click();
  await expect(p.locator(".account [role=status]")).toContainText("已建立");
  await p.locator("dialog").screenshot({ path: "../results/backup-ui.png" });
  await p.getByRole("button", { name: "Steam 帳號", exact: true }).click();
  await expect(sid).toHaveValue("1".repeat(17));
  await sid.fill("2".repeat(17));
  p.on("dialog", (d) => d.accept());
  await p.getByText("儲存 Steam 設定").click();
  await expect(p.locator(".account [role=status]")).toContainText("已儲存");
  await p.getByRole("button", { name: "備份與還原" }).click();
  await p.getByLabel("一併還原 Steam ID 和金鑰").check();
  await Promise.all([
    p.waitForEvent("load"),
    p.getByText("還原所選備份").click(),
  ]);
  await p.getByRole("button", { name: "設定", exact: true }).click();
  await p.getByRole("button", { name: "Steam 帳號", exact: true }).click();
  await expect(sid).toHaveValue("1".repeat(17));
  await expect(key).toHaveValue("");
  await p.getByRole("button", { name: "備份與還原" }).click();
  await expect(p.locator(".account option")).toHaveCount(2);
});
