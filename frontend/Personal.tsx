import { useState } from "react";
import {
  Folder,
  FolderPlus,
  Check,
  Trash2,
  Pencil,
  Star,
  Plus,
  Minus,
  ChevronRight,
} from "lucide-react";
import type { Game } from "./model";
import "./personal.css";

export const statuses = [
  "待玩",
  "遊玩中",
  "已擱置",
  "已破關",
  "全成就",
  "已棄坑",
  "長期遊玩",
  "沒興趣",
];
type RecordData = {
  favorite: number;
  status: string;
  rating: number | null;
  note: string;
};
type Group = { id: number; name: string; apps: number[] };
export type Personal = { records: Record<number, RecordData>; groups: Group[] };
export type Change = {
  ids?: number[];
  favorite?: boolean;
  status?: string;
  rating?: number | null;
  note?: string;
  create?: string;
  rename?: number;
  delete?: number;
  add?: number[];
  remove?: number[];
};
type Save = (c: Change) => Promise<void>;
export async function personal(change?: Change): Promise<Personal> {
  const r = await fetch(
    "/api/personal",
    change
      ? {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Game-Explorer": "1",
          },
          body: JSON.stringify(change),
        }
      : { cache: "no-store" },
  );
  if (!r.ok) {
    const err = await r.json().catch(() => null);
    throw Error(
      typeof err?.detail === "string"
        ? err.detail
        : "無法儲存，請檢查輸入或本機服務",
    );
  }
  return r.json();
}
export async function initial(games: Game[]) {
  const raw = localStorage.getItem("ge.hearts");
  if (raw && !localStorage.getItem("ge.hearts.migrated")) {
    let old: unknown;
    try {
      old = JSON.parse(raw);
    } catch {
      old = [];
    }
    const ids = games
      .filter((g) => Array.isArray(old) && old.includes(g.id))
      .map((g) => g.id);
    if (ids.length) {
      const merged = await personal({ ids, favorite: true });
      localStorage.setItem("ge.hearts.migrated", "1");
      return merged;
    }
  }
  return personal();
}

export function PersonalRow({
  data,
  id,
  edit,
}: {
  data: Personal;
  id: number;
  edit: () => void;
}) {
  const r = data.records[id],
    groups = data.groups.filter((c) => c.apps.includes(id));
  return (
    <div className="mygame">
      <button onClick={edit}>
        <FolderPlus />
        {r?.status || "管理遊戲"}
        {r?.rating && (
          <span>
            <Star />
            {r.rating}
          </span>
        )}
        <small>
          {groups.length ? groups.length + " 個收藏集" : "收藏與筆記"}
        </small>
        <ChevronRight />
      </button>
      {(groups.length > 0 || r?.note) && (
        <div>
          {groups.map((c) => (
            <span key={c.id}>{c.name}</span>
          ))}
          {r?.note && <p>{r.note}</p>}
        </div>
      )}
    </div>
  );
}

