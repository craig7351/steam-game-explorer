import type { FamilyRequest } from "./Family";
import {
  useEffect,
  useRef,
  useState,
  useImperativeHandle,
  type Ref,
} from "react";
import { RefreshCw, X, CheckCircle2, AlertCircle } from "lucide-react";
import type { Game } from "./model";
import "./steamSync.css";

type Update = {
  mode?: string;
  downloads?: boolean;
  review?: number;
  scanned?: number;
  scanWarning?: string;
  id?: string;
  running: boolean;
  stage: string;
  warning?: boolean;
  total?: number;
  processed?: number;
  completed?: number;
  paused?: boolean;
  eta?: number;
  added?: number;
  resumed?: number;
  analyzed?: number;
  aiCount?: number;
  names?: string[];
  model?: string;
  family?: string;
  shared?: number;
  overlap?: number;
  extra?: number;
  withdrawn?: number;
  familyUpdated?: boolean;
  owned?: number;
  finished?: number;
};

export function SteamSync({
  review,
  refresh,
  ref,
}: {
  review: () => void;
  ref: Ref<(request: FamilyRequest) => void>;
  refresh: (rows: Game[]) => void;
}) {
  const [job, setJob] = useState<Update>();
  const [open, show] = useState(false);
  const [error, fail] = useState("");
  const [sending, send] = useState(false);
  const [pausing, pause] = useState(false);
  const revision = useRef("");
  async function stop() {
    pause(true);
    try {
      const res = await fetch("/api/sync/pause", {
        method: "POST",
        headers: { "X-Game-Explorer": "1" },
      });
      if (!res.ok) throw Error();
    } catch {
      pause(false);
      fail("無法暫停，若 AI 已開始請至 AI 面板操作。");
    }
  }
  const last = useRef<string | undefined>(undefined);
  const timer = useRef(0);
  const serial = useRef(0);
  const busy = sending || job?.running;
  useImperativeHandle(ref, () => (request) => {
    if (busy) {
      show(true);
      fail("已有同步工作，請完成後再匯入親友庫。");
      return;
    }
    check(true, request);
  });
  async function check(start = false, family?: FamilyRequest) {
    const seq = ++serial.current;
    clearTimeout(timer.current);
    if (start) {
      fail("");
      setJob(undefined);
      show(true);
      send(true);
    }
    let poll = false;
    try {
      const [provider, model] = (
        localStorage.getItem("ge.model") || "codex/gpt-6-luna"
      ).split("/");
      const res = await fetch(
        family ? "/api/sync/family" : "/api/sync",
        start
          ? {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Game-Explorer": "1",
              },
              body: JSON.stringify({
                ...family,
                provider,
                model,
                auto: localStorage.getItem("ge.syncAI") === "true",
              }),
            }
          : { cache: "no-store" },
      );
      if (seq !== serial.current) return;
      if (!res.ok && res.status !== 409) {
        const msg = await res.json().catch(() => ({}));
        throw Error(
          res.status === 404
            ? "請啟動新版 GameExplorer.exe 或 GameExplorer.cmd"
            : typeof msg.detail === "string"
              ? msg.detail
              : "無法啟動同步",
        );
      }
      if (res.status === 409) {
        setJob({ running: true, stage: "另一個視窗正在同步" });
        poll = true;
        return;
      }
      const next: Update = await res.json();
      if (seq !== serial.current) return;
      setJob(next);
      fail("");
      poll = next.running;
      if (!next.running) pause(false);
      const justStarted = sessionStorage.getItem("ge.justStarted");
      if (justStarted || (next.paused && seq === 1)) {
        show(true);
        sessionStorage.removeItem("ge.justStarted");
      }
      if (next.running) {
        if (last.current !== next.id) show(true);
        last.current = next.id;
      }
      const version = [next.id, next.processed].join("/");
      if (
        next.id &&
        ((next.running &&
          next.total !== undefined &&
          revision.current !== version) ||
          (!next.running && (justStarted || last.current || seq > 1)))
      ) {
        const response = await fetch("/api/games", { cache: "no-store" });
        if (!response.ok) throw Error("請重新開啟遊戲庫以載入最新資料");
        const data = await response.json();
        if (seq !== serial.current) return;
        refresh(data);
        revision.current = version;
        if (!next.running) {
          last.current = undefined;
          show(true);
        }
      }
    } catch (e) {
      if (seq === serial.current) {
        fail(
          e instanceof TypeError
            ? "無法連線到本機同步服務"
            : (e as Error).message,
        );
        poll = !!last.current;
      }
    } finally {
      if (seq === serial.current) {
        send(false);
        if (poll) timer.current = window.setTimeout(() => check(), 1200);
      }
    }
  }
  useEffect(() => {
    check();
    return () => {
      ++serial.current;
      clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    if (
      !open ||
      busy ||
      job?.warning ||
      job?.review ||
      job?.scanWarning ||
      error ||
      job?.added
    )
      return;
    const id = window.setTimeout(() => show(false), 6500);
    return () => clearTimeout(id);
  }, [open, busy, job, error]);
  const date = job?.finished
    ? new Date(job.finished * 1000).toLocaleString("zh-TW")
    : "";
  return (
    <>
      <button
        className="steamSync"
        aria-label="同步 Steam 遊戲庫"
        title={["同步 Steam 遊戲庫", date && "上次同步 " + date]
          .filter(Boolean)
          .join("\n")}
        onClick={() => (busy ? show(true) : check(true))}
      >
        <RefreshCw className={busy ? "syncSpin" : ""} />
        <span>{busy ? "同步中" : "同步"}</span>
      </button>
      {open && (
        <section className="syncReport" role="status" aria-live="polite">
          <div>
            {error || job?.warning ? (
              <AlertCircle className="syncWarn" />
            ) : busy ? (
              <RefreshCw className="syncSpin" />
            ) : (
              <CheckCircle2 className="syncOk" />
            )}
            <b>{error || (sending ? "準備同步…" : job?.stage)}</b>
            <button aria-label="收起同步進度" onClick={() => show(false)}>
              <X />
            </button>
          </div>
          {busy && !job?.aiCount && (
            <button className="pauseDownload" disabled={pausing} onClick={stop}>
              {pausing ? "正在暫停…" : "暫停同步"}
            </button>
          )}
          {job?.paused && !busy && (
            <button className="pauseDownload" onClick={() => check(true)}>
              繼續同步
            </button>
          )}
          {!!job?.total && (
            <>
              <progress max={job.total} value={job.processed || 0} />
              <p>
                已處理 {job.processed || 0} / {job.total} 款 · 成功{" "}
                {job.completed || 0} 款{" "}
                {busy && job.eta
                  ? " · 約剩 " + Math.ceil(job.eta / 60) + " 分鐘"
                  : ""}
              </p>
            </>
          )}
          {!sending && job?.owned !== undefined && (
            <>
              {job.mode !== "local" && (
                <p>
                  個人庫 {job.owned} 款 ·{" "}
                  {job.family ? "親友快照 " + job.family : "未套用親友快照"}
                </p>
              )}
              {job.scanned !== undefined && (
                <>
                  <p>
                    本機掃描 {job.scanned} 款 · 待確認 {job.review || 0} 款
                  </p>
                  {!busy && (
                    <button
                      className="pauseDownload"
                      onClick={() => {
                        show(false);
                        review();
                      }}
                    >
                      檢查本機遊戲
                    </button>
                  )}
                </>
              )}
              {job.scanWarning && <small>{job.scanWarning}</small>}
              {!!job.family && (
                <p>
                  {job.familyUpdated ? "已更新" : "沿用快照"} · 共享{" "}
                  {job.shared} 款 · 重疊 {job.overlap} 款 · 僅親友 {job.extra}{" "}
                  款
                  {job.withdrawn ? " · 退出共享 " + job.withdrawn + " 款" : ""}
                </p>
              )}
              <p>
                新增 {job.added || 0} 款
                {job.resumed ? " · 接續 " + job.resumed + " 款" : ""} ·{" "}
                {job.downloads === false
                  ? "離線同步"
                  : busy && job.aiCount
                    ? "AI 處理中 " + job.aiCount + " 款"
                    : "AI 完成 " + (job.analyzed || 0) + " 款"}
              </p>
              {!!job.names?.length && (
                <ul>
                  {job.names.map((name, i) => (
                    <li key={i}>{name}</li>
                  ))}
                  {(job.added || 0) > 20 && (
                    <li>另有 {(job.added || 0) - 20} 款</li>
                  )}
                </ul>
              )}
            </>
          )}
          <small>
            {busy ? "可繼續瀏覽，請保持程式開啟。" : date}
            {job?.aiCount ? " · " + job.model : ""}
          </small>
        </section>
      )}
    </>
  );
}
