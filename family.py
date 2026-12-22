"""Read the signed-in user's visible Included Games in a dedicated Steam window."""

import hashlib
import json
import re
import struct
import threading
import time
import winreg
from urllib.parse import urlsplit
from collections import defaultdict
from datetime import date
from pathlib import Path

import library
import sync

desktop = False
URL = "https://store.steampowered.com/account/familymanagement/?tab=library&l=tchinese"

# Steam virtualizes the shelf. Only expand the Included section; never inspect
# login fields, application state or browser storage. Check origin on every pass.
READ = r"""(() => {
  if (location.origin !== 'https://store.steampowered.com' ||
      !/^\/account\/familymanagement\/?$/.test(location.pathname)) return {login:true};
  const accounts = new Set([...document.querySelectorAll('#global_actions a[href*="/profiles/"]')]
    .map(a=>a.href.match(/^https:\/\/steamcommunity\.com\/profiles\/(\d{17})(?:\/|$)/)?.[1]).filter(Boolean));
  if(accounts.size!==1) return {waiting:true};
  const account = [...accounts][0];
  if(account !== '__ACCOUNT__') return {mismatch:true};
  const heading = [...document.querySelectorAll('div,span,h2,h3')].find(e=>
    e.childElementCount===0 && /^(包含的遊戲|包含的游戏|included games|games included)$/i.test(e.textContent.trim()));
  const root=heading?.parentElement?.parentElement;
  if(!root || /排除的遊戲|排除的游戏|免費遊戲|免费游戏|excluded games|free games/i.test(
     [...root.children].map(el=>el.firstElementChild?.firstElementChild?.textContent).join('\n'))) return {waiting:true};
  const total=Number(heading.parentElement.textContent.replace(/[,，\s]/g,'').match(/\d+/)?.[0]);
  if(!Number.isInteger(total)) return {waiting:true};
  const expand=[...root.querySelectorAll('button,[role=button],div')].find(e=>
    /^(顯示全部|显示全部|show all|view all)$/i.test(e.textContent.trim()) && e.getClientRects().length && (e.matches('button,[role=button]') || !e.childElementCount));
  if(expand){expand.click();heading.scrollIntoView();return {expanding:true}}
  const items=[...root.querySelectorAll('img[alt]')].flatMap(img=>{
    const name=img.alt.trim();
    if(!name || !img.getClientRects().length) return [];
    const match=img.src.match(/\/(?:apps|app)\/(\d+)\//) || img.closest('a')?.href.match(/\/app\/(\d+)/);
    return [[name,match?Number(match[1]):null]];
  });
  const rect=root.getBoundingClientRect();
  const bottom=rect.bottom<=innerHeight+4;
  if(bottom) heading.scrollIntoView();
  else window.scrollBy(0,Math.min(rect.bottom-innerHeight+3,Math.max(220,innerHeight*.74)));
  // WebView2 can defer scroll events while its window is occluded.
  window.dispatchEvent(new Event("scroll"));
  return {items,total,bottom};
})()"""


def account(sid):
    return hashlib.sha256(sid.encode()).hexdigest()


def current(sid):
    path = library.OUT / "family.json"
    if not path.is_file():
        return None
    data = json.loads(path.read_text("utf-8-sig"))
    return (
        data if isinstance(data, dict) and data.get("account") == account(sid) else None
    )


def validate(data, sid):
    if not isinstance(data, dict) or data.get("account") != account(sid):
        raise library.Problem("親友快照與目前 Steam ID 不符。")
    rows = data.get("rows")
    if (
        not isinstance(rows, list)
        or not 0 < len(rows) <= 50000
        or type(data.get("included")) is not int
        or len(rows) != data["included"]
    ):
        raise library.Problem("親友遊戲數量不符或清單為空，已保留原資料。")
    try:
        day = date.fromisoformat(data["date"]).isoformat()
    except (TypeError, ValueError, KeyError):
        raise library.Problem("親友快照日期格式錯誤。") from None
    clean = {}
    for r in rows:
        if not isinstance(r, dict):
            raise library.Problem("親友清單格式錯誤。")
        app, name = r.get("app"), r.get("name")
        if (
            type(app) is not int
            or not 0 < app < 2**32
            or app in clean
            or not isinstance(name, str)
            or not 0 < len(name.strip()) <= 512
            or "\0" in name
        ):
            raise library.Problem("親友清單包含重複或無效的 AppID 或名稱。")
        clean[app] = name.strip()
    return dict(
        account=account(sid),
        date=day,
        included=len(clean),
        rows=[dict(app=a, name=n) for a, n in clean.items()],
    )


