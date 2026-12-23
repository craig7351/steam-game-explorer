import { useEffect, useState } from "react";
import type { Game } from "./model";
import { Monitor, ListChecks, Search } from "lucide-react";
import "./localScan.css";

type Item = {
  app: number;
  name: string;
  reason: string | null;
  hint: string | null;
  played: number | null;
  included: number;
  decision: string | null;
  present: number;
};
type Info = {
  mode: "local" | "api" | "legacy";
  downloads: boolean;
  rows: Item[];
};
const reasons: Record<string, string> = {
  package_zero_only: "僅見於預設套件",
  expired_package: "套件可能已到期",
  on_demand_no_playtime: "隨選套件，未見遊玩紀錄",
  restricted_no_art: "有分享限制，缺少封面",
  restricted_no_hub_or_playtime: "有分享限制，未見社群或遊玩紀錄",
};
async function request(path = "", body?: object) {
  const r = await fetch(
    "/api/local" + path,
    body
      ? {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Game-Explorer": "1",
          },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await r.json();
  if (!r.ok)
    throw Error(
      typeof data.detail === "string" ? data.detail : "無法更新本機設定",
    );
  return data;
}
export function LocalScan({
  refresh,
  busy,
  setBusy,
  account,
}: {
  refresh: (rows: Game[]) => void;
  busy: boolean;
  setBusy: (b: boolean) => void;
  account: () => void;
}) {
  const [info, set] = useState<Info>();
  const [tab, select] = useState(0),
    [query, search] = useState(""),
    [msg, tell] = useState(""),
    [limit, more] = useState(40);
  useEffect(() => {
    request()
      .then(set)
      .catch(() => tell("無法載入掃描設定。"));
  }, []);
  async function save(path: string, body: object) {
    setBusy(true);
    tell("");
    try {
      const next = await request(path, body);
      set((prev) => prev && { ...prev, ...next });
      if (next.rows) {
        const response = await fetch("/api/games", { cache: "no-store" });
        if (!response.ok) throw Error("清單已更新，請重新開啟遊戲庫。");
        refresh(await response.json());
        tell("已記住選擇。需要下載的商店資料會在下次同步時補齊。");
      } else {
        const response = await fetch("/api/games", { cache: "no-store" });
        if (response.ok) refresh(await response.json());
        tell("已儲存。按主畫面的「同步」套用新方式。");
      }
    } catch (e) {
      tell((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!info) return <small>{msg || "讀取中…"}</small>;
  const local = info.mode === "local";
  const groups = [
    info.rows.filter((r) => r.reason && !r.decision),
    info.rows.filter((r) => r.included && (!r.reason || r.decision)),
    info.rows.filter((r) => r.decision === "ignore"),
  ];
  const rows = groups[tab].filter((r) =>
    (r.name + " " + r.app).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="localScan">
      <h3>
        <Monitor />
        同步方式
      </h3>
      <div className="modeSwitch">
        {["純本機掃描", "本機 + API Key"].map((label, i) => (
          <button
            key={label}
            disabled={busy || (i === 0 ? local : info.mode === "api")}
            aria-pressed={i === 0 ? local : info.mode === "api"}
            onClick={() =>
              save("/options", { mode: i ? "api" : "local", downloads: !!i })
            }
          >
            {label}
          </button>
        ))}
      </div>
      {local ? (
        <>
          <small>
            掃描這台電腦的 Steam
            快取，可能包含其他帳號的紀錄。切換模式會保留原有金鑰與遊戲。
          </small>
          <label>
            下載商店資料與媒體
            <input
              type="checkbox"
              disabled={busy}
              checked={info.downloads}
              onChange={(e) =>
                save("/options", { mode: "local", downloads: e.target.checked })
              }
            />
          </label>
          <small>
            {info.downloads
              ? "會向 Steam 查詢遊戲 AppID、評價與媒體，並沿用自動 AI 設定。"
              : "同步只讀本機，不連線下載或啟動 AI。"}
          </small>
        </>
      ) : (
        <small>
          {info.mode === "legacy"
            ? "目前沿用原本的 API 同步。選擇上方模式即可加入本機掃描。"
            : "API 核對個人遊戲與時間，另掃描本機快取。親友授權需另以快照確認。"}
        </small>
      )}
      <button className="accountLink" disabled={busy} onClick={account}>
        設定 Steam ID 與 API Key →
      </button>
      {msg && <small role="status">{msg}</small>}
      <h3>
        <ListChecks />
        本機遊戲確認
      </h3>
      <small>
        僅列出沒有 API
        或親友快照確認的項目。忽略會從遊戲庫隱藏，保留收藏與筆記。
      </small>
      <div className="reviewTabs">
        {["待確認", "已加入", "已忽略"].map((label, i) => (
          <button
            key={label}
            aria-pressed={tab === i}
            onClick={() => {
              select(i);
              search("");
              more(40);
            }}
          >
            {label} {groups[i].length}
          </button>
        ))}
      </div>
      <div className="reviewFind">
        <Search size={16} />
        <input
          aria-label="搜尋本機候選"
          placeholder="搜尋遊戲或 AppID"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            more(40);
          }}
        />
      </div>
      <div className="reviewList">
        {rows.slice(0, limit).map((r) => (
          <div key={r.app}>
            <div>
              <b>{r.name}</b>
              <small>
                #{r.app} ·{" "}
                {!r.present
                  ? "本次未偵測"
                  : r.reason
                    ? reasons[r.reason]
                    : r.hint === "family_possible"
                      ? "可能共享"
                      : "可能僅個人"}
                {r.played ? " · 玩過" : ""}
              </small>
            </div>
            {!r.included && (
              <button
                disabled={busy}
                onClick={() =>
                  save("/decision", { app: r.app, action: "include" })
                }
              >
                {tab === 2 ? "還原" : "加入"}
              </button>
            )}
            {tab !== 2 && (
              <button
                disabled={busy}
                onClick={() =>
                  save("/decision", { app: r.app, action: "ignore" })
                }
              >
                忽略
              </button>
            )}
          </div>
        ))}
        {!rows.length && (
          <small>{query ? "查無符合項目" : "目前沒有這類遊戲"}</small>
        )}
        {rows.length > limit && (
          <button onClick={() => more(limit + 40)}>顯示更多</button>
        )}
      </div>
    </div>
  );
}
