import { Family, type FamilyRequest } from "./Family";
import { LocalScan } from "./LocalScan";
import type { Game } from "./model";
import { DataFolder } from "./DataFolder";
import { Account } from "./Account";
import { useState } from "react";
import { Settings2, Sparkles, Film, RotateCcw } from "lucide-react";
import { ModelOptions, type Status } from "./Intelligence";
import "./settings.css";

export const previewDefaults = {
  auto: true,
  delay: 500,
  interval: 3,
  sound: false,
};
export type Preferences = typeof previewDefaults;

export function Settings({
  reviewTab,
  refresh,
  prefs,
  job,
  apply,
  startFamily,
}: {
  reviewTab: boolean;
  refresh: (rows: Game[]) => void;
  prefs: Preferences;
  startFamily: (request: FamilyRequest) => void;
  job?: Status;
  apply: (p: Preferences) => void;
}) {
  const [tab, page] = useState(reviewTab ? "本機掃描" : "一般");
  const [busy, setBusy] = useState(false);
  const [draft, change] = useState(prefs);
  const [volume, setVolume] = useState(() =>
    Math.round((Number(localStorage.getItem("ge.volume")) || 0.45) * 100),
  );
  const [auto, enable] = useState(
    () => localStorage.getItem("ge.syncAI") === "true",
  );
  const [model, setModel] = useState(
    () => localStorage.getItem("ge.model") || "codex/gpt-6-luna",
  );
  function reset() {
    change(previewDefaults);
    setVolume(45);
    enable(false);
    setModel("codex/gpt-6-luna");
  }
  return (
    <div className="settings" aria-busy={busy}>
      <h2>
        <Settings2 />
        設定
      </h2>
      <div className="settingsTabs">
        {[
          "一般",
          "本機掃描",
          "Steam 帳號",
          "親友遊戲庫",
          "資料位置",
          "備份與還原",
        ].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            disabled={busy}
            onClick={() => page(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "一般" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            localStorage.setItem("ge.volume", String(volume / 100));
            localStorage.setItem("ge.model", model);
            localStorage.setItem("ge.syncAI", String(auto));
            sessionStorage.setItem("ge.sound", draft.sound ? "on" : "off");
            apply(draft);
          }}
        >
          <h3>
            <Film />
            遊戲預覽
          </h3>
          <label>
            自動播放影片或輪播截圖
            <input
              type="checkbox"
              checked={draft.auto}
              onChange={(e) => change({ ...draft, auto: e.target.checked })}
            />
          </label>
          <label>
            滑鼠停留時間
            <select
              disabled={!draft.auto}
              value={draft.delay}
              onChange={(e) => change({ ...draft, delay: +e.target.value })}
            >
              {[250, 500, 750, 1000, 1500, 2000].map((ms) => (
                <option key={ms} value={ms}>
                  {ms / 1000} 秒
                </option>
              ))}
            </select>
          </label>
          <label>
            截圖輪播間隔
            <select
              value={draft.interval}
              onChange={(e) => change({ ...draft, interval: +e.target.value })}
            >
              {[2, 3, 5, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n} 秒
                </option>
              ))}
            </select>
          </label>
          <label>
            預設開啟影片聲音
            <input
              type="checkbox"
              checked={draft.sound}
              onChange={(e) => change({ ...draft, sound: e.target.checked })}
            />
          </label>
          <label>
            影片音量
            <input
              aria-label="設定影片音量"
              type="range"
              min={1}
              max={100}
              value={volume}
              onChange={(e) => setVolume(+e.target.value)}
            />
            <output>{volume}%</output>
          </label>
          <small>若瀏覽器阻擋有聲播放，請點影片上的「開啟聲音」。</small>
          <h3>
            <Sparkles />
            本機 AI
          </h3>
          <label>
            同步後自動分析新遊戲
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => enable(e.target.checked)}
            />
          </label>
          <small>開啟後可能透過已登入的 CLI 傳送遊戲公開資料及消耗額度。</small>
          <label>
            預設模型
            <select
              aria-label="預設 AI 模型"
              disabled={!job}
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              {job ? (
                <ModelOptions job={job} />
              ) : (
                <option value={model}>{model}</option>
              )}
            </select>
          </label>
          <small>
            套用到智慧搜尋、推薦和後續批次分析。AI 面板與這裡共用同一個選擇。
          </small>
          <footer>
            <button type="button" onClick={reset}>
              <RotateCcw />
              還原預設值
            </button>
            <button className="primary" type="submit">
              儲存設定
            </button>
          </footer>
        </form>
      ) : tab === "資料位置" ? (
        <DataFolder busy={busy} wait={setBusy} />
      ) : tab === "本機掃描" ? (
        <LocalScan
          busy={busy}
          setBusy={setBusy}
          refresh={refresh}
          account={() => page("Steam 帳號")}
        />
      ) : tab === "親友遊戲庫" ? (
        <Family start={startFamily} />
      ) : (
        <Account
          key={tab}
          busy={busy}
          setBusy={setBusy}
          backup={tab === "備份與還原"}
        />
      )}
    </div>
  );
}
