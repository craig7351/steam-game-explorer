import { useState, useEffect } from "react";
import {
  Gamepad2,
  ShieldCheck,
  Database,
  Sparkles,
  Check,
  ArrowRight,
  CloudDownload,
  ArchiveRestore,
  ExternalLink,
  ChevronLeft,
} from "lucide-react";
import {
  pickFolder,
  openDataFolder as openFolder,
  type Folder,
} from "./DataFolder";
import { FolderOpen } from "lucide-react";
import { Account } from "./Account";
import { ModelOptions, type Status } from "./Intelligence";
import "./welcome.css";

export type SetupInfo = {
  picker: boolean;
  missing: boolean;
  path: string;
  alternate: string | null;
  free: number;
  ready: boolean;
  count: number;
};
const steps = [
  { name: "同步方式", icon: ShieldCheck },
  { name: "資料位置", icon: Database },
  { name: "AI 分析", icon: Sparkles },
  { name: "開始同步", icon: CloudDownload },
];
export function Welcome({
  info,
  ready,
}: {
  info: SetupInfo;
  ready: () => void;
}) {
  const [step, go] = useState(0),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [restore, backup] = useState(false);
  const [local, setLocalMode] = useState(true);
  const [downloads, setDownloads] = useState(false);
  const [review, setReview] = useState(0);
  const offline = local && !downloads;
  const [sid, id] = useState(""),
    [key, secret] = useState(""),
    [count, total] = useState(0),
    [alternate, choose] = useState(false);
  const [ai, load] = useState<Status>(),
    [auto, enable] = useState(false),
    [model, pick] = useState("codex/gpt-6-luna");
  useEffect(() => {
    fetch("/api/ai/status")
      .then((r) => r.json())
      .then((s) => {
        load(s);
        const found = Object.keys(s.models).find((p) => s.available[p]);
        if (found) pick(found + "/" + s.models[found][0]);
      })
      .catch(() => {});
  }, []);
  const [folder, selectFolder] = useState<Folder | null>(null);
  const path = folder?.path ?? (alternate ? info.alternate : info.path);
  async function browse() {
    wait(true);
    fail("");
    try {
      const next = await pickFolder();
      if (!next) return;
      if (next.count !== null) {
        if (
          window.confirm(
            "找到 " +
              next.count +
              " 款遊戲，直接開啟這個資料夾嗎？\n" +
              next.path +
              "\n不會合併資料。",
          )
        )
          await openFolder(next);
      } else {
        selectFolder(next);
        choose(false);
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const browseButton = info.picker && (
    <button
      type="button"
      className="folderPick"
      disabled={busy}
      onClick={browse}
    >
      <FolderOpen size={18} />
      <span>
        {folder ? "已選擇 " + folder.path : "手動指定資料夾或開啟現有遊戲庫"}
      </span>
    </button>
  );
  const [provider, engine] = model.split("/");
  async function next() {
    if (busy) return;
    fail("");
    if (step === 1 && offline) {
      go(3);
      return;
    }
    if (step === 1 || step === 2) {
      go(step + 1);
      return;
    }
    if (
      !local &&
      (!/^\d{17}$/.test(sid.trim()) || !/^([A-Fa-f0-9]{32})$/.test(key.trim()))
    ) {
      fail("請輸入 17 位 Steam ID 和 32 位十六進位 API Key。");
      return;
    }
    wait(true);
    try {
      const result = await fetch(
        step === 0
          ? local
            ? "/api/local/preview"
            : "/api/settings/steam"
          : "/api/setup",
        {
          method: "POST",
          headers: {
            "X-Game-Explorer": "1",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            mode: local ? "local" : "api",
            downloads,
            sid: local ? "" : sid.trim(),
            key: local ? "" : key.trim(),
            alternate,
            folder: folder?.token,
            auto: auto && !offline,
            provider,
            model: engine,
          }),
        },
      );
      const data = await result.json();
      if (!result.ok)
        throw Error(
          typeof data.detail === "string"
            ? data.detail
            : "請確認 Steam 設定後重試。",
        );
      if (step === 0) {
        total(data.count);
        setReview(data.review || 0);
        go(1);
      } else {
        localStorage.setItem("ge.syncAI", String(auto && !offline));
        localStorage.setItem("ge.model", model);
        sessionStorage.setItem("ge.justStarted", "1");
        secret("");
        ready();
      }
    } catch (e) {
      fail(
        e instanceof TypeError
          ? "無法連線到本機服務，請重新開啟程式。"
          : (e as Error).message,
      );
    } finally {
      wait(false);
    }
  }
  return (
    <main className="welcome">
      <section>
        <aside>
          <div className="brand">
            <Gamepad2 />
            Game<span>Explorer</span>
          </div>
          <div className="welcomeSteps">
            {steps.map(({ icon: Icon, name }, i) => (
              <div
                key={name}
                hidden={offline && i === 2}
                className={
                  !restore && step === i
                    ? "now"
                    : !restore && step > i
                      ? "past"
                      : ""
                }
              >
                <span>{!restore && step > i ? <Check /> : <Icon />}</span>
                {name}
              </div>
            ))}
          </div>
          <button
            disabled={busy}
            onClick={() => {
              backup(!restore);
              fail("");
            }}
          >
            {restore ? <ChevronLeft /> : <ArchiveRestore />}
            {restore ? "返回設定" : "從備份還原"}
          </button>
        </aside>
        {restore ? (
          <div className="welcomeBody settings">
            <h2>從備份開始</h2>
            <small>
              按「備份資料夾」，放入 Game Explorer 的原始
              ZIP，返回設定後再進入本頁重新整理。
            </small>
            <Account backup busy={busy} setBusy={wait} />
          </div>
        ) : (
          <form
            className="welcomeBody"
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <div className="welcomeStep">
              首次設定　{offline && step === 3 ? 3 : step + 1} /{" "}
              {offline ? 3 : 4}
            </div>
            {step === 0 && (
              <>
                <h1>連接你的 Steam 遊戲庫</h1>
                {info.missing && (
                  <small className="folderNotice">
                    找不到原本的資料夾。可以重新設定，或選擇已移動的遊戲庫。
                  </small>
                )}
                {browseButton}
                <div className="modeSwitch">
                  <button
                    type="button"
                    aria-pressed={local}
                    disabled={busy}
                    onClick={() => {
                      setLocalMode(true);
                      fail("");
                      secret("");
                    }}
                  >
                    純本機掃描
                  </button>
                  <button
                    type="button"
                    aria-pressed={!local}
                    disabled={busy}
                    onClick={() => {
                      setLocalMode(false);
                      fail("");
                    }}
                  >
                    本機 + API Key
                  </button>
                </div>
                {local ? (
                  <>
                    <p>
                      從這台電腦的 Steam
                      快取讀取遊戲和封面，不用登入或提供金鑰。共用電腦可能包含其他帳號的遊戲，掃描結果不代表目前擁有的授權。
                    </p>
                    <label className="autoChoice">
                      <input
                        type="checkbox"
                        checked={downloads}
                        onChange={(e) => setDownloads(e.target.checked)}
                      />
                      連線下載商店介紹、評價與預覽媒體
                    </label>
                    <small>
                      {downloads
                        ? "同步時會將遊戲 AppID 傳給 Steam 公開商店服務，無需 API Key。"
                        : "預設離線同步。之後可在設定開啟商店資料下載。"}{" "}
                      疑似遊戲會放在「待確認」，由你決定是否加入。
                    </small>
                  </>
                ) : (
                  <>
                    <p>
                      同時掃描本機快取，使用自己的 Steam Web API Key
                      讀取遊戲清單與遊玩時間。無需提供 Steam 密碼。
                    </p>
                    <label>
                      Steam ID{" "}
                      <input
                        inputMode="numeric"
                        disabled={busy}
                        required
                        autoComplete="off"
                        placeholder="17 位數的 SteamID64"
                        value={sid}
                        onChange={(e) => id(e.target.value.trim())}
                      />
                    </label>
                    <label>
                      Steam Web API Key
                      <input
                        type="password"
                        disabled={busy}
                        required
                        autoComplete="new-password"
                        spellCheck={false}
                        placeholder="32 位英數字金鑰"
                        value={key}
                        onChange={(e) => secret(e.target.value.trim())}
                      />
                    </label>
                    <div className="helpLinks">
                      <a
                        target="_blank"
                        rel="noreferrer"
                        href="https://store.steampowered.com/account/"
                      >
                        查看帳戶資訊 <ExternalLink />
                      </a>
                      <a
                        target="_blank"
                        rel="noreferrer"
                        href="https://steamcommunity.com/dev/apikey"
                      >
                        取得 API Key <ExternalLink />
                      </a>
                    </div>
                    <small>
                      驗證只向 Steam 查詢。開始同步後，帳號與金鑰才會存入目前
                      Windows 使用者目錄中的 .env 明文檔案，請勿分享。
                    </small>
                  </>
                )}
              </>
            )}
            {step === 1 && (
              <>
                <h1>找到 {count.toLocaleString()} 款遊戲</h1>
                {local && (
                  <small>另有 {review} 款待確認，掃描完成後可逐一檢查。</small>
                )}
                <p>
                  {count || local
                    ? "選擇遊戲庫資料庫、圖片快取與備份的位置。遊戲本體不會被下載。"
                    : "Steam 回傳空清單。你仍可建立遊戲庫，稍後再按同步。"}
                </p>
                <button
                  type="button"
                  className={
                    "storage " + (!folder && !alternate ? "chosen" : "")
                  }
                  onClick={() => {
                    selectFolder(null);
                    choose(false);
                  }}
                >
                  <b>目前位置 · 預設</b>
                  <small>{info.path}</small>
                  <small>剩餘 {(info.free / 1073741824).toFixed(1)} GB</small>
                </button>
                {info.alternate && (
                  <button
                    type="button"
                    className={"storage " + (alternate ? "chosen" : "")}
                    onClick={() => {
                      selectFolder(null);
                      choose(true);
                    }}
                  >
                    <b>與程式放在同一磁碟</b>
                    <small>{info.alternate}</small>
                  </button>
                )}
                {browseButton}
                <small>
                  資料保存在本機。請選擇可寫入、長期保留且不與他人共用的位置。手動指定的資料夾會直接用來存放資料庫。
                </small>
              </>
            )}
            {step === 2 && (
              <>
                <h1>要自動分析新遊戲嗎？</h1>
                <p>
                  可以直接跳過。瀏覽、篩選、影片、收藏和相似遊戲都能獨立使用。
                </p>
                <label className="autoChoice">
                  <input
                    type="checkbox"
                    checked={auto}
                    disabled={!ai || !Object.values(ai.available).some(Boolean)}
                    onChange={(e) => enable(e.target.checked)}
                  />
                  自動產生繁中摘要與機制分類
                </label>
                {ai && (
                  <select
                    aria-label="選擇 AI 模型"
                    value={model}
                    disabled={!auto}
                    onChange={(e) => pick(e.target.value)}
                  >
                    <ModelOptions job={ai} />
                  </select>
                )}
                <small>
                  {!ai || !Object.values(ai.available).some(Boolean)
                    ? "未偵測到支援的 CLI。可在安裝並登入後於設定開啟。"
                    : "使用本機 CLI 的既有登入，遊戲名稱、AppID、簡介與標籤可能送往雲端，會消耗你的模型額度。請先確認已登入。"}
                </small>
              </>
            )}
            {step === 3 && (
              <>
                <h1>準備建立遊戲庫</h1>
                <p>同步期間可先瀏覽已下載的遊戲，或暫停後再繼續。</p>
                <div className="setupSummary">
                  <b>{local ? "本機候選" : "API 個人遊戲庫"}</b>
                  {count.toLocaleString()} 款<b>儲存位置</b>
                  <span>{path}</span>
                  <b>商店資料下載</b>
                  {offline ? "關閉" : "開啟"}
                  {!offline && (
                    <>
                      <b>自動 AI 分析</b>
                      {auto ? engine : "關閉"}
                    </>
                  )}
                </div>
                <small>
                  {local
                    ? "本機來源為推測值。可在「設定 → 本機掃描」調整清單。"
                    : "同步時另比對本機快取。親友來源需從親友快照確認。"}
                </small>
              </>
            )}
            {error && <div role="alert">{error}</div>}
            <footer>
              {step > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    fail("");
                    go(offline && step === 3 ? 1 : step - 1);
                  }}
                >
                  上一步
                </button>
              )}
              <button
                className="primary"
                type="submit"
                disabled={
                  busy || (step === 2 && auto && !ai?.available[provider])
                }
              >
                {busy
                  ? local
                    ? "正在掃描…"
                    : "正在連線…"
                  : step === 0
                    ? local
                      ? "掃描本機遊戲庫"
                      : "驗證遊戲庫"
                    : step === 3
                      ? "開始同步"
                      : "下一步"}
                <ArrowRight />
              </button>
            </footer>
          </form>
        )}
      </section>
    </main>
  );
}
