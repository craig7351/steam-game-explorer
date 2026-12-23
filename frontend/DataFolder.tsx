import { useState, useEffect } from "react";
import { FolderOpen } from "lucide-react";
import "./dataFolder.css";

export type Folder = {
  path: string;
  token: string;
  count: number | null;
  free: number;
};
async function call(path: string, body: object) {
  const res = await fetch("/api/setup/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Game-Explorer": "1" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok)
    throw Error(
      typeof data.detail === "string" ? data.detail : "無法開啟資料夾。",
    );
  return data;
}
export async function pickFolder(): Promise<Folder | null> {
  return call("pick", {});
}
export async function openDataFolder(folder: Folder, copy = false) {
  await call("folder", { token: folder.token, copy_current: copy });
  sessionStorage.removeItem("ge.justStarted");
  location.reload();
}
export function DataFolder({
  busy,
  wait,
}: {
  busy: boolean;
  wait: (v: boolean) => void;
}) {
  const [current, setCurrent] = useState<{
    path: string;
    picker: boolean;
    count: number;
  }>();
  const [target, setTarget] = useState<Folder | null>(null);
  const [error, fail] = useState("");
  const [copy, setCopy] = useState(true);
  useEffect(() => {
    fetch("/api/setup", { cache: "no-store" })
      .then((r) => r.json())
      .then(setCurrent)
      .catch(() => fail("無法取得目前位置。"));
  }, []);
  async function run(apply = false) {
    wait(true);
    fail("");
    try {
      if (!apply) {
        const next = await pickFolder();
        if (next) {
          setTarget(next);
          setCopy(next.count === null);
        }
      } else if (target) {
        await openDataFolder(target, copy);
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="dataFolder">
      <h3>
        <FolderOpen />
        資料位置
      </h3>
      <small>目前的資料夾 · {current?.count ?? 0} 款遊戲</small>
      <div className="folderPath">{current?.path}</div>
      <small>
        選擇空資料夾，或選擇已有 game_explorer.db
        的資料夾。切換後會重新載入，原資料夾會保留。Steam
        金鑰仍保存在這台電腦的使用者目錄。
      </small>
      {current && !current.picker ? (
        <small>請使用 Windows 桌面程式選擇資料夾。</small>
      ) : (
        <button
          className="folderPick"
          disabled={!current || busy}
          onClick={() => run()}
        >
          <FolderOpen size={17} />
          選擇資料夾
        </button>
      )}
      {target && (
        <>
          <div className="folderPath">{target.path}</div>
          <small>剩餘 {(target.free / 1073741824).toFixed(1)} GB</small>
          {target.count === null ? (
            <>
              <label>
                <input
                  type="radio"
                  name="copy"
                  disabled={busy}
                  checked={copy}
                  onChange={() => setCopy(true)}
                />
                複製目前遊戲庫、收藏、快取與備份
              </label>
              <label>
                <input
                  type="radio"
                  name="copy"
                  disabled={busy}
                  checked={!copy}
                  onChange={() => setCopy(false)}
                />
                從空白遊戲庫開始
              </label>
            </>
          ) : (
            <small>
              找到 {target.count} 款遊戲。將直接開啟這個遊戲庫，不合併資料。
            </small>
          )}
          <button className="primary" disabled={busy} onClick={() => run(true)}>
            {busy
              ? "處理中…"
              : copy
                ? "複製並切換"
                : target.count === null
                  ? "切換並重新設定"
                  : "開啟這個遊戲庫"}
          </button>
        </>
      )}
      {error && <small role="alert">{error}</small>}
    </section>
  );
}
