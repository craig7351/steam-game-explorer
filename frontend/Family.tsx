import { useEffect, useState } from "react";
import { Users, FolderOpen, RefreshCw } from "lucide-react";
export type FamilyRequest = { online: true } | { online: false; data: object };
type Info = {
  desktop: boolean;
  configured: boolean;
  date: string | null;
  count: number;
};
export function Family({ start }: { start: (request: FamilyRequest) => void }) {
  const [info, setInfo] = useState<Info>();
  const [error, setError] = useState("");
  const [auto, setAuto] = useState(
    () => localStorage.getItem("ge.family") === "true",
  );
  const [file, setFile] = useState<{
    included: number;
    date: string;
    rows: unknown[];
  }>();
  useEffect(() => {
    fetch("/api/sync/family", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setInfo)
      .catch(() => setError("無法載入親友資料，請確認程式版本。"));
  }, []);
  const online = info?.desktop && info.configured;
  return (
    <div className="familyPanel">
      <h3>
        <Users />
        Steam 親友遊戲庫
      </h3>
      <div className="familyInfo">
        {!info ? (
          "正在讀取…"
        ) : info.count ? (
          <>
            <strong>{info.count.toLocaleString()} 款共享遊戲</strong>
            <span>{info.date}</span>
          </>
        ) : (
          "尚未匯入親友遊戲"
        )}
      </div>
      <small>
        {!info
          ? ""
          : !info.configured
            ? "請先在「Steam 帳號」儲存並驗證個人帳號。"
            : !info.desktop
              ? "請開啟 Windows 桌面版進行線上同步，或在下方匯入快照。"
              : "首次使用請在彈出的 Steam 官方頁面登入本人帳號。程式只讀取「包含的遊戲」，請等視窗自動關閉。關閉視窗可取消。"}
      </small>
      <label>
        按頂端「同步」時一併更新親友庫
        <input
          type="checkbox"
          disabled={!online}
          checked={auto && !!online}
          onChange={(e) => {
            setAuto(e.target.checked);
            localStorage.setItem("ge.family", String(e.target.checked));
          }}
        />
      </label>
      <button
        className="primary"
        disabled={!online}
        onClick={() => start({ online: true })}
      >
        <RefreshCw />
        立即同步個人與親友庫
      </button>
      <small>
        清單不完整時保留舊資料。已退出共享的遊戲會從親友庫移除，個人擁有的遊戲、收藏與筆記都會保留。
      </small>
      <h3>
        <FolderOpen />
        從檔案匯入
      </h3>
      <small>
        選取同一個 Steam 帳號的 Game Explorer
        快照（results/family.json）。匯入後會取代舊快照並同步個人庫。
      </small>
      <input
        type="file"
        accept=".json"
        aria-label="選擇親友快照"
        disabled={!info?.configured}
        onChange={async (e) => {
          setFile(undefined);
          setError("");
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            if (f.size > 16 * 1024 * 1024) throw Error();
            const data = JSON.parse(await f.text());
            if (
              !Array.isArray(data.rows) ||
              data.rows.length !== data.included ||
              !data.included ||
              typeof data.date !== "string" ||
              typeof data.account !== "string"
            )
              throw Error();
            setFile(data);
          } catch {
            setError("請選擇有效的 family.json 快照（上限 16 MB）。");
          }
        }}
      />
      {file && (
        <button
          className="primary"
          onClick={() => start({ online: false, data: file })}
        >
          匯入 {file.date} 的 {file.included} 款並同步
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
