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
import { Account } from "./Account";
import { ModelOptions, type Status } from "./Intelligence";
import "./welcome.css";

export type SetupInfo = {
  path: string;
  alternate: string | null;
  free: number;
  ready: boolean;
  count: number;
};
const steps = [
  { name: "Steam 帳號", icon: ShieldCheck },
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
  const path = alternate ? info.alternate : info.path;
  const [provider, engine] = model.split("/");
  async function next() {
    if (busy) return;
    fail("");
    if (step === 1 || step === 2) {
      go(step + 1);
      return;
    }
    if (
      !/^\d{17}$/.test(sid.trim()) ||
      !/^([A-Fa-f0-9]{32})$/.test(key.trim())
    ) {
      fail("請輸入 17 位 Steam ID 和 32 位十六進位 API Key。");
      return;
    }
    wait(true);
    try {
      const result = await fetch(
        step === 0 ? "/api/settings/steam" : "/api/setup",
        {
          method: "POST",
          headers: {
            "X-Game-Explorer": "1",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sid: sid.trim(),
            key: key.trim(),
            alternate,
            auto,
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
        go(1);
      } else {
        localStorage.setItem("ge.syncAI", String(auto));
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
            <div className="welcomeStep">首次設定　{step + 1} / 4</div>
            {step === 0 && (
              <>
                <h1>連接你的 Steam 遊戲庫</h1>
                <p>
                  使用自己的 Steam Web API Key 讀取遊戲清單與遊玩時間。無需提供
                  Steam 密碼。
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
            {step === 1 && (
              <>
                <h1>找到 {count.toLocaleString()} 款遊戲</h1>
                <p>
                  {count
                    ? "選擇遊戲庫資料庫、圖片快取與備份的位置。遊戲本體不會被下載。"
                    : "Steam 回傳空清單。你仍可建立遊戲庫，稍後再按同步。"}
                </p>
                <button
                  type="button"
                  className={"storage " + (!alternate ? "chosen" : "")}
                  onClick={() => choose(false)}
                >
                  <b>個人資料夾 · 建議</b>
                  <small>{info.path}</small>
                  <small>剩餘 {(info.free / 1073741824).toFixed(1)} GB</small>
                </button>
                {info.alternate && (
                  <button
                    type="button"
                    className={"storage " + (alternate ? "chosen" : "")}
                    onClick={() => choose(true)}
                  >
                    <b>與程式放在同一磁碟</b>
                    <small>{info.alternate}</small>
                  </button>
                )}
                <small>
                  資料保存在本機。請選擇可寫入、長期保留且不與他人共用的位置。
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
                  <b>個人遊戲庫</b>
                  {count.toLocaleString()} 款<b>儲存位置</b>
                  <span>{path}</span>
                  <b>自動 AI 分析</b>
                  {auto ? engine : "關閉"}
                </div>
                <small>
                  Steam
                  個人清單未必包含親友分享的遊戲。商店介紹、評論與媒體可用性依
                  Steam 回應而定。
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
                    go(step - 1);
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
                  ? "正在連線…"
                  : step === 0
                    ? "驗證遊戲庫"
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
