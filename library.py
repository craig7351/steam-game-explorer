import json
import hashlib
from html import escape
import os
from pathlib import Path
import re
import time
import httpx

ROOT = Path(__file__).resolve().parent
ENV = ROOT / ".env"
OUT = ROOT / "results"
URL = "https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/"


class Problem(Exception):
    pass


FIELDS = ("STEAM_ID", "STEAM_WEB_API_KEY")
SETTING = re.compile(
    r"^[ \t]*(?:export[ \t]+)?(STEAM_ID|STEAM_WEB_API_KEY)[ \t]*=[ \t]*([^#\r\n]*?)([ \t]*(?:#[^\r\n]*)?)(?=\r?$)",
    re.M,
)


def config(*, file_only=False):
    text = ENV.read_text("utf-8-sig") if ENV.exists() else ""
    vals = {m[1]: m[2].strip().strip(chr(34) + chr(39)) for m in SETTING.finditer(text)}
    return tuple(
        vals.get(k, "" if file_only else os.getenv(k, "")).strip() for k in FIELDS
    )


def validate(sid, key):
    if not re.fullmatch("[0-9]{17}", sid):
        raise Problem("Steam ID 必須是 17 位數字。")
    if not re.fullmatch("[0-9A-Fa-f]{32}", key):
        raise Problem("API Key 應為 32 位十六進位字元。")


def clear_config():
    _update_env({})


def save_config(sid, key):
    validate(sid, key)
    _update_env(dict(zip(FIELDS, (sid, key))))


def _update_env(values):
    raw = ENV.read_bytes() if ENV.exists() else b""
    text = raw.decode("utf-8-sig")
    newline = "\r\n" if "\r\n" in text else "\n"
    seen = set()

    def change(match):
        if match[1] not in values:
            return ""
        seen.add(match[1])
        return match[0][: match.start(2) - match.start()] + values[match[1]] + match[3]

    text = SETTING.sub(change, text)
    for name in values:
        if name not in seen:
            if text and not text.endswith("\n"):
                text += newline
            text += name + "=" + values[name] + newline
    if raw.startswith(b"\xef\xbb\xbf"):
        text = "\ufeff" + text
    tmp = ENV.with_name(ENV.name + ".tmp")
    try:
        tmp.write_bytes(text.encode("utf8"))
        tmp.replace(ENV)
    finally:
        tmp.unlink(missing_ok=True)


def write(path, text):
    tmp = path.with_name(path.name + ".tmp")
    try:
        tmp.write_text(text, encoding="utf8")
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def merge(sid, rows, stats, family=None):
    path = OUT / "family.json"
    if family is None:
        family = json.loads(path.read_text("utf-8-sig")) if path.exists() else {}
    if family.get("account") != hashlib.sha256(sid.encode()).hexdigest():
        family = {}
    shared = {r["app"]: r["name"] for r in family.get("rows", [])}
    if len(shared) != family.get("included", 0) or len(shared) != len(
        family.get("rows", [])
    ):
        raise Problem("家庭快照筆數不一致，請重新匯入。")
    own = {r["app"]: r for r in rows}
    merged = []
    for app in sorted(own.keys() | shared.keys()):
        game = own.get(app, {})
        merged.append(
            dict(
                app=app,
                name=shared.get(app) or game.get("name", ""),
                personal_name=game.get("name"),
                minutes=game.get("minutes"),
                personal=app in own,
                family=app in shared,
            )
        )
    stats.update(
        family_date=family.get("date"),
        family_included=len(shared),
        overlap=len(shared.keys() & own.keys()),
        family_only=len(shared.keys() - own.keys()),
        combined=len(merged),
    )
    if any(
        type(r["app"]) is not int or r["app"] <= 0 or not isinstance(r["name"], str)
        for r in merged
    ):
        raise Problem("親友快照格式錯誤，請重新匯入。")
    return merged


