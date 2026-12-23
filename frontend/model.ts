export type Game = {
  id: number;
  controller: boolean;
  duration?: {
    id: number;
    main: number | null;
    plus: number | null;
    full: number | null;
    samples: number;
  } | null;
  name: string;
  title: string | null;
  alias: string | null;
  hint?: string | null;
  personal: number;
  family: number;
  description: string | null;
  pct: number | null;
  total: number | null;
  minutes: number | null;
  year: number | null;
  langs: number[];
  modes: number[];
  tags: string[];
  images: Record<string, string>;
  trailer: string | null;
  dev: string;
};
export const defaults = {
  query: "",
  mechanic: "",
  must: [] as string[],
  any: [] as string[],
  without: [] as string[],
  length: "",
  smart: [] as string[],
  avoid: [] as string[],
  either: false,
  collection: 0,
  status: "",
  minRating: 0,
  score: 0,
  ceiling: 100,
  min: "",
  max: "",
  source: "全部來源",
  time: "不限時間",
  lo: "",
  hi: "",
  lang: 0,
  mode: 0,
  year: "",
  until: "",
  tags: [] as string[],
  exclude: [] as string[],
  all: false,
  rating: "不限",
  sort: "精選排序",
};
export type Filters = typeof defaults;
export const toggle = <T>(a: T[], v: T) =>
  a.includes(v) ? a.filter((x) => x !== v) : [...a, v];
export const languages = [
  [7, "繁體中文"],
  [6, "簡體中文"],
  [10, "日文"],
  [1, "德文"],
  [3, "義大利文"],
  [4, "韓文"],
  [-1, "英文"],
] as const;
export const modes = [
  [2, "單人"],
  [1, "多人"],
  [9, "合作"],
  [38, "線上合作"],
  [39, "同機合作"],
] as const;
const featured = [
  1332010, 2358720, 413150, 588650, 1868140, 1057090, 620, 292030, 2379780,
  1426210, 1593500, 105600, 526870, 548430, 268910, 2592160,
];
function rank(g: Game) {
  const i = featured.indexOf(g.id);
  return i >= 0
    ? 1000 - i
    : (g.pct ?? 0) * ((g.total || 0) / ((g.total || 0) + 1000));
}
export const norm = (s: string) => s.normalize("NFKC").toLowerCase().trim();
export function selectGames(
  games: Game[],
  f: Filters,
  notes?: Map<number, string>,
) {
  const terms = norm(f.query).split(/\s+/).filter(Boolean);
  return ordered(games, f.sort).filter((g) => {
    if (
      (f.source === "個人遊戲庫" && !g.personal) ||
      (f.source === "僅親友新增" && (!g.family || g.personal)) ||
      (f.source === "本機推測" && (g.personal || g.family)) ||
      (f.source === "兩者都有" && !(g.personal && g.family))
    )
      return false;
    if (
      (f.rating === "無評分" && g.pct !== null) ||
      (f.rating === "有評分" && g.pct === null)
    )
      return false;
    if (
      (f.score > 0 || f.ceiling < 100) &&
      (g.pct === null || g.pct < f.score || g.pct > f.ceiling)
    )
      return false;
    if (
      (f.min && (g.total === null || g.total < +f.min)) ||
      (f.max && (g.total === null || g.total > +f.max))
    )
      return false;
    if (
      (f.year && (!g.year || g.year < +f.year)) ||
      (f.until && (!g.year || g.year > +f.until))
    )
      return false;
    const main = g.duration?.main;
    if (f.length === "未知" && main) return false;
    if (f.length && f.length !== "未知") {
      const [lo, hi] = f.length.split("-").map(Number);
      if (!main || main <= lo * 3600 || (hi && main > hi * 3600)) return false;
    }
    const m = g.minutes;
    if (
      (f.time === "未遊玩" && m !== 0) ||
      (f.time === "已遊玩" && !(m !== null && m > 0)) ||
      (f.time === "時間未知" && m !== null)
    )
      return false;
    if (
      f.time === "自訂時數" &&
      (m === null || (f.lo && m < +f.lo * 60) || (f.hi && m > +f.hi * 60))
    )
      return false;
    if (
      (f.lang && !g.langs.includes(f.lang === -1 ? 0 : f.lang)) ||
      (f.mode && !g.modes.includes(f.mode))
    )
      return false;
    if (f.exclude.some((t) => g.tags.includes(t))) return false;
    if (
      f.tags.length &&
      !(f.all
        ? f.tags.every((t) => g.tags.includes(t))
        : f.tags.some((t) => g.tags.includes(t)))
    )
      return false;
    if (terms.length) {
      let index = searchIndex.get(g);
      if (index === undefined) {
        index = norm(
          [
            g.name,
            g.title,
            g.alias,
            g.description,
            g.id,
            g.dev,
            ...g.tags,
          ].join(" "),
        );
        searchIndex.set(g, index);
      }
      if (
        !terms.every((t) => index.includes(t) || notes?.get(g.id)?.includes(t))
      )
        return false;
    }
    return true;
  });
}

// Snapshots are immutable. Replacing a library drops its cached ordering.
const searchIndex = new WeakMap<Game, string>();
const orders = new WeakMap<Game[], Map<string, Game[]>>();
const collator = new Intl.Collator("zh-TW");
function ordered(games: Game[], sort: string) {
  let cache = orders.get(games);
  if (!cache) {
    cache = new Map();
    orders.set(games, cache);
  }
  const hit = cache.get(sort);
  if (hit) return hit;
  const fields: Record<string, "pct" | "total" | "year" | "minutes"> = {
    好評率最高: "pct",
    評論數最多: "total",
    最新發售: "year",
    遊玩最久: "minutes",
  };
  const field = fields[sort];
  const sorted = games
    .slice()
    .sort((a, b) =>
      sort === "名稱 A–Z"
        ? collator.compare(a.name, b.name)
        : field
          ? (b[field] ?? -1) - (a[field] ?? -1) ||
            (b.total ?? 0) - (a.total ?? 0)
          : rank(b) - rank(a),
    );
  cache.set(sort, sorted);
  return sorted;
}
