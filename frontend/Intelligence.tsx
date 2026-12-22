import { useEffect, useState, useRef } from "react";
import {
  Sparkles,
  Layers3,
  Check,
  Play,
  Pause,
  RefreshCw,
  Search,
} from "lucide-react";
import { defaults, type Filters, type Game, norm } from "./model";
import "./intelligence.css";

type Analysis = {
  summary: string;
  mechanics: string[];
  model: string;
  provider: string;
};
export type Catalog = Record<number, Analysis>;
export type Status = {
  mode: string;
  provider: string;
  model: string;
  size: number;
  info: string;
  counts: Record<string, number>;
  total: number;
  failures: number[];
  models: Record<string, string[]>;
  available: Record<string, boolean>;
  mechanics: string[];
  revision?: number;
};
type Intent = {
  include: string[];
  exclude: string[];
  any_of: boolean;
  score: number;
  reviews: number;
  single: boolean;
  traditional: boolean;
  unplayed: boolean;
};

async function call<T>(route: string, body?: object): Promise<T> {
  const res = await fetch(
    "/api/ai/" + route,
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
  if (!res.ok) {
    const info = await res.json().catch(() => ({}));
    throw Error(
      typeof info.detail === "string" ? info.detail : "無法連線到本機 AI 服務",
    );
  }
  return res.json();
}

export function useAI(open: boolean, games: Game[]) {
  const [catalog, store] = useState<Catalog>({});
  const [job, update] = useState<Status>();
  const [error, notify] = useState("");
  const version = useRef("");
  useEffect(() => {
    let closed = false,
      timer = 0;
    async function poll() {
      let next = open ? 2200 : 20000;
      try {
        const s = await call<Status>("status");
        if (closed) return;
        update(s);
        notify("");
        const key = [s.total, s.revision].join(":");
        if (key !== version.current) {
          const data = await call<Catalog>("catalog");
          if (!closed) {
            store(data);
            version.current = key;
          }
        }
        if (s.mode === "running") next = open ? 2000 : 6000;
      } catch {
        if (!closed)
          notify(
            "無法讀取 AI 資料，請確認已啟動新版 GameExplorer.exe 或 GameExplorer.cmd。",
          );
      }
      if (!closed) timer = window.setTimeout(poll, next);
    }
    poll();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [open, games]);
  return { catalog, job, update, error };
}

const aliases: Record<string, string[]> = {
  基地建造: ["建造", "基地建設", "建造基地"],
  自動化: ["自動化生產", "工廠自動化"],
  裝備掉落: ["刷寶", "刷裝", "打寶"],
  角色養成: ["角色成長", "角色扮演"],
  農耕: ["農場", "種田"],
  合作闖關: ["合作"],
  卡牌構築: ["牌組構築", "牌組建構"],
  經營管理: ["模擬經營", "管理"],
  自動戰鬥: ["自走棋", "自動攻擊"],
  遠程射擊: ["射擊"],
  開放世界探索: ["開放世界"],
  隨機關卡: ["程序生成", "隨機生成"],
  生存採集: ["資源採集", "採集"],
  製作合成: ["合成", "製作"],
  解謎: ["益智解謎"],
};
export function matches(g: Game, r: Analysis | undefined, f: Filters) {
  if (f.mechanic && !r?.mechanics.includes(f.mechanic)) return false;
  if (!f.smart.length && !f.avoid.length) return true;
  const words = [...g.tags, ...(r?.mechanics || [])];
  const has = (t: string) =>
    [t, ...(aliases[t] || [])].some(
      (v) =>
        words.includes(v) ||
        r?.summary.includes(v) ||
        g.description?.includes(v),
    );
  return (
    !f.avoid.some(has) &&
    (!f.smart.length || (f.either ? f.smart.some(has) : f.smart.every(has)))
  );
}
export function summaryText(r?: Analysis) {
  return r
    ? norm(
        [
          r.summary,
          ...r.mechanics,
          ...r.mechanics.flatMap((t) => aliases[t] || []),
        ].join(" "),
      )
    : "";
}
export function Summary({
  r,
  filter,
}: {
  r?: Analysis;
  filter: (s: string) => void;
}) {
  if (!r) return null;
  return (
    <section className="insight">
      <div>
        <Sparkles />
        AI 玩法摘要<small>{r.model}</small>
      </div>
      <p>{r.summary}</p>
      {r.mechanics.length > 0 && (
        <div className="chips">
          {r.mechanics.map((t) => (
            <button key={t} onClick={() => filter(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
export function smartFilter(r: Intent) {
  return {
    ...defaults,
    smart: r.include,
    avoid: r.exclude,
    either: r.any_of,
    score: r.score,
    min: r.reviews ? String(r.reviews) : "",
    mode: r.single ? 2 : 0,
    lang: r.traditional ? 7 : 0,
    time: r.unplayed ? "未遊玩" : defaults.time,
  };
}

export function AIConsole({
  ai,
  items,
  games,
  selected,
  one,
  apply,
  query,
}: {
  ai: ReturnType<typeof useAI>;
  items: Game[];
  games: Game[];
  selected: Game[];
  one?: Game;
  apply: (f: Filters) => void;
  query: string;
}) {
  const { catalog, job, update, error } = ai;
  const [batch, tab] = useState(false);
  const [choice, choose] = useState(
    localStorage.getItem("ge.model") || "codex/gpt-6-luna",
  );
  const [provider, model] = choice.split("/");
  const [busy, wait] = useState(false),
    [message, info] = useState("");
  const [q, type] = useState(query.slice(0, 300)),
    [intent, show] = useState<Intent>();
  const [size, resize] = useState(job?.mode === "paused" ? job.size : 32),
    [scope, range] = useState(selected.length ? "selected" : "result");
  const unclassified = games.filter(
    (g) => catalog[g.id]?.mechanics.length === 0,
  );
  const redo = scope === "one" || scope === "unclassified";
  const group =
    scope === "unclassified"
      ? unclassified
      : scope === "all"
        ? games
        : scope === "selected"
          ? selected
          : scope === "one"
            ? one
              ? [one]
              : []
            : items;
  const pending = group.filter((g) => !catalog[g.id]);
  const done = games.filter((g) => catalog[g.id]).length;
  const running = job?.mode === "running";
  const paused = job?.mode === "paused";
  const available = job?.available[provider];
  const filters = intent && smartFilter(intent);
  async function send(action: string) {
    if (busy) return;
    info("");
    wait(true);
    try {
      if (action === "search") {
        show(
          await call<Intent>("search", { provider, model, query: q.trim() }),
        );
      } else {
        const next = await call<Status>("tasks", {
          action,
          provider,
          model,
          size,
          ids: action === "start" ? group.map((g) => g.id) : [],
          redo,
        });
        update(next);
        if (action === "test") info("測試成功 · " + model);
        if (action === "pause" || action === "cancel")
          info("當前批次結束後停止，已完成的摘要會保留。");
      }
    } catch (e) {
      info((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const examples = [
    "單人建造基地、自動化生產，好評至少 90%，排除恐怖",
    "能種田或經營商店，支援繁體中文",
    "想玩合作解謎遊戲，不要射擊",
  ];
  return (
    <div className="brain">
      <h2>
        <Sparkles />
        遊戲庫 AI
      </h2>
      <div className="aiTabs">
        <button
          className={!batch ? "chosenTab" : ""}
          onClick={() => tab(false)}
        >
          <Search />
          智慧搜尋
        </button>
        <button className={batch ? "chosenTab" : ""} onClick={() => tab(true)}>
          <Layers3 />
          批次分析 · {done}/{games.length}
        </button>
      </div>
      {job && (
        <div className="aiModels">
          <select
            aria-label="AI 模型"
            disabled={busy}
            value={choice}
            onChange={(e) => {
              choose(e.target.value);
              localStorage.setItem("ge.model", e.target.value);
              info("");
              show(undefined);
            }}
          >
            <ModelOptions job={job} />
          </select>
          <button disabled={!available || busy} onClick={() => send("test")}>
            測試連線
          </button>
        </div>
      )}
      {!batch ? (
        <>
          <textarea
            disabled={busy}
            rows={3}
            maxLength={300}
            placeholder="描述想玩的遊戲、希望的評價與想排除的類型…"
            value={q}
            onChange={(e) => {
              type(e.target.value);
              show(undefined);
            }}
          />
          <div className="examples">
            {examples.map((t) => (
              <button
                key={t}
                disabled={busy}
                onClick={() => {
                  type(t);
                  show(undefined);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {intent && filters && (
            <div className="intent">
              <strong>將套用這些條件</strong>
              <div className="chips">
                {[
                  ...intent.include.map(
                    (t) => (intent.any_of ? "任一 " : "包含 ") + t,
                  ),
                  ...intent.exclude.map((t) => "排除 " + t),
                  intent.score ? "好評 ≥ " + intent.score + "%" : "",
                  intent.reviews ? "評論 ≥ " + intent.reviews : "",
                  intent.single ? "單人" : "",
                  intent.traditional ? "繁體中文" : "",
                  intent.unplayed ? "未遊玩" : "",
                ]
                  .filter(Boolean)
                  .map((s, i) => (
                    <span key={i}>{s}</span>
                  ))}
              </div>
            </div>
          )}
          <button
            className="primary"
            disabled={!available || busy || !q.trim()}
            onClick={() => (filters ? apply(filters) : send("search"))}
          >
            {filters ? <Check /> : <Sparkles />}
            {busy ? "處理中…" : filters ? "套用到全部遊戲" : "解析搜尋條件"}
          </button>
          <p>
            只傳送這段搜尋文字，不會附上遊戲庫。相同模型與問題會重用結果。一般搜尋欄可直接搜尋本機摘要，不需呼叫
            AI。
          </p>
        </>
      ) : (
        job && (
          <>
            <div className="line">
              <b>
                {done} / {games.length} 款已分析
              </b>
              <small>
                {running ? "執行中 · " + job.model : paused ? "已暫停" : "待命"}
              </small>
            </div>
            <progress max={games.length} value={done} />
            <p>
              {[
                `處理中 ${job.counts.working || 0}`,
                `等待中 ${job.counts.pending || 0}`,
                `失敗 ${job.counts.failed || 0}`,
              ].join("　")}
            </p>
            {unclassified.length > 0 && (
              <details>
                <summary>尚無機制分類 · {unclassified.length} 款</summary>
                {unclassified.map((g) => g.name).join("、")}
              </details>
            )}
            {job.info && <p className="red">{job.info}</p>}
            {job.failures.length > 0 && (
              <details>
                <summary>查看失敗清單</summary>
                {games
                  .filter((g) => job.failures.includes(g.id))
                  .map((g) => g.name)
                  .join("、")}
              </details>
            )}
            {!running && (
              <div className="aiModels">
                <select
                  aria-label="分析範圍"
                  value={scope}
                  disabled={paused}
                  onChange={(e) => range(e.target.value)}
                >
                  <option value="result">目前篩選 · {items.length} 款</option>
                  <option value="all">全部遊戲</option>
                  {!!selected.length && (
                    <option value="selected">
                      已勾選 · {selected.length} 款
                    </option>
                  )}
                  {unclassified.length > 0 && (
                    <option value="unclassified">
                      重跑未分類 · {unclassified.length} 款
                    </option>
                  )}
                  {one && <option value="one">重新分析 · {one.name}</option>}
                </select>
                <select
                  aria-label="每批數量"
                  value={size}
                  onChange={(e) => resize(+e.target.value)}
                >
                  {[1, 5, 10, 20, 32, 40].map((n) => (
                    <option key={n} value={n}>
                      每批 {n} 款
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="actions">
              {running ? (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => send("pause")}
                >
                  <Pause />
                  暫停
                </button>
              ) : paused ? (
                <button
                  className="primary"
                  disabled={busy || !available}
                  onClick={() => send("resume")}
                >
                  <Play />
                  繼續佇列
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={
                    busy || !available || !(redo ? group : pending).length
                  }
                  onClick={() => send("start")}
                >
                  <Play />
                  {scope === "one"
                    ? "重新分析"
                    : redo
                      ? "重新分析 " + group.length + " 款"
                      : "分析未完成的 " + pending.length + " 款"}
                </button>
              )}
              {!running && !paused && job.failures.length > 0 && (
                <button
                  disabled={busy || !available}
                  onClick={() => send("retry")}
                >
                  <RefreshCw />
                  重試失敗
                </button>
              )}
              {(paused || running) && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm("停止後續批次？已完成的分析會保留。"))
                      send("cancel");
                  }}
                >
                  取消佇列
                </button>
              )}
            </div>
            <p>
              只傳送 AppID、名稱、Steam
              短介與標籤。暫停或取消會先完成當前批次。中斷後可繼續。
            </p>
          </>
        )
      )}
      <small>
        本機 CLI
        使用既有登入。模型可能在雲端運算並消耗額度，請勿輸入敏感資料。AI
        判斷可能有誤。
      </small>
      {(message || error || (job && !available)) && (
        <p role="status">{message || error || "此 CLI 尚未安裝"}</p>
      )}
    </div>
  );
}

export function ModelOptions({ job }: { job: Status }) {
  return (
    <>
      {Object.entries(job.models).map(([p, models]) => (
        <optgroup
          key={p}
          label={
            p.toUpperCase() + (job.available[p] ? " · 已偵測" : " · 未安裝")
          }
        >
          {models.map((m) => (
            <option key={m} value={p + "/" + m}>
              {p.toUpperCase()} · {m}
              {m === "gpt-6-luna" ? "（推薦）" : ""}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
