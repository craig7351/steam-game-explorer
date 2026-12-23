import type { FamilyRequest } from "./Family";
import { Welcome, type SetupInfo } from "./Welcome";
import { Settings as PreferencesDialog, previewDefaults } from "./Settings";
import { Settings as Gear } from "lucide-react";
import {
  Advanced,
  accepts,
  Duration,
  Recommend,
  Similar,
  type Traits,
  labels,
  bandName,
} from "./Discover";
import { SteamSync } from "./SteamSync";
import { Sparkles } from "lucide-react";
import {
  AIConsole,
  useAI,
  matches,
  Summary,
  summaryText,
} from "./Intelligence";
import {
  Collections,
  Editor,
  PersonalRow,
  personal,
  initial,
  statuses,
  type Personal,
  type Change,
} from "./Personal";
import { Folders, ListChecks, CheckSquare, Square as Box } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Trailer } from "./Trailer";
import { createRoot } from "react-dom/client";
import { VirtualShelf } from "./VirtualShelf";
import { Splitter } from "./Splitter";
import { useNearby, warm } from "./preload";
import {
  Gamepad2,
  Play,
  Square,
  Library,
  Heart,
  Search,
  Dices,
  SlidersHorizontal,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  LayoutGrid,
  List,
  ArrowDownWideNarrow,
  ThumbsUp,
  Clock3,
  Users,
  Maximize2,
  ExternalLink,
  X,
  Bookmark,
  Check,
  Pin,
  PinOff,
  Trash2,
  CalendarDays,
  Globe,
  Plus,
  Minus,
  PanelRightOpen,
} from "lucide-react";
import {
  type Filters,
  type Game,
  defaults,
  selectGames,
  toggle,
  norm,
  modes,
  languages,
} from "./model";
import "./style.css";

const number = (n: number) => n.toLocaleString("en-US");
const play = (g: Game) =>
  g.minutes === null
    ? "時間未知"
    : g.minutes === 0
      ? "未遊玩"
      : g.minutes < 60
        ? g.minutes + " 分鐘"
        : +(g.minutes / 60).toFixed(1) + " 小時";