def lookup(names):
    """Read only app IDs and exact names from Steam's sharded game metadata."""
    matches = defaultdict(set)
    if not names:
        return matches
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as key:
            root = Path(winreg.QueryValueEx(key, "SteamPath")[0]) / "appcache/appinfo"
    except OSError:
        return matches
    wanted = {name.encode() + b"\0": name for name in names}
    # appinfo object, numeric appid field, common object (binary KeyValues).
    marker = re.compile(rb"\x00\0{4}\x02\x01\0{3}(.{4})\x00\x02\0{3}", re.S)
    for path in root.glob("appinfo_*.vdf"):
        sync.checkpoint()
        try:
            if path.stat().st_size > 64 * 1024 * 1024:
                continue
            raw = path.read_bytes()
        except OSError:
            continue
        if not raw.startswith(b"*DV\x07"):
            continue
        start = raw.find(b"appinfo\0appid\0common\0")
        if start < 0:
            continue
        keys = raw[start:].split(b"\0", int.from_bytes(raw[24:28], "little"))
        allowed = {
            i
            for i, k in enumerate(keys)
            if k in (b"name", b"tchinese", b"schinese", b"english")
        }
        for m in marker.finditer(raw, start):
            app = struct.unpack("<I", m[1])[0]
            for text, name in wanted.items():
                at = raw.find(text, m.end(), m.end() + 8192)
                if (
                    at >= m.end() + 5
                    and raw[at - 5] == 1
                    and int.from_bytes(raw[at - 4 : at], "little") in allowed
                    and not marker.search(raw, m.end(), at)
                ):
                    matches[name].add(app)
    return matches


def resolve(sid, items, total):
    by_id = {app: name for name, app in items if app}
    unknown = {name for name, app in items if not app} - set(by_id.values())
    existing = current(sid)
    candidates = defaultdict(set)
    if existing:
        for row in existing["rows"]:
            if row["name"] in unknown:
                candidates[row["name"]].add(row["app"])
    for name, ids in lookup(unknown).items():
        candidates[name].update(ids)
    for name in unknown:
        if len(candidates[name]) == 1:
            by_id[next(iter(candidates[name]))] = name
    if len(by_id) != total:
        raise library.Problem(
            f"僅確認 {len(by_id)} / {total} 款。請開啟 Steam 客戶端更新遊戲資料後重試，原快照已保留。"
        )
    return validate(
        dict(
            account=account(sid),
            date=date.today().isoformat(),
            included=total,
            rows=[dict(app=a, name=n) for a, n in by_id.items()],
        ),
        sid,
    )


def read_online(sid, progress):
    if not desktop:
        raise library.Problem("請使用桌面版同步 Steam 親友群組。")
    import webview

    closed = threading.Event()
    win = None
    try:
        win = webview.create_window(
            "Steam 親友收藏庫 · 請登入本人帳號，讀取時請勿捲動",
            URL,
            width=1120,
            height=850,
            min_size=(800, 560),
        )
        win.events.closed += closed.set
        js = READ.replace("__ACCOUNT__", sid)
        items = set()
        total = None
        passes = 0
        deadline = time.monotonic() + 210
        last_count = 0
        waiting = None
        while time.monotonic() < deadline:
            sync.checkpoint()
            if closed.wait(0.34):
                raise library.Problem("已取消親友同步，原快照已保留。")
            page = urlsplit(win.get_current_url() or "")
            if (
                page.scheme != "https"
                or page.netloc != "store.steampowered.com"
                or page.path.rstrip("/") != "/account/familymanagement"
            ):
                waiting = None
                continue
            state = win.run_js(js)
            if not isinstance(state, dict):
                continue
            if state.get("mismatch"):
                if not items:
                    progress("帳號不符，請在 Steam 視窗切換至設定中的帳號")
                    closed.wait(1)
                    continue
                raise library.Problem("Steam 帳號已改變，取消親友同步。")
            if "items" not in state:
                if state.get("waiting"):
                    waiting = waiting or time.monotonic()
                    if time.monotonic() - waiting > 20:
                        break
                continue
            if total is not None and total != state["total"]:
                break
            total = state["total"]
            if not 0 < total <= 50000:
                break
            items.update((name, app) for name, app in state["items"])
            if len(items) > last_count:
                last_count = len(items)
                deadline = time.monotonic() + 90
                progress(f"讀取 Steam 親友收藏庫 · {last_count} / {total}")
            if len(items) >= total:
                return resolve(sid, items, total)
            if state["bottom"]:
                passes += 1
                if passes >= 2:
                    break
        raise library.Problem(
            "未取得完整的「包含的遊戲」。請確認已加入 Steam 親友群組並清除篩選後再試。"
        )
    except (library.Problem, sync.Interrupted):
        raise
    except Exception:
        raise library.Problem("無法讀取 Steam 親友頁面，原快照已保留。") from None
    finally:
        if win and not closed.is_set():
            try:
                win.destroy()
            except Exception:
                pass
