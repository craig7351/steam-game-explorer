import { useState, useEffect } from "react";
import { Archive, FolderOpen, ShieldCheck } from "lucide-react";
import "./account.css";

async function request<T>(name: string, body?: object): Promise<T> {
  const response = await fetch("/api/settings/" + name, {
    cache: "no-store",
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "X-Game-Explorer": "1" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : "設定服務無法使用，請確認已開啟新版程式。",
    );
  return data;
}
type Steam = { sid: string; configured: boolean };
type Backup = {
  name: string;
  size: number;
  created: number;
  steam: boolean;
  images: boolean;
};
const keys = [
  "ge.grid",
  "ge.model",
  "ge.presets",
  "ge.previewPrefs",
  "ge.previewWidth",
  "ge.traits",
  "ge.volume",
];
function prefs() {
  return Object.fromEntries(
    keys
      .filter((k) => localStorage.getItem(k) !== null)
      .map((k) => [k, localStorage.getItem(k)!]),
  );
}
function display(item: Backup) {
  return (
    new Date(item.created * 1000).toLocaleString("zh-TW") +
    " · " +
    (item.name.includes("-before-") ? "還原前" : "手動") +
    " · " +
    (item.size / 1048576).toFixed(1) +
    " MB" +
    (item.steam ? " · 帳號" : "") +
    (item.images ? " · 圖片" : "")
  );
}
export function Account({
  backup,
  busy,
  setBusy,
}: {
  backup: boolean;
  busy: boolean;
  setBusy: (b: boolean) => void;
}) {
  const [steam, store] = useState<Steam>(),
    [sid, id] = useState(""),
    [key, secret] = useState("");
  const [files, list] = useState<Backup[]>([]),
    [name, choose] = useState("");
  const [include, credentials] = useState(false),
    [images, cache] = useState(false),
    [restoreKey, restoreSteam] = useState(false);
  const [msg, tell] = useState(""),
    [error, fail] = useState(false);
  useEffect(() => {
    let live = true;
    async function load() {
      if (backup) {
        const items = await request<Backup[]>("backups");
        if (live) {
          list(items);
          choose(items[0]?.name || "");
        }
      } else {
        const config = await request<Steam>("steam");
        if (live) {
          store(config);
          id(config.sid);
        }
      }
    }
    load().catch((e) => {
      if (live) {
        tell(e.message);
        fail(true);
      }
    });
    return () => {
      live = false;
    };
  }, [backup]);
  async function run(action: string) {
    if (busy) return;
    if (
      action === "restore" &&
      !confirm(
        "確定還原 " +
          name +
          "？\n目前遊戲庫、個人紀錄、AI 分析與介面設定會被取代。程式會先自動備份目前狀態。" +
          (restoreKey
            ? "\n也會覆寫 .env 的 Steam ID 和 API Key。"
            : "\n不會變更 .env。"),
      )
    )
      return;
    if (
      action === "save" &&
      steam?.sid &&
      steam.sid !== sid.trim() &&
      !confirm(
        "變更 Steam ID 後，日後同步會將新帳號遊戲加入現有遊戲庫，舊資料仍保留。確定儲存？",
      )
    )
      return;
    setBusy(true);
    fail(false);
    tell("處理中，請稍候…");
    try {
      if (action === "test" || action === "save") {
        const save = action === "save";
        const result = await request<Steam & { count: number }>("steam", {
          sid: sid.trim(),
          key: key.trim(),
          save,
        });
        if (save) {
          store(result);
          id(result.sid);
          secret("");
          tell(
            "已儲存至 .env。若使用純本機模式，請至「本機掃描」切換至 API 模式。",
          );
        } else
          tell(
            "Steam 驗證成功，個人庫 " + result.count + " 款。尚未寫入變更。",
          );
      } else if (action === "backup") {
        const item = await request<Backup>("backup", {
          steam: include,
          images,
          prefs: prefs(),
        });
        list([item, ...files]);
        choose(item.name);
        restoreSteam(false);
        tell("已建立 " + item.name);
      } else if (action === "folder") {
        await request("folder", {});
        tell("已開啟備份資料夾。");
      } else {
        const data = await request<{
          prefs: Record<string, string>;
          before: string;
        }>("restore", { name, steam: restoreKey, prefs: prefs() });
        for (const k of keys) {
          if (k in data.prefs) localStorage.setItem(k, data.prefs[k]);
          else localStorage.removeItem(k);
        }
        localStorage.setItem("ge.hearts.migrated", "1");
        sessionStorage.removeItem("ge.sound");
        alert("還原完成，即將重新載入。\n還原前備份已保留在 " + data.before);
        location.reload();
      }
    } catch (e) {
      fail(true);
      tell((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account">
      <fieldset disabled={busy}>
        {!backup ? (
          <>
            <h3>
              <ShieldCheck />
              Steam 帳號
            </h3>
            <label>
              Steam ID
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={17}
                placeholder="17 位數 Steam ID"
                value={sid}
                disabled={!steam}
                onChange={(e) => {
                  id(e.target.value);
                  tell("");
                }}
              />
            </label>
            <label>
              Steam Web API Key
              <input
                type="password"
                autoComplete="new-password"
                spellCheck={false}
                maxLength={32}
                disabled={!steam}
                placeholder={
                  steam?.configured
                    ? "已設定 · 留空沿用原金鑰"
                    : "輸入 32 位金鑰"
                }
                value={key}
                onChange={(e) => {
                  secret(e.target.value);
                  tell("");
                }}
              />
            </label>
            <small>
              直接讀寫 Windows 使用者目錄中的
              .env。原金鑰不會傳回畫面。測試連線會向 Steam
              查詢個人庫，不會儲存或同步。
            </small>
            <footer>
              <button
                type="button"
                disabled={!steam}
                onClick={() => run("test")}
              >
                測試連線
              </button>
              <button
                type="button"
                className="primary"
                disabled={!steam}
                onClick={() => run("save")}
              >
                儲存 Steam 設定
              </button>
            </footer>
          </>
        ) : (
          <>
            <h3>
              <Archive />
              建立本機備份
            </h3>
            <small>
              包含遊戲庫、親友快照、收藏集、筆記、AI
              分析和已儲存的介面偏好。備份不含 Steam
              遊戲本體、遊戲存檔或通關時間資料庫。
            </small>
            <label>
              包含封面和截圖
              <input
                type="checkbox"
                checked={images}
                onChange={(e) => cache(e.target.checked)}
              />
            </label>
            <label>
              加密備份 Steam ID 和金鑰
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => credentials(e.target.checked)}
              />
            </label>
            <small>
              只有帳號欄位會用 Windows
              帳戶加密，請在原電腦同一帳戶還原。其他備份資料未加密，請勿公開。
            </small>
            <footer>
              <button type="button" onClick={() => run("folder")}>
                <FolderOpen />
                備份資料夾
              </button>
              <button
                className="primary"
                type="button"
                onClick={() => run("backup")}
              >
                立即備份
              </button>
            </footer>
            <h3>還原備份</h3>
            <select
              aria-label="選擇備份"
              value={name}
              onChange={(e) => {
                choose(e.target.value);
                restoreSteam(false);
                tell("");
              }}
            >
              {!files.length && <option value="">尚無備份</option>}
              {files.map((item) => (
                <option key={item.name} value={item.name}>
                  {display(item)}
                </option>
              ))}
            </select>
            <small>
              {name || "將原始 ZIP 放回 data/backups，再重開此頁即可選取。"}
            </small>
            <label>
              一併還原 Steam ID 和金鑰
              <input
                type="checkbox"
                checked={restoreKey}
                disabled={!files.find((item) => item.name === name)?.steam}
                onChange={(e) => restoreSteam(e.target.checked)}
              />
            </label>
            <small>
              還原前會自動建立一份備份。圖片只補缺檔。請只使用自己建立的 ZIP。
            </small>
            <button
              type="button"
              className="restore"
              disabled={!name}
              onClick={() => run("restore")}
            >
              還原所選備份
            </button>
          </>
        )}
      </fieldset>
      {msg && (
        <p className={error ? "red" : ""} role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