function useLocal<T>(key: string, initial: T) {
  const [v, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(v));
  }, [key, v]);
  return [v, set] as const;
}
function Section({
  name,
  children,
  open = true,
}: {
  name: string;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details open={open}>
      <summary>
        {name}
        <ChevronDown />
      </summary>
      {children}
    </details>
  );
}
function Score({ g, full = false }: { g: Game; full?: boolean }) {
  return (
    <span className="score">
      <b
        className={
          g.pct === null
            ? "muted"
            : g.pct >= 80
              ? "green"
              : g.pct >= 60
                ? "amber"
                : "red"
        }
      >
        <ThumbsUp />
        {g.pct === null ? "無評分" : +g.pct.toFixed(1) + "%"}
      </b>
      {g.total !== null && (
        <span>
          {full ? number(g.total) + " 則評論" : "(" + number(g.total) + ")"}
        </span>
      )}
    </span>
  );
}
function Modal({
  children,
  close,
}: {
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const dismiss = () => {
    if (!ref.current?.querySelector('.settings[aria-busy="true"]')) close();
  };
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === ref.current) dismiss();
      }}
    >
      <div className="inner">
        {children}
        <button className="dismiss" aria-label="關閉" onClick={dismiss}>
          <X />
        </button>
      </div>
    </dialog>
  );
}
type SetFilter = (p: Partial<Filters>) => void;
function Sidebar({
  mechanics,
  data,
  f,
  set,
  counts,
  clear,
  save,
  close,
}: {
  data: Personal;
  mechanics: string[];
  f: Filters;
  set: SetFilter;
  counts: [string, number][];
  clear: () => void;
  save: () => void;
  close: () => void;
}) {
  const [term, search] = useState(""),
    [expanded, expand] = useState(false);
  const matches = useMemo(() => {
    const q = norm(term);
    return q ? counts.filter(([tag]) => norm(tag).includes(q)) : counts;
  }, [counts, term]);
  function range(
    a: "min" | "lo" | "year",
    b: "max" | "hi" | "until",
    label: string,
  ) {
    return (
      <div className="range">
        <input
          aria-label={label + "下限"}
          type="number"
          min="0"
          placeholder="最低"
          value={f[a]}
          onChange={(e) => set({ [a]: e.target.value })}
        />
        –
        <input
          aria-label={label + "上限"}
          type="number"
          min="0"
          placeholder="最高"
          value={f[b]}
          onChange={(e) => set({ [b]: e.target.value })}
        />
      </div>
    );
  }
  function radios(key: "source" | "time", opts: string[]) {
    return opts.map((s) => (
      <label className="radio" key={s}>
        <input
          type="radio"
          name={key}
          checked={f[key] === s}
          onChange={() => set({ [key]: s })}
        />
        {s}
      </label>
    ));
  }
  function mark(t: string, out: boolean) {
    set(
      out
        ? { exclude: toggle(f.exclude, t), tags: f.tags.filter((v) => v !== t) }
        : {
            tags: toggle(f.tags, t),
            exclude: f.exclude.filter((v) => v !== t),
          },
    );
  }
  return (
    <aside className="filters">
      <div className="line">
        <h3>
          <SlidersHorizontal />
          篩選條件
        </h3>
        <button
          className="text"
          onClick={() => {
            clear();
            search("");
          }}
        >
          <RotateCcw />
          重設
        </button>
        <button className="compact" onClick={close}>
          <X />
        </button>
      </div>
      <Section name="玩家好評率">
        <div className="line values">
          <b>{f.score}%</b>
          <b>{f.ceiling}%</b>
        </div>
        <div className="sliders">
          <i style={{ left: f.score + "%", right: 100 - f.ceiling + "%" }} />
          <input
            aria-label="好評率下限"
            type="range"
            value={f.score}
            style={{ zIndex: f.score === 100 ? 2 : 1 }}
            onChange={(e) =>
              set({
                score: Math.min(+e.target.value, f.ceiling),
                rating: "不限",
              })
            }
          />
          <input
            aria-label="好評率上限"
            type="range"
            value={f.ceiling}
            onChange={(e) =>
              set({
                ceiling: Math.max(+e.target.value, f.score),
                rating: "不限",
              })
            }
          />
        </div>
        <div className="pills">
          {[80, 85, 90, 95].map((n) => (
            <button
              key={n}
              className={f.score === n ? "on" : ""}
              onClick={() =>
                set({
                  score: f.score === n ? 0 : n,
                  ceiling: 100,
                  rating: "不限",
                })
              }
            >
              {n}%+
            </button>
          ))}
        </div>
      </Section>
      <Section name="評論數量">
        {range("min", "max", "評論數")}
        <div className="pills">
          {[100, 1000, 10000].map((n) => (
            <button
              key={n}
              className={f.min === String(n) ? "on" : ""}
              onClick={() =>
                set({ min: f.min === String(n) ? "" : String(n), max: "" })
              }
            >
              {number(n)}+
            </button>
          ))}
        </div>
      </Section>
      <Section name="AI 遊戲機制">
        <select
          aria-label="篩選 AI 機制"
          value={f.mechanic}
          onChange={(e) => set({ mechanic: e.target.value })}
        >
          <option value="">全部機制</option>
          {mechanics.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <Advanced f={f} set={set} mechanics={mechanics} />
      </Section>
      <Section name="個人管理">
        <select
          aria-label="篩選收藏集"
          value={f.collection}
          onChange={(e) => set({ collection: +e.target.value })}
        >
          <option value={0}>全部收藏集</option>
          <option value={-1}>尚未分類</option>
          {data.groups.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="篩選遊玩狀態"
          value={f.status}
          onChange={(e) => set({ status: e.target.value })}
        >
          <option value="">所有遊玩狀態</option>
          <option>未設定</option>
          {statuses.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="篩選個人評分"
          value={f.minRating}
          onChange={(e) => set({ minRating: +e.target.value })}
        >
          <option value={0}>不限個人評分</option>
          <option value={-1}>我還沒評分</option>
          {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
            <option value={n} key={n}>
              我的評分 ≥ {n}
            </option>
          ))}
        </select>
      </Section>
      <Section name="遊戲來源">
        {radios("source", [
          "全部來源",
          "個人遊戲庫",
          "僅親友新增",
          "兩者都有",
          "本機推測",
        ])}
      </Section>
      <Section name="遊玩時間">
        {radios("time", [
          "不限時間",
          "未遊玩",
          "已遊玩",
          "時間未知",
          "自訂時數",
        ])}
        {f.time === "自訂時數" && range("lo", "hi", "時數")}
      </Section>
      <Section name="遊戲標籤">
        <input
          aria-label="搜尋標籤"
          placeholder="搜尋標籤…"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
        <div className="pills">
          {["符合任一", "符合全部"].map((s, i) => (
            <button
              key={s}
              className={f.all === !!i ? "on" : ""}
              onClick={() => set({ all: !!i })}
            >
              {s}
            </button>
          ))}
        </div>
        {matches.slice(0, expanded ? undefined : 8).map(([t, n]) => (
          <div className="tagrow" key={t}>
            <button
              className={f.tags.includes(t) ? "green" : ""}
              onClick={() => mark(t, false)}
            >
              {f.tags.includes(t) ? <Check /> : <Plus />}
              {t} <small>{n}</small>
            </button>
            <button
              title={"排除" + t}
              className={f.exclude.includes(t) ? "red" : ""}
              onClick={() => mark(t, true)}
            >
              <Minus />
            </button>
          </div>
        ))}
        {!matches.length && <small>找不到標籤</small>}
        {matches.length > 8 && (
          <button className="text" onClick={() => expand(!expanded)}>
            {expanded ? "收合" : "顯示全部 " + matches.length + " 個標籤"}
          </button>
        )}
      </Section>
      <Section name="語言與模式">
        <select
          aria-label="語言"
          value={f.lang}
          onChange={(e) => set({ lang: +e.target.value })}
        >
          <option value="0">不限語言</option>
          {languages.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label="遊玩模式"
          value={f.mode}
          onChange={(e) => set({ mode: +e.target.value })}
        >
          <option value="0">不限模式</option>
          {modes.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </Section>
      <Section name="發售年份">{range("year", "until", "年份")}</Section>
      <Section name="評分狀態">
        <select
          aria-label="評分狀態"
          value={f.rating}
          onChange={(e) =>
            set({ rating: e.target.value, score: 0, ceiling: 100 })
          }
        >
          {["不限", "有評分", "無評分"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </Section>
      <button className="wide" onClick={save}>
        <Bookmark />
        儲存篩選
      </button>
    </aside>
  );
}

function Preview({
  prefs,
  discover,
  enter,
  aiRow,
  personalRow,
  g,
  active,
  playMedia,
  favorite,
  star,
  tag,
  pinned,
  pin,
  close,
}: {
  g: Game;
  prefs: typeof previewDefaults;
  discover: ReactNode;
  enter: () => void;
  personalRow: ReactNode;
  aiRow: ReactNode;
  active: boolean;
  playMedia: (on: boolean) => void;
  favorite: boolean;
  star: () => void;
  tag: (t: string) => void;
  pinned: boolean;
  pin: () => void;
  close: () => void;
}) {
  const shots = Object.entries(g.images)
    .filter(([k]) => k.startsWith("shot"))
    .map(([, v]) => v);
  if (!shots.length && g.images.header0) shots.push(g.images.header0);
  const [idx, choose] = useState(0),
    [large, zoom] = useState(false),
    [more, show] = useState(false);
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (!active) fail(false);
  }, [active]);
  const fallback = useCallback(() => fail(true), []);
  const video = active && !failed && g.trailer;
  const rotating = active && !video && shots.length > 1;
  useEffect(() => {
    if (!rotating) return;
    const id = window.setInterval(
      () => choose((i) => (i + 1) % shots.length),
      prefs.interval * 1000,
    );
    return () => clearInterval(id);
  }, [rotating, shots.length, prefs.interval]);
  function enlarge() {
    playMedia(false);
    zoom(true);
  }
  function step(d: number) {
    playMedia(false);
    choose((i) => (i + d + shots.length) % shots.length);
  }
  useEffect(() => {
    if (!large) return;
    function key(e: KeyboardEvent) {
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [large]);
  const arrows = shots.length > 1 && (
    <>
      <button className="prev" aria-label="上一張" onClick={() => step(-1)}>
        <ChevronLeft />
      </button>
      <button className="next" aria-label="下一張" onClick={() => step(1)}>
        <ChevronRight />
      </button>
    </>
  );
  return (
    <aside className="preview" onPointerEnter={enter}>
      <div className="line">
        <h3>遊戲預覽</h3>
        <div className="tools">
          {(g.trailer || shots.length > 1) && (
            <button
              className="mediaToggle"
              title={
                active
                  ? "停止預覽"
                  : g.trailer
                    ? "播放影片預覽"
                    : "播放截圖輪播"
              }
              onClick={() => {
                fail(false);
                if (!active && g.trailer && !sessionStorage.getItem("ge.sound"))
                  sessionStorage.setItem("ge.sound", "on");
                playMedia(!active);
              }}
            >
              {active ? <Square /> : <Play />}
              {active ? "停止" : g.trailer ? "影片" : "輪播"}
            </button>
          )}
          <button
            title={pinned ? "解除固定" : "固定預覽"}
            className={pinned ? "accent" : ""}
            onClick={pin}
          >
            {pinned ? <PinOff /> : <Pin />}
          </button>
          <button title="關閉預覽" onClick={close}>
            <X />
          </button>
        </div>
      </div>
      {shots.length > 0 || video ? (
        <>
          <div className="hero">
            {shots.length > 0 && (
              <img
                alt={g.name + " 截圖"}
                onClick={enlarge}
                fetchPriority="high"
                src={shots[idx]}
              />
            )}
            {video && (
              <Trailer
                defaultSound={prefs.sound}
                url={video}
                fallback={fallback}
              />
            )}
            {rotating && (
              <span className="mediaState">
                {failed ? "影片無法播放 · " : ""}截圖輪播 {idx + 1}/
                {shots.length}
              </span>
            )}
            {arrows}
            {shots.length > 0 && !video && (
              <button className="zoom" aria-label="放大截圖" onClick={enlarge}>
                <Maximize2 />
              </button>
            )}
          </div>
          <div className="thumbs">
            {shots.map((s, i) => (
              <button
                key={s}
                aria-label={"查看截圖 " + (i + 1)}
                onClick={() => {
                  playMedia(false);
                  choose(i);
                }}
                className={!video && idx === i ? "chosen" : ""}
              >
                <img decoding="async" fetchPriority="low" src={s} alt="" />
              </button>
            ))}
          </div>
        </>
      ) : (
        <p>
          {!g.personal && !g.family
            ? "尚無預覽。可在「設定 → 本機掃描」開啟商店資料下載後同步。"
            : "沒有可預覽的圖片"}
        </p>
      )}
      <div className="line title">
        <h2>{g.name}</h2>
        <button
          aria-label="切換最愛"
          className={favorite ? "loved" : ""}
          onClick={star}
        >
          <Heart />
        </button>
      </div>
      <Score g={g} full />
      {personalRow}
      {aiRow}
      {discover}
      <div className="chips">
        {g.tags.slice(0, more ? undefined : 5).map((t) => (
          <button key={t} onClick={() => tag(t)}>
            {t}
          </button>
        ))}
        {g.tags.length > 5 && (
          <button onClick={() => show(!more)}>
            {more ? "收合" : "+" + (g.tags.length - 5)}
          </button>
        )}
      </div>
      {aiRow ? (
        <details>
          <summary>
            Steam 原始介紹 <ChevronDown />
          </summary>
          <p>{g.description || "Steam 未提供遊戲介紹。"}</p>
        </details>
      ) : (
        <p>{g.description || "Steam 未提供遊戲介紹。"}</p>
      )}
      <dl>
        {[
          [
            <Users />,
            "遊戲來源",
            g.personal
              ? g.family
                ? "個人與親友"
                : "個人遊戲庫"
              : g.family
                ? "親友共享"
                : g.hint === "personal_only_hint"
                  ? "本機推測 · 可能僅個人"
                  : g.hint === "family_possible"
                    ? "本機推測 · 可能共享"
                    : "本機匯入 · 來源未確認",
          ],
          [<Clock3 />, "遊玩時間", play(g)],
          [<CalendarDays />, "發售年份", g.year || "未知"],
          [
            <Globe />,
            "中文支援",
            g.langs.includes(7)
              ? "繁體中文"
              : g.langs.includes(6)
                ? "簡體中文"
                : g.langs.length
                  ? "未列出"
                  : "未知",
          ],
        ].map(([icon, label, v], i) => (
          <div key={i}>
            <dt>
              {icon}
              {label}
            </dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <a
        className="wide"
        target="_blank"
        rel="noreferrer"
        href={"https://store.steampowered.com/app/" + g.id + "/"}
      >
        在 Steam 商店查看 <ExternalLink />
      </a>
      {large && (
        <Modal close={() => zoom(false)}>
          <img
            className="big"
            fetchPriority="high"
            src={shots[idx]}
            alt={g.name}
          />
          {arrows}
        </Modal>
      )}
    </aside>
  );
}

function App({
  games: initialGames,
  initialData,
}: {
  games: Game[];
  initialData: Personal;
}) {
  const [f, change] = useState(defaults);
  const familySync = useRef<((request: FamilyRequest) => void) | null>(null);
  const [reviewTab, setReviewTab] = useState(false);
  const [settings, openSettings] = useState(false);
  const [prefs, savePrefs] = useLocal("ge.previewPrefs", previewDefaults);
  const [traits, saveTraits] = useLocal<Traits>("ge.traits", {});
  const [recommend, recs] = useState(false);
  const [aiOpen, openAI] = useState(false);
  const [games, refreshGames] = useState(initialGames);
  const ai = useAI(aiOpen, games);
  const catalog = ai.catalog;
  const [data, store] = useState(initialData);
  const [groupsOpen, groupsDialog] = useState(false),
    [editing, edit] = useState<Game[]>([]);
  const [batch, batchMode] = useState(false),
    [chosen, chooseGames] = useState<number[]>([]);
  const [notice, notify] = useState("");
  const likes = useMemo(
    () => games.filter((g) => data.records[g.id]?.favorite).map((g) => g.id),
    [games, data],
  );
  const writing = useRef(false);
  useEffect(() => {
    const refresh = () => {
      if (!writing.current)
        personal()
          .then((next) => {
            if (!writing.current) store(next);
          })
          .catch(() => notify("無法更新個人資料"));
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  async function commit(c: Change) {
    if (writing.current) throw Error("正在儲存，請稍候");
    writing.current = true;
    try {
      const next = await personal(c);
      store(next);
      if (c.delete === f.collection) set({ collection: 0 });
      notify("");
    } finally {
      writing.current = false;
    }
  }
  function heart(id: number) {
    commit({ ids: [id], favorite: !likes.includes(id) }).catch((e) =>
      notify(e.message),
    );
  }
  function batchEnd() {
    chooseGames([]);
    batchMode(false);
  }
  function editGame(game: Game) {
    cancel();
    activate(null);
    edit([game]);
  }

  const [saved, save] = useLocal<{ name: string; f: Filters }[]>(
    "ge.presets",
    [],
  );
  const [grid, view] = useLocal("ge.grid", true);
  const [favorites, tab] = useState(false),
    [drawer, open] = useState(false),
    [modal, manage] = useState(false);
  const [current, select] = useState(0),
    [mediaId, activate] = useState<number | null>(null),
    [pinned, pin] = useState(false),
    [preview, show] = useState(window.innerWidth >= 980);
  const [width, resize] = useState(0);
  const list = useRef<HTMLDivElement>(null),
    timer = useRef<number>(0),
    dwell = useRef<number>(0),
    search = useRef<HTMLInputElement>(null);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of games)
      for (const t of g.tags) map.set(t, (map.get(t) || 0) + 1);
    return [...map].sort((a, b) => b[1] - a[1]);
  }, [games]);
  const group = data.groups.find((c) => c.id === f.collection);
  const source = useMemo(() => {
    if (
      !favorites &&
      !f.collection &&
      !f.status &&
      !f.minRating &&
      !f.smart.length &&
      !f.avoid.length &&
      !f.mechanic &&
      !f.must.length &&
      !f.any.length &&
      !f.without.length &&
      f.sort !== "個人評分"
    )
      return games;
    const member = new Set(
      f.collection === -1 ? data.groups.flatMap((c) => c.apps) : group?.apps,
    );
    const subset = games.filter((g) => {
      const r = data.records[g.id];
      if (!accepts(g, catalog, traits, f) || !matches(g, catalog[g.id], f))
        return false;
      if (favorites && !r?.favorite) return false;
      if (
        f.collection &&
        (f.collection === -1 ? member.has(g.id) : !member.has(g.id))
      )
        return false;
      if (f.status && f.status !== (r?.status || "未設定")) return false;
      if (
        f.minRating === -1 ? r?.rating != null : (r?.rating || 0) < f.minRating
      )
        return false;
      return true;
    });
    return subset;
  }, [
    favorites,
    games,
    data,
    group,
    f.collection,
    f.status,
    f.minRating,
    f.smart,
    f.avoid,
    f.mechanic,
    f.must,
    f.any,
    f.without,
    traits,
    f.either,
    catalog,
  ]);
  const notes = useMemo(
    () =>
      new Map(
        games.map((g) => [
          g.id,
          norm(data.records[g.id]?.note || "") +
            " " +
            summaryText(catalog[g.id]),
        ]),
      ),
    [games, data, catalog],
  );
  const result = useMemo(() => {
    const rows = selectGames(source, f, notes);
    if (f.sort === "個人評分")
      rows.sort(
        (a, b) =>
          (data.records[b.id]?.rating || 0) - (data.records[a.id]?.rating || 0),
      );
    return rows;
  }, [source, f, data, notes]);
  const selected = result.filter((g) => chosen.includes(g.id));
  const index = Math.min(current, Math.max(0, result.length - 1)),
    g = result[index];
  const cols = grid ? Math.max(1, Math.floor((width + 16) / 155)) : 1;
  const height = grid ? ((width - 16 * (cols - 1)) / cols) * 1.5 + 79 : 126;
  const jump = useRef<(index: number) => void>(() => {});
  useNearby(result, index, preview);
  const lastScroll = useRef(-Infinity);
  const warmTimer = useRef(0);
  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => resize(entry.contentRect.width));
    ro.observe(list.current!);
    return () => ro.disconnect();
  }, []);
  const leaving = useRef(0);
  function cancel() {
    clearTimeout(leaving.current);
    clearTimeout(warmTimer.current);
    clearTimeout(timer.current);
    clearTimeout(dwell.current);
    timer.current = 0;
    dwell.current = 0;
  }
  function leave() {
    if (pinned) return;
    cancel();
    activate(null);
  }
  useEffect(() => {
    function hidden() {
      if (document.hidden) {
        cancel();
        activate(null);
      }
    }
    document.addEventListener("visibilitychange", hidden);
    return () => {
      cancel();
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
  function reset() {
    chooseGames([]);
    cancel();
    activate(null);
    select(0);
    pin(false);
    list.current?.scrollTo(0, 0);
  }
  function set(p: Partial<Filters>) {
    reset();
    change({ ...f, ...p });
  }
  function clear() {
    reset();
    change(defaults);
  }
  function pick(i: number, lock = true) {
    cancel();
    activate(lock && prefs.auto ? result[i]?.id : null);
    select(i);
    show(true);
    pin(lock);
  }
  function move(i: number, keyboard = false) {
    if (!result.length) return;
    i = (i + result.length) % result.length;
    if (keyboard) {
      cancel();
      select(i);
      show(true);
      pin(true);
      activate(null);
      const id = result[i].id;
      if (prefs.auto)
        dwell.current = window.setTimeout(() => activate(id), 170);
    } else pick(i);
    jump.current(i);
  }
  function toggleTab(v: boolean) {
    reset();
    change({ ...f, collection: 0 });
    tab(v);
  }
  function tag(t: string) {
    if (window.innerWidth < 980) show(false);
    set({ tags: toggle(f.tags, t), exclude: f.exclude.filter((x) => x !== t) });
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        document.querySelector("dialog")
      )
        return;
      if (e.key === "Escape") {
        activate(null);
        cancel();
        open(false);
        pin(false);
        if (window.innerWidth < 980) show(false);
        search.current?.blur();
        return;
      }
      if ((e.target as HTMLElement).matches("input,select,textarea")) return;
      if (e.key === "/") {
        e.preventDefault();
        search.current?.focus();
      }
      const step = (
        {
          ArrowLeft: -1,
          ArrowRight: 1,
          ArrowUp: -cols,
          ArrowDown: cols,
        } as Record<string, number>
      )[e.key];
      if (step) {
        e.preventDefault();
        move(index + step, true);
      }
      if (
        g &&
        e.code === "Space" &&
        preview &&
        !(e.target as HTMLElement).closest("button,a")
      ) {
        e.preventDefault();
        document.querySelector<HTMLButtonElement>(".zoom")?.click();
      }
      if (g && e.key.toLowerCase() === "f") heart(g.id);
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  const reversed = (a: string, b: string) => a !== "" && b !== "" && +a > +b;
  const invalid =
    reversed(f.min, f.max) ||
    reversed(f.year, f.until) ||
    (f.time === "自訂時數" && reversed(f.lo, f.hi));
  const active: [string, Partial<Filters>][] = [];
  for (const k of ["must", "any", "without"] as const)
    for (const t of f[k])
      active.push([labels[k] + " " + t, { [k]: toggle(f[k], t) }]);
  if (f.length) active.push(["主線 " + bandName(f.length), { length: "" }]);
  function focusGame(game: Game) {
    recs(false);
    batchEnd();
    const i = result.findIndex((x) => x.id === game.id);
    if (i >= 0) {
      move(i);
      return;
    }
    reset();
    tab(false);
    change(defaults);
    const target = selectGames(games, defaults).findIndex(
      (x) => x.id === game.id,
    );
    if (target >= 0) {
      select(target);
      requestAnimationFrame(() => jump.current(target));
    }
    show(true);
    pin(true);
    if (prefs.auto) activate(game.id);
  }
  if (f.mechanic) active.push(["機制 " + f.mechanic, { mechanic: "" }]);
  f.smart.forEach((t) =>
    active.push([
      (f.either ? "任一 " : "符合 ") + t,
      { smart: toggle(f.smart, t) },
    ]),
  );
  f.avoid.forEach((t) =>
    active.push(["避開 " + t, { avoid: toggle(f.avoid, t) }]),
  );
  if (f.collection)
    active.push([
      f.collection === -1 ? "尚未分類" : (group?.name ?? "找不到收藏集"),
      { collection: 0 },
    ]);
  if (f.status) active.push([f.status, { status: "" }]);
  if (f.minRating)
    active.push([
      f.minRating === -1 ? "未評分" : "個人 ≥ " + f.minRating,
      { minRating: 0 },
    ]);
  if (f.score || f.ceiling < 100)
    active.push([
      f.score + "–" + f.ceiling + "% 好評",
      { score: 0, ceiling: 100 },
    ]);
  if (f.min || f.max)
    active.push([
      (f.min || 0) + "–" + (f.max || "∞") + " 則",
      { min: "", max: "" },
    ]);
  if (f.source !== defaults.source)
    active.push([f.source, { source: defaults.source }]);
  if (f.time !== defaults.time)
    active.push([
      f.time === "自訂時數"
        ? (f.lo || 0) + "–" + (f.hi || "∞") + " 小時"
        : f.time,
      { time: defaults.time, lo: "", hi: "" },
    ]);
  if (f.lang)
    active.push([languages.find((x) => x[0] === f.lang)![1], { lang: 0 }]);
  if (f.mode)
    active.push([modes.find((x) => x[0] === f.mode)![1], { mode: 0 }]);
  if (f.rating !== "不限") active.push([f.rating, { rating: "不限" }]);
  if (f.year || f.until)
    active.push([
      (f.year || "…") + "–" + (f.until || "…") + " 年",
      { year: "", until: "" },
    ]);
  f.tags.forEach((t) =>
    active.push([(f.all ? "必須 " : "包含 ") + t, { tags: toggle(f.tags, t) }]),
  );
  f.exclude.forEach((t) =>
    active.push(["排除 " + t, { exclude: toggle(f.exclude, t) }]),
  );
  return (
    <>
      <header>
        <div className="brand">
          <Gamepad2 />
          Game<span>Explorer</span>
        </div>
        <nav>
          <button
            className={!favorites && !f.collection ? "active" : ""}
            onClick={() => toggleTab(false)}
          >
            <Library />
            遊戲庫
          </button>
          <button
            className={favorites ? "active" : ""}
            onClick={() => toggleTab(true)}
          >
            <Heart />
            我的最愛{likes.length > 0 ? " " + likes.length : ""}
          </button>
          <button
            className={f.collection && !favorites ? "active" : ""}
            onClick={() => groupsDialog(true)}
          >
            <Folders />
            收藏集
          </button>
          <button
            className="recommend"
            aria-label="今天玩什麼"
            title="今天玩什麼？"
            onClick={() => {
              cancel();
              activate(null);
              recs(true);
            }}
          >
            <Sparkles />
            <span>推薦</span>
          </button>
          <SteamSync
            review={() => {
              setReviewTab(true);
              openSettings(true);
            }}
            refresh={refreshGames}
            ref={familySync}
          />
          <button
            className="prefsButton"
            title="設定"
            aria-label="設定"
            onClick={() => {
              cancel();
              activate(null);
              setReviewTab(false);
              openSettings(true);
            }}
          >
            <Gear />
          </button>
        </nav>
        <div className="search">
          <Search />
          <input
            placeholder="搜尋遊戲、玩法、標籤、筆記…"
            aria-label="搜尋遊戲"
            ref={search}
            value={f.query}
            onChange={(e) => set({ query: e.target.value })}
          />
          <button
            className="aiEntry"
            title="AI 智慧搜尋與批次分析"
            onClick={() => {
              cancel();
              activate(null);
              openAI(true);
            }}
          >
            <Sparkles />
            AI
          </button>
          {f.query ? (
            <button aria-label="清除搜尋" onClick={() => set({ query: "" })}>
              <X />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
        <button
          className="primary"
          title="從結果中隨機選一款"
          disabled={!result.length}
          onClick={() =>
            move(index + 1 + Math.floor(Math.random() * (result.length - 1)))
          }
        >
          <Dices />
          隨機挑選
        </button>
      </header>
      <div
        className={
          "layout" + (drawer ? " drawer" : "") + (preview ? " previewing" : "")
        }
      >
        {drawer && <div className="shade" onClick={() => open(false)} />}
        <Sidebar
          mechanics={ai.job?.mechanics || []}
          data={data}
          f={f}
          counts={counts}
          set={set}
          clear={clear}
          close={() => open(false)}
          save={() => manage(true)}
        />
        <main>
          <div className="line toolbar">
            <button
              className="compact"
              onClick={() => open(true)}
              title="篩選條件"
            >
              <SlidersHorizontal />
            </button>
            <h1 title={group?.name}>
              {favorites ? "我的最愛" : group?.name || "所有遊戲"}
            </h1>
            <span className="count">{result.length}</span>
            <div className="tools">
              <button
                title="批次管理"
                aria-pressed={batch}
                className={batch ? "accent" : ""}
                onClick={() => {
                  cancel();
                  activate(null);
                  batch ? batchEnd() : batchMode(true);
                }}
              >
                <ListChecks />
              </button>
              <button title="儲存及載入篩選" onClick={() => manage(true)}>
                <Bookmark />
              </button>
              <div className="sort">
                <ArrowDownWideNarrow />
                <select
                  aria-label="排序"
                  value={f.sort}
                  onChange={(e) => set({ sort: e.target.value })}
                >
                  {[
                    "精選排序",
                    "好評率最高",
                    "評論數最多",
                    "最新發售",
                    "遊玩最久",
                    "個人評分",
                    "名稱 A–Z",
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                <ChevronDown />
              </div>
              <div className="switch">
                {[true, false].map((v) => (
                  <button
                    key={String(v)}
                    aria-label={v ? "封面牆" : "詳細列表"}
                    className={grid === v ? "on" : ""}
                    onClick={() => view(v)}
                  >
                    {v ? <LayoutGrid /> : <List />}
                  </button>
                ))}
              </div>
              {!preview && (
                <button title="開啟預覽" onClick={() => show(true)}>
                  <PanelRightOpen />
                </button>
              )}
            </div>
          </div>
          {batch && (
            <div className="batchbar">
              <b>已選 {selected.length} 款</b>
              <button
                onClick={() =>
                  chooseGames(
                    selected.length === result.length
                      ? []
                      : result.map((g) => g.id),
                  )
                }
              >
                {selected.length === result.length ? "取消全選" : "全選結果"}
              </button>
              <button
                className="primary"
                disabled={!selected.length}
                onClick={() => edit(selected)}
              >
                編輯所選
              </button>
              <button aria-label="結束批次" onClick={batchEnd}>
                <X />
              </button>
            </div>
          )}
          {!!active.length && (
            <div className="chips activeTags">
              {active.map(([s, p]) => (
                <button key={s} onClick={() => set(p)}>
                  {s}
                  <X />
                </button>
              ))}
              <button onClick={clear}>清除全部</button>
            </div>
          )}
          {preview && <Splitter />}
          <VirtualShelf
            scroll={list}
            count={result.length}
            cols={cols}
            height={height}
            jump={jump}
            leave={() => {
              lastScroll.current = performance.now();
              leave();
            }}
            renderRow={(row) => (
              <div
                key={row.key}
                className={"row " + (grid ? "grid" : "listing")}
                style={{
                  transform: "translateY(" + row.start + "px)",
                  gridTemplateColumns: "repeat(" + cols + ",minmax(0,1fr))",
                }}
              >
                {result
                  .slice(row.index * cols, (row.index + 1) * cols)
                  .map((game, j) => {
                    const i = row.index * cols + j,
                      loved = likes.includes(game.id);
                    return (
                      <article
                        className={
                          preview && g.id === game.id ? "selected" : ""
                        }
                        key={game.id}
                        onPointerEnter={(e) => {
                          if (
                            batch ||
                            pinned ||
                            !preview ||
                            window.innerWidth < 980 ||
                            e.pointerType !== "mouse"
                          )
                            return;
                          cancel();
                          if (game.id !== mediaId) activate(null);
                          const card = e.currentTarget;
                          const settle = Math.max(
                            0,
                            100 - (performance.now() - lastScroll.current),
                          );
                          warmTimer.current = window.setTimeout(
                            () => {
                              if (card.matches(":hover")) {
                                warm(game.images.shot0 ?? game.images.header0);
                                if (game.trailer && prefs.auto)
                                  void import("hls.js").catch(() => {});
                              }
                            },
                            Math.max(65, settle),
                          );
                          if (i !== index)
                            timer.current = window.setTimeout(
                              () => select(i),
                              145,
                            );
                          if (prefs.auto)
                            dwell.current = window.setTimeout(() => {
                              if (
                                card.isConnected &&
                                card.matches(":hover") &&
                                !document.hidden
                              )
                                activate(game.id);
                            }, prefs.delay);
                        }}
                        onPointerLeave={() => {
                          if (pinned) return;
                          cancel();
                          leaving.current = window.setTimeout(leave, 400);
                        }}
                      >
                        <button
                          className="card"
                          title={
                            batch
                              ? "切換選取 " + game.name
                              : game.name + " · 點擊固定或解除預覽"
                          }
                          onClick={() =>
                            batch
                              ? chooseGames(toggle(chosen, game.id))
                              : pick(i, !(pinned && index === i))
                          }
                        >
                          <div className="poster">
                            {batch ? (
                              <span
                                className={
                                  "pickMark " +
                                  (chosen.includes(game.id) ? "checked" : "")
                                }
                              >
                                {chosen.includes(game.id) ? (
                                  <CheckSquare />
                                ) : (
                                  <Box />
                                )}
                              </span>
                            ) : (
                              data.records[game.id]?.status && (
                                <span className="statusBadge">
                                  {data.records[game.id].status}
                                </span>
                              )
                            )}
                            {game.images.cover0 ? (
                              <img
                                decoding="async"
                                src={game.images.cover0}
                                onError={(e) => {
                                  e.currentTarget.style.visibility = "hidden";
                                }}
                                key={game.images.cover0}
                                alt=""
                              />
                            ) : (
                              <Gamepad2 />
                            )}
                          </div>
                          <div className="info">
                            <strong>{game.name}</strong>
                            <Score g={game} />
                            {!grid && <p>{game.description || "暫無介紹"}</p>}
                          </div>
                        </button>
                        <button
                          aria-label={
                            (loved ? "移除最愛 " : "加入最愛 ") + game.name
                          }
                          className={"heart" + (loved ? " loved" : "")}
                          onClick={() => heart(game.id)}
                        >
                          <Heart />
                        </button>
                      </article>
                    );
                  })}
              </div>
            )}
          >
            {!g && (
              <div className="empty">
                <Search />
                <h3>
                  {invalid
                    ? "篩選下限不能大於上限"
                    : favorites && !likes.length
                      ? "還沒有最愛遊戲"
                      : !games.length
                        ? "遊戲庫目前是空的，請按上方同步"
                        : "沒有符合條件的遊戲"}
                </h3>
                <button
                  className="primary"
                  onClick={() => {
                    clear();
                    toggleTab(false);
                  }}
                >
                  查看所有遊戲
                </button>
              </div>
            )}
          </VirtualShelf>
        </main>
        {preview && g && (
          <>
            <div className="shade mobile" onClick={() => show(false)} />
            <Preview
              prefs={prefs}
              key={g.id}
              g={g}
              enter={() => clearTimeout(leaving.current)}
              discover={
                <>
                  <Duration
                    g={g}
                    traits={traits}
                    mark={(t) =>
                      saveTraits({
                        ...traits,
                        [g.id]: toggle(traits[g.id] || [], t),
                      })
                    }
                  />
                  <Similar
                    games={games}
                    g={g}
                    catalog={catalog}
                    choose={focusGame}
                  />
                </>
              }
              aiRow={
                catalog[g.id] ? (
                  <Summary
                    r={catalog[g.id]}
                    filter={(t) => {
                      set({ mechanic: t });
                      if (window.innerWidth < 980) show(false);
                    }}
                  />
                ) : null
              }
              personalRow={
                <PersonalRow data={data} id={g.id} edit={() => editGame(g)} />
              }
              active={
                mediaId === g.id &&
                !aiOpen &&
                !modal &&
                !batch &&
                !editing.length &&
                !groupsOpen
              }
              playMedia={(on) => {
                cancel();
                activate(on ? g.id : null);
              }}
              favorite={likes.includes(g.id)}
              star={() => heart(g.id)}
              tag={tag}
              pinned={pinned}
              pin={() => pin(!pinned)}
              close={() => {
                cancel();
                activate(null);
                show(false);
                pin(false);
              }}
            />
          </>
        )}
        {preview && !g && (
          <aside className="preview blank">沒有可預覽的遊戲</aside>
        )}
      </div>
      {settings && (
        <Modal close={() => openSettings(false)}>
          <PreferencesDialog
            reviewTab={reviewTab}
            refresh={refreshGames}
            startFamily={(request) => {
              openSettings(false);
              familySync.current?.(request);
            }}
            job={ai.job}
            prefs={prefs}
            apply={(v) => {
              savePrefs(v);
              openSettings(false);
            }}
          />
        </Modal>
      )}
      {recommend && (
        <Modal close={() => recs(false)}>
          <Recommend
            games={result}
            all={games}
            data={data}
            catalog={catalog}
            traits={traits}
            choose={focusGame}
          />
        </Modal>
      )}
      {aiOpen && (
        <Modal close={() => openAI(false)}>
          <AIConsole
            ai={ai}
            items={result}
            games={games}
            selected={selected}
            one={g}
            query={f.query}
            apply={(v) => {
              reset();
              batchEnd();
              tab(false);
              change(v);
              openAI(false);
              if (window.innerWidth < 980) show(false);
            }}
          />
        </Modal>
      )}
      {notice && (
        <button className="notice" role="alert" onClick={() => notify("")}>
          {notice}
          <X />
        </button>
      )}
      {groupsOpen && (
        <Modal close={() => groupsDialog(false)}>
          <Collections
            data={data}
            save={commit}
            select={(id) => {
              reset();
              batchEnd();
              change({ ...defaults, collection: id });
              tab(false);
              groupsDialog(false);
              if (window.innerWidth < 980) show(false);
            }}
          />
        </Modal>
      )}
      {editing.length > 0 && (
        <Modal close={() => edit([])}>
          <Editor
            items={editing}
            data={data}
            save={async (c) => {
              await commit(c);
              batchEnd();
            }}
            close={() => edit([])}
          />
        </Modal>
      )}
      {modal && (
        <Modal close={() => manage(false)}>
          <div className="presets">
            <h2>我的篩選</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const name = String(
                  new FormData(e.currentTarget).get("name"),
                ).trim();
                if (name && !saved.some((s) => s.name === name)) {
                  save([...saved, { name, f }]);
                  e.currentTarget.reset();
                } else alert("請輸入尚未使用的名稱");
              }}
            >
              <input
                name="name"
                required
                maxLength={40}
                placeholder="為目前的篩選命名"
              />
              <button className="primary">儲存</button>
            </form>
            {saved.map((s, i) => (
              <div className="line" key={s.name}>
                <button
                  onClick={() => {
                    reset();
                    change({ ...defaults, ...s.f });
                    manage(false);
                    open(false);
                  }}
                >
                  {s.name}
                </button>
                <button
                  aria-label={"刪除 " + s.name}
                  onClick={() => save(saved.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
async function boot() {
  root.render(<p className="loading">正在載入本機遊戲庫…</p>);
  try {
    const status = await fetch("/api/setup", { cache: "no-store" });
    if (!status.ok) throw Error();
    const info: SetupInfo = await status.json();
    if (!info.ready) {
      root.render(<Welcome info={info} ready={boot} />);
      return;
    }
    const res = await fetch("/api/games", { cache: "no-store" });
    if (!res.ok) throw Error();
    const games: Game[] = await res.json();
    root.render(<App games={games} initialData={await initial(games)} />);
  } catch {
    root.render(
      <p className="loading">
        無法讀取遊戲庫。請確認本機服務正在執行。
        <button onClick={boot}>重試</button>
      </p>,
    );
  }
}
void boot();