def combine(sid, rows, stats):
    merged = merge(sid, rows, stats)
    write(
        OUT / "combined.json",
        json.dumps(dict(stats=stats, rows=merged), ensure_ascii=False, indent=2),
    )
    report = [
        """<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Game Explorer · 收藏庫</title>
<style>body{background:#101823;color:#e5effa;font:16px/1.6 system-ui;margin:4vw auto;padding:0 4vw;max-width:1050px}
small,output{color:#67e6c5}p{color:#a7bbd1}input,select{background:#203148;color:white;padding:10px;border-radius:7px;border:1px solid #496384;font:inherit;margin:4px}
table{width:100%;border-collapse:collapse;margin-top:18px}td,th{padding:9px;text-align:left;border-bottom:1px solid #2b4055}
th{position:sticky;top:0;background:#203148}td+td{white-space:nowrap;color:#a7bbd1}a{color:#c0e6fe;text-decoration:none}a:hover{text-decoration:underline}</style>
<small>GAME EXPLORER　/　PHASE 0</small>""",
        f"<h1>我的收藏庫 · {len(merged)} 款</h1>",
        f"<p>個人清單 {len(rows)}　親友群組 {stats['family_included']}　重疊 {stats['overlap']}　親友新增 {stats['family_only']}</p>",
        f"<p>個人查詢 {stats['checked']}　親友快照 {stats['family_date'] or '未匯入'}<br>親友清單只包含 Steam 列入共享的項目。未知代表未取得本人的遊玩時間。</p>",
        """<input id="q" placeholder="搜尋名稱或 AppID"><select id="scope"><option value="">全部來源</option>
    <option value="f">僅親友群組</option><option value="p">僅個人清單</option><option value="b">兩者都有</option></select>
    <output></output><table><thead><tr><th>遊戲</th><th>來源</th><th>本人分鐘</th><th>AppID</th></tr></thead><tbody>""",
    ]
    for r in sorted(merged, key=lambda x: x["name"].casefold()):
        code = ("b" if r["personal"] else "f") if r["family"] else "p"
        source = {"b": "兩者都有", "f": "親友", "p": "個人"}[code]
        name = escape(r["name"])
        alternate = escape(r["personal_name"] or "")
        app = r["app"]
        mins = r["minutes"] if r["minutes"] is not None else "未知"
        report.append(
            f'<tr data-source="{code}" data-alt="{alternate}"><td><a href="https://store.steampowered.com/app/{app}/">{name}</a></td><td>{source}</td><td>{mins}</td><td>{app}</td></tr>'
        )
    report.append("""</tbody></table><script>
const q=document.querySelector('#q'),scope=document.querySelector('#scope');
function filter(){let n=0;for(const r of document.querySelectorAll('tbody tr')){
r.hidden=!!(scope.value&&scope.value!==r.dataset.source)||![r.cells[0].textContent,r.dataset.alt,r.cells[3].textContent].some(t=>t.toLowerCase().includes(q.value.trim().toLowerCase()));
if(!r.hidden)n++}document.querySelector('output').textContent=n+' 款'}
q.oninput=scope.onchange=filter;filter()</script></html>""")
    write(OUT / "combined.html", "\n".join(report))
    return merged


def owned(sid, key):
    validate(sid, key)
    res = httpx.get(
        URL,
        headers={"x-webapi-key": key},
        params={"steamid": sid, "include_appinfo": 1, "include_played_free_games": 1},
        follow_redirects=False,
        trust_env=False,
        timeout=30,
    )
    if res.status_code != 200:
        raise Problem(f"Steam 回傳 HTTP {res.status_code}，請確認金鑰或稍後重試。")
    body = res.json().get("response", {})
    games = body.get("games", [] if body.get("game_count") == 0 else None)
    if not isinstance(games, list):
        raise Problem("未取得遊戲，請確認 Steam ID、遊戲庫可見性及帳號是否有遊戲。")
    if body.get("game_count") != len(games):
        raise Problem("Steam 回報筆數與清單長度不一致，請重試。")
    ids = [g.get("appid") for g in games]
    if any(type(i) is not int or i <= 0 for i in ids) or len(ids) != len(set(ids)):
        raise Problem("清單包含重複或無效的 AppID。")
    rows = []
    for g in games:
        n = g.get("playtime_forever")
        rows.append(
            dict(
                app=g["appid"],
                name=(g.get("name") or "").strip(),
                minutes=n if type(n) is int and n >= 0 else None,
            )
        )
    stats = dict(
        checked=time.strftime("%Y-%m-%d %H:%M:%S"),
        declared=len(games),
        unique=len(set(ids)),
        missing_names=sum(not r["name"] for r in rows),
        missing_minutes=sum(r["minutes"] is None for r in rows),
        zero_minutes=sum(r["minutes"] == 0 for r in rows),
    )
    return stats, rows


def audit(sid, key, remember=False):
    stats, rows = owned(sid, key)
    if remember:
        save_config(sid, key)
    OUT.mkdir(exist_ok=True)
    combine(sid, rows, stats)
    write(
        OUT / "library.json",
        json.dumps(dict(stats=stats, rows=rows), ensure_ascii=False, indent=2),
    )
    write(OUT / "summary.json", json.dumps(stats, indent=2))
    return stats, rows
