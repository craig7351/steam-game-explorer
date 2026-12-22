import { useMemo, useState } from "react";
import { Sparkles, Clock3 } from "lucide-react";
import { type Game, type Filters, toggle, norm } from "./model";
import type { Personal } from "./Personal";
import type { Catalog } from "./Intelligence";
import "./discover.css";

export type Traits = Record<number, string[]>;
const groups: Record<string, string[]> = {
  戰鬥與操作: [
    "即時戰鬥",
    "回合制戰鬥",
    "自動戰鬥",
    "無戰鬥",
    "近戰",
    "遠程射擊",
    "閃避格擋",
    "潛行",
    "控制器",
    "僅滑鼠",
    "鍵盤滑鼠",
  ],
  成長與收集: [
    "永久成長",
    "裝備掉落",
    "技能組合",
    "技能樹",
    "角色養成",
    "道具收集",
    "卡牌構築",
  ],
  節奏與重玩: [
    "放鬆",
    "休閒",
    "快節奏",
    "慢節奏",
    "緊張",
    "值得重玩",
    "多結局",
    "隨機關卡",
    "程序生成",
    "無限遊玩",
  ],
  遊玩便利性: ["適合短時間", "隨時存檔", "隨時暫停", "即時含暫停"],
};
const editable = [
  "無戰鬥",
  "鍵盤滑鼠",
  "技能樹",
  "慢節奏",
  "緊張",
  "無限遊玩",
  "適合短時間",
  "隨時存檔",
  "隨時暫停",
];
const bands: Record<string, string> = {
  "0-5": "5 小時內",
  "5-15": "5–15 小時",
  "15-30": "15–30 小時",
  "30-60": "30–60 小時",
  "60-0": "超過 60 小時",
  未知: "未知",
};
export const bandName = (k: string) => bands[k];
const modes = ["must", "any", "without"] as const;
export const labels = { must: "必要", any: "任一", without: "排除" };
const evidence: [string, RegExp][] = [
  ["無戰鬥", /無戰鬥|沒有戰鬥|no combat|combat.free/i],
  ["鍵盤滑鼠", /鍵盤.{0,2}滑鼠|keyboard and mouse/i],
  ["技能樹", /技能樹|skill tree/i],
  ["慢節奏", /慢節奏|慢步調|slow.paced/i],
  ["緊張", /緊張|驚心動魄|intense/i],
  ["無限遊玩", /無盡模式|無限遊玩|endless mode/i],
  ["適合短時間", /短時間遊玩|短局|short sessions|bite.sized sessions/i],
  ["隨時存檔", /可隨時存檔|save (at )?any(time| time)/i],
  ["隨時暫停", /可隨時暫停|pause (at )?any(time| time)/i],
];
export function features(g: Game, c: Catalog, traits: Traits) {
  const text = [g.description, c[g.id]?.summary].join(" ");
  return new Set([
    ...g.tags,
    ...(c[g.id]?.mechanics || []),
    ...(g.controller ? ["控制器"] : []),
    ...evidence.filter(([, rule]) => rule.test(text)).map(([tag]) => tag),
    ...(traits[g.id] || []),
  ]);
}
export function accepts(g: Game, c: Catalog, traits: Traits, f: Filters) {
  if (!f.must.length && !f.any.length && !f.without.length) return true;
  const tags = features(g, c, traits);
  return (
    f.must.every((t) => tags.has(t)) &&
    (!f.any.length || f.any.some((t) => tags.has(t))) &&
    !f.without.some((t) => tags.has(t))
  );
}
export function Advanced({
  f,
  set,
  mechanics,
}: {
  f: Filters;
  set: (v: Partial<Filters>) => void;
  mechanics: string[];
}) {
  const [mode, selectMode] = useState<(typeof modes)[number]>("must");
  const sections = {
    ...groups,
    其他機制: mechanics.filter(
      (t) => !Object.values(groups).flat().includes(t),
    ),
  };
  return (
    <div className="advanced">
      <details>
        <summary>
          進階組合 · {f.must.length + f.any.length + f.without.length}
        </summary>
        <div className="facetRow">
          {modes.map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => selectMode(m)}
            >
              {labels[m]}
            </button>
          ))}
        </div>
        <small>
          先選條件，再點標籤。必要須全部符合，任一至少符合一項。＊依介紹文字比對，也可在預覽手動標記。
        </small>
        {Object.entries(sections).map(([name, tags]) => (
          <div key={name}>
            <b>{name}</b>
            <div className="facetRow">
              {tags.map((t) => {
                const selected = modes.find((m) => f[m].includes(t));
                return (
                  <button
                    key={t}
                    data-mode={selected}
                    aria-pressed={!!selected}
                    onClick={() =>
                      set(
                        Object.fromEntries(
                          modes.map((m) => [
                            m,
                            m === mode
                              ? toggle(f[m], t)
                              : f[m].filter((x) => x !== t),
                          ]),
                        ),
                      )
                    }
                  >
                    {selected ? labels[selected] + " · " : ""}
                    {t}
                    {editable.includes(t) ? "＊" : ""}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </details>
      <label>
        主線通關時間
        <select
          value={f.length}
          onChange={(e) => set({ length: e.target.value })}
        >
          <option value="">不限時長</option>
          {Object.entries(bands).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
function hours(value?: number | null) {
  return value ? Math.max(0.1, Math.round(value / 360) / 10) + " 小時" : "未知";
}
export function Duration({
  g,
  traits,
  mark,
}: {
  g: Game;
  traits: Traits;
  mark: (t: string) => void;
}) {
  const d = g.duration;
  return (
    <div className="duration">
      <details>
        <summary>
          <Clock3 />
          主線通關 <strong>{hours(d?.main)}</strong>
        </summary>
        <div>
          主線＋支線　{hours(d?.plus)}　·　全收集　{hours(d?.full)}
        </div>
        {d ? (
          <a
            href={"https://howlongtobeat.com/game/" + d.id}
            target="_blank"
            rel="noreferrer"
          >
            HowLongToBeat ↗ · 2025/02 快照 · 主線 {d.samples} 筆
          </a>
        ) : (
          <small>沒有可配對的時長資料。</small>
        )}
      </details>
      <details>
        <summary>標記遊戲特性 · {traits[g.id]?.length || 0}</summary>
        <small>儲存在此裝置，供進階篩選使用。</small>
        <div className="facetRow">
          {editable.map((t) => (
            <button
              key={t}
              aria-pressed={traits[g.id]?.includes(t) || false}
              onClick={() => mark(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
type Props = { games: Game[]; catalog: Catalog; choose: (g: Game) => void };
function played(g: Game) {
  return g.minutes === null ? "時間未知" : g.minutes ? "玩過" : "未玩";
}
function Cover({ g }: { g: Game }) {
  const src = g.images.cover0 || g.images.header0;
  return src ? <img alt="" loading="lazy" src={src} /> : <span />;
}
export function Similar({ games, catalog, choose, g }: { g: Game } & Props) {
  const [expanded, expand] = useState(false);
  const picks = useMemo(() => {
    if (!expanded) return [];
    const keys = (game: Game) => [
      ...(catalog[game.id]?.mechanics || []).map((t) => "m" + t),
      ...game.tags.map((t) => "t" + t),
    ];
    const freq = new Map<string, number>();
    const rows = games.map((game) => {
      const words = keys(game);
      for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
      return { game, words };
    });
    const weight = (w: string) =>
      (w.startsWith("m") ? 4 : 1) *
      (1 + Math.log((games.length + 1) / (1 + (freq.get(w) || 0))));
    const base = new Set(keys(g)),
      sum = (a: string[]) => a.reduce((n, w) => n + weight(w), 0),
      size = sum([...base]);
    return rows
      .filter((r) => r.game.id !== g.id)
      .map(({ game, words }) => {
        const common = words.filter((w) => base.has(w)),
          diff = words.filter((w) => !base.has(w));
        const score = Math.round(
          (100 * sum(common)) / (Math.sqrt(size * sum(words)) || 1),
        );
        return {
          game,
          score,
          common: [...new Set(common.map((t) => t.slice(1)))].slice(0, 3),
          diff: diff.slice(0, 2).map((t) => t.slice(1)),
        };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  }, [games, g, catalog, expanded]);
  return (
    <div className="similar">
      <button
        className="nearToggle"
        onClick={() => expand(!expanded)}
        aria-expanded={expanded}
      >
        {expanded ? "收合相似遊戲" : "探索相似遊戲"}
        <span>{expanded ? "−" : "＋"}</span>
      </button>
      {expanded && (
        <>
          <small>依機制與 Steam 標籤加權比對，全庫本機計算</small>
          {!picks.length && <p>找不到有共同標籤的遊戲。</p>}
          {picks.map(({ game, common, diff, score }) => (
            <button
              className="pickRow"
              key={game.id}
              onClick={() => choose(game)}
            >
              <Cover g={game} />
              <div>
                <b>{game.name}</b>
                <small>共同 · {common.join("、")}</small>
                {!!diff.length && <small>另有 · {diff.join("、")}</small>}
              </div>
              <span>
                {score}%<small>{played(game)}</small>
              </span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}

const moods: Record<string, string[]> = {
  放鬆療癒: ["放鬆", "農耕", "休閒", "溫馨"],
  動腦策略: ["解謎", "策略", "戰術部署", "卡牌構築"],
  刺激爽快: ["快節奏", "即時戰鬥", "遠程射擊", "近戰"],
  建造經營: ["基地建造", "自動化", "經營管理", "製作合成"],
  沉浸劇情: ["劇情豐富", "劇情分支", "互動敘事", "對話選擇"],
};
export function Recommend({
  games,
  catalog,
  choose,
  data,
  traits,
  all,
}: { data: Personal; traits: Traits; all: Game[] } & Props) {
  const [mood, setMood] = useState("放鬆療癒"),
    [minutes, time] = useState(30),
    [query, type] = useState(""),
    [fresh, only] = useState(false);
  const [waiting, wait] = useState(false),
    [error, warn] = useState(""),
    [answers, show] = useState<{ id: number; reason: string }[]>([]);
  const [provider, model] = (
    localStorage.getItem("ge.model") || "codex/gpt-6-luna"
  ).split("/");
  const list = useMemo(() => {
    const taste = new Map<string, number>();
    for (const g of all) {
      const r = data.records[g.id];
      const n =
        (r?.favorite ? 2 : 0) +
        (r?.rating ? (r.rating - 5) / 2 : 0) +
        Math.min(1, (g.minutes || 0) / 600);
      if (n)
        for (const t of catalog[g.id]?.mechanics || [])
          taste.set(t, (taste.get(t) || 0) + n);
    }
    const terms = norm(query)
      .split(/[，、。\s,]+/)
      .filter(Boolean);
    const avoided = terms
      .filter((t) => /^(不要|排除|避開)/.test(t))
      .map((t) => t.replace(/^(不要|排除|避開)/, "").replace(/遊戲$/, ""))
      .filter(Boolean);
    const wanted = terms.filter((t) => !/^(不要|排除|避開)/.test(t));
    return games
      .filter(
        (g) =>
          !["沒興趣", "已棄坑"].includes(data.records[g.id]?.status) &&
          (!fresh || g.minutes === 0) &&
          !avoided.some((t) =>
            [...features(g, catalog, traits)].some((v) => norm(v).includes(t)),
          ),
      )
      .map((g) => {
        const keys = features(g, catalog, traits),
          hits = moods[mood].filter((t) => keys.has(t));
        const short = [
          "適合短時間",
          "隨時暫停",
          "隨時存檔",
          "回合制",
          "卡牌構築",
          "休閒",
          "節奏操作",
        ].filter((t) => keys.has(t));
        const r = data.records[g.id],
          text = norm(
            [...keys, g.name, catalog[g.id]?.summary || ""].join(" "),
          );
        const fit = (catalog[g.id]?.mechanics || []).reduce(
          (n, t) => n + Math.tanh((taste.get(t) || 0) / 15),
          0,
        );
        const score =
          hits.length * 5 +
          wanted.filter((t) => text.includes(t)).length * 6 +
          [...keys].filter(
            (k) => k.length >= 2 && wanted.some((t) => t.includes(norm(k))),
          ).length *
            3 +
          (minutes <= 30 ? Math.min(3, short.length) * 2 : 0) +
          (g.duration?.main && g.duration.main <= minutes * 60 ? 2 : 0) +
          (g.pct ?? 50) / 30 +
          fit +
          (r?.status === "待玩" ? 3 : 0) +
          (r?.favorite ? 1 : 0) -
          (g.minutes ? 1 : 0);
        return {
          g,
          score,
          reason:
            [...new Set([...hits, ...(minutes <= 30 ? short : []), ...keys])]
              .slice(0, 3)
              .join(" · ") || "遊戲資料有限",
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 24);
  }, [mood, minutes, query, games, all, fresh, catalog, data, traits]);
  const selected = answers.length
    ? answers.flatMap((a) => {
        const item = list.find((x) => x.g.id === a.id);
        return item ? [{ g: item.g, reason: a.reason }] : [];
      })
    : list.slice(0, 5);
  async function ask() {
    wait(true);
    warn("");
    try {
      const res = await fetch("/api/ai/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Game-Explorer": "1" },
        body: JSON.stringify({
          provider,
          model,
          ids: list.map((x) => x.g.id),
          query: mood + "。" + query,
          minutes,
        }),
      });
      const result = await res.json();
      if (!res.ok)
        throw Error(
          typeof result.detail === "string" ? result.detail : "請稍後重試",
        );
      show(result);
    } catch (e) {
      warn((e as Error).message + "，以下保留本機建議。");
    } finally {
      wait(false);
    }
  }
  return (
    <section className="recs">
      <h2>今天玩什麼？</h2>
      <small>
        從目前 {games.length} 款中，依喜好、評分、遊玩紀錄與心情排序。
      </small>
      <fieldset
        disabled={waiting}
        onChange={() => {
          show([]);
          warn("");
        }}
      >
        <div className="facetRow">
          {Object.keys(moods).map((t) => (
            <button
              key={t}
              aria-pressed={mood === t}
              onClick={() => {
                setMood(t);
                show([]);
                warn("");
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="facetRow">
          {[15, 30, 60, 120, 240].map((n) => (
            <button
              key={n}
              aria-pressed={minutes === n}
              onClick={() => {
                time(n);
                show([]);
                warn("");
              }}
            >
              {n < 60 ? n + " 分鐘" : n / 60 + " 小時"}
            </button>
          ))}
        </div>
        <input
          aria-label="推薦需求"
          placeholder="例如：下班很累，想要隨時能停的單人遊戲"
          value={query}
          maxLength={300}
          onChange={(e) => type(e.target.value)}
        />
        <label>
          <input
            type="checkbox"
            checked={fresh}
            onChange={(e) => only(e.target.checked)}
          />{" "}
          只看未玩過（不含時間未知）
        </label>
      </fieldset>
      <button
        className="primary"
        disabled={waiting || !list.length}
        onClick={ask}
      >
        <Sparkles />
        {waiting ? "AI 挑選中…" : "AI 精選與理由"}
      </button>
      <small>
        使用 {model}，傳送需求與最多 24
        款候選的公開資料，可能消耗額度。相同輸入會用快取。
      </small>
      {error && <p role="alert">{error}</p>}
      <h3>
        {answers.length ? "AI 精選" : "本機推薦"} · {selected.length} 款
      </h3>
      {!selected.length && <p>目前條件沒有候選遊戲，請放寬篩選。</p>}
      {selected.map(({ g, reason }) => (
        <button className="pickRow" key={g.id} onClick={() => choose(g)}>
          <Cover g={g} />
          <div>
            <b>{g.name}</b>
            <small>{reason}</small>
          </div>
          <span>
            {g.pct == null ? "—" : g.pct.toFixed(1) + "%"}
            <small>{played(g)}</small>
          </span>
        </button>
      ))}
    </section>
  );
}
