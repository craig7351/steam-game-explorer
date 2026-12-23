import { useEffect, useState } from "react";
import { Users, FolderOpen } from "lucide-react";
export type FamilyRequest = { data: object };
type Info = {
  local?: boolean;
  configured: boolean;
  date: string | null;
  count: number;
};
export function Family({ start }: { start: (request: FamilyRequest) => void }) {
  const [info, setInfo] = useState<Info>();
  const [error, setError] = useState("");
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
      .catch(() => setError("無法載入親友資料，請重試。"));
  }, []);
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
        ) : info.local ? (
          "目前使用純本機掃描"
        ) : (
          "尚未匯入親友快照"
        )}
      </div>
      <small>
        純本機掃描會找出可能共享的遊戲，不需登入 Steam。到「設定 →
        本機掃描」檢查候選項目。快取無法確認即時授權或區分雙方都擁有的遊戲。
      </small>
      <h3>
        <FolderOpen />
        從檔案匯入
      </h3>
      <small>
        選取同一個 Steam 帳號的 Game Explorer
        快照（results/family.json）。匯入後會取代舊快照並同步個人庫。快照只反映儲存當時的清單。
        {info &&
          !info.configured &&
          (info.local
            ? "請先在「本機掃描」切換至本機 + API Key。"
            : "請先在「Steam 帳號」設定 Steam ID 和 API Key。")}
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
        <button className="primary" onClick={() => start({ data: file })}>
          匯入 {file.date} 的 {file.included} 款並同步
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