export function Collections({
  data,
  save,
  select,
}: {
  data: Personal;
  save: Save;
  select: (id: number) => void;
}) {
  const [name, setName] = useState(""),
    [rename, setRename] = useState<number>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  function reset() {
    setRename(undefined);
    setName("");
    setError("");
  }
  async function submit(c: Change) {
    setBusy(true);
    try {
      await save(c);
      reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="organizer">
      <h2>我的收藏集</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && name.trim()) submit({ create: name.trim(), rename });
        }}
      >
        <input
          aria-label="收藏集名稱"
          placeholder="新收藏集名稱"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button disabled={busy || !name.trim()} className="primary">
          {rename ? "更新名稱" : "新增"}
        </button>
        {rename && (
          <button type="button" onClick={reset}>
            取消
          </button>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
      {!data.groups.length && (
        <div className="starter">
          <FolderPlus />
          <h3>建立第一個收藏集</h3>
          <p>例如「週末合作」或「開發靈感」。每款遊戲可以加入多個收藏集。</p>
        </div>
      )}
      {data.groups.map((c) => (
        <div key={c.id} className="groupLine">
          <button onClick={() => select(c.id)}>
            <Folder />
            <span>{c.name}</span>
            <small>{c.apps.length} 款</small>
          </button>
          <button
            disabled={busy}
            aria-label={"重新命名 " + c.name}
            onClick={() => {
              setRename(c.id);
              setName(c.name);
              setError("");
            }}
          >
            <Pencil />
          </button>
          <button
            disabled={busy}
            aria-label={"刪除收藏集 " + c.name}
            onClick={() => {
              if (
                confirm(
                  "刪除收藏集「" +
                    c.name +
                    "」？遊戲、筆記及其他收藏集都會保留。",
                )
              )
                submit({ delete: c.id });
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Editor({
  data,
  items,
  save,
  close,
}: {
  data: Personal;
  items: Game[];
  save: Save;
  close: () => void;
}) {
  const single = items.length === 1 ? items[0] : null;
  const original = single ? data.records[single.id] : null;
  const [changes, update] = useState<Change>({}),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const ids = items.map((g) => g.id);
  const groups = data.groups.map((c) => ({
    ...c,
    count: ids.filter((id) => c.apps.includes(id)).length,
  }));
  function membership(c: Group & { count: number }) {
    const add = new Set(changes.add),
      remove = new Set(changes.remove);
    if (add.has(c.id)) {
      add.delete(c.id);
      if (c.count) remove.add(c.id);
    } else if (remove.has(c.id)) remove.delete(c.id);
    else if (c.count === ids.length) remove.add(c.id);
    else add.add(c.id);
    update({ ...changes, add: [...add], remove: [...remove] });
  }
  async function submit() {
    setBusy(true);
    try {
      await save({ ...changes, ids, create: name.trim() || undefined });
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const chosen = changes.status ?? (single ? original?.status || "" : "keep");
  const fav = changes.favorite ?? (single ? !!original?.favorite : undefined);
  const rating =
    changes.rating === undefined ? original?.rating : changes.rating;
  return (
    <div className="organizer editor">
      {single ? (
        <div className="editTitle">
          {single.images.cover0 && <img src={single.images.cover0} alt="" />}
          <div>
            <small>管理遊戲</small>
            <h2>{single.name}</h2>
          </div>
        </div>
      ) : (
        <>
          <h2>批次管理 · {items.length} 款</h2>
          <p>只會更新你在這裡指定的項目。</p>
        </>
      )}
      <div className="editGrid">
        <label>
          遊玩狀態
          <select
            value={chosen}
            onChange={(e) =>
              update({
                ...changes,
                status: e.target.value === "keep" ? undefined : e.target.value,
              })
            }
          >
            {!single && <option value="keep">不變更</option>}
            <option value="">未設定</option>
            {statuses.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          我的最愛
          <select
            value={fav === undefined ? "keep" : String(fav)}
            onChange={(e) =>
              update({
                ...changes,
                favorite:
                  e.target.value === "keep"
                    ? undefined
                    : e.target.value === "true",
              })
            }
          >
            {!single && <option value="keep">不變更</option>}
            <option value="true">加入最愛</option>
            <option value="false">不列入最愛</option>
          </select>
        </label>
        {single && (
          <label>
            個人評分
            <select
              value={rating ?? ""}
              onChange={(e) =>
                update({
                  ...changes,
                  rating: e.target.value ? Number(e.target.value) : null,
                })
              }
            >
              <option value="">未評分</option>
              {Array.from({ length: 19 }, (_, i) => 10 - i / 2).map((n) => (
                <option key={n} value={n}>
                  {n} / 10
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <h3>收藏集</h3>
      <div className="groupChoices">
        {groups.map((c) => {
          const remove = changes.remove?.includes(c.id),
            add = changes.add?.includes(c.id);
          const on = add || (!remove && c.count === items.length),
            partial = !add && !remove && c.count > 0 && c.count < items.length;
          return (
            <button
              key={c.id}
              aria-pressed={partial ? "mixed" : !!on}
              className={on ? "on" : remove ? "red" : ""}
              onClick={() => membership(c)}
            >
              {on ? <Check /> : partial || remove ? <Minus /> : <Plus />}
              {c.name}
              {partial
                ? " (" + c.count + "/" + items.length + ")"
                : remove
                  ? " · 移除"
                  : ""}
            </button>
          );
        })}
      </div>
      <input
        aria-label="新增並加入收藏集"
        placeholder="輸入名稱，建立並加入新收藏集"
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
      />
      {single && (
        <label>
          遊戲筆記
          <textarea
            placeholder="目前進度、下次目標、遊戲設計靈感…"
            maxLength={5000}
            rows={4}
            value={changes.note ?? original?.note ?? ""}
            onChange={(e) => update({ ...changes, note: e.target.value })}
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button onClick={close} disabled={busy}>
          取消
        </button>
        <button className="primary" disabled={busy} onClick={submit}>
          <Check />
          {single ? "儲存變更" : "套用至 " + items.length + " 款"}
        </button>
      </footer>
    </div>
  );
}
