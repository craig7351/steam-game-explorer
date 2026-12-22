"""Local image cache. Re-run after metadata updates or interrupted downloads."""

import io
import json
import sync
import threading
import winreg
from pathlib import Path
from PIL import Image
from sync import DATA, connect, client, task, time, cf, httpx

gate = threading.Lock()
next_request = 0.0


def download(url):
    global next_request
    if not url.startswith("https://shared.fastly.steamstatic.com/store_item_assets/"):
        raise ValueError("unexpected CDN")
    for attempt in range(3):
        sync.checkpoint()
        with gate:
            sync.delay(max(0, next_request - time.monotonic()))
            next_request = time.monotonic() + 0.055
        try:
            res = client.get(url)
            if res.status_code == 429:
                with gate:
                    next_request = time.monotonic() + max(
                        60, int(res.headers.get("retry-after", "60"))
                    )
            if res.status_code in (403, 404):
                return None
            res.raise_for_status()
            return res.content
        except httpx.HTTPError:
            if attempt == 2:
                raise
            time.sleep(2**attempt)


def cache(r):
    kind = r["kind"]
    url = r["url"]
    sub = DATA / "cache" / str(r["app"])
    dest = sub / f"{kind}_{r['seq']}.webp"
    try:
        data = None
        if kind == "shot" and ".jpg?" in url:
            data = download(url.replace(".jpg?", ".600x338.jpg?"))
        if not data:
            data = download(url)
        if not data:
            return None, "unavailable"
        with Image.open(io.BytesIO(data)) as image:
            if min(image.size) < 40:
                return None, "invalid"
            sub.mkdir(parents=True, exist_ok=True)
            image.thumbnail((960, 960))
            tmp = dest.with_suffix(".tmp")
            image.convert("RGB").save(tmp, format="WEBP", quality=86, method=2)
            tmp.replace(dest)
        return str(dest.relative_to(DATA).as_posix()), "ok"
    except sync.Interrupted:
        return None, "paused"
    except Exception as e:
        return None, type(e).__name__


def local_art(db, ids=None):
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as k:
        root = (
            Path(winreg.QueryValueEx(k, "SteamPath")[0]) / "appcache" / "librarycache"
        )
    scope = None if ids is None else json.dumps(list(ids))
    for kind, filename in [("cover", "library_600x900.jpg"), ("header", "header.jpg")]:
        for row in db.execute(
            """select g.app,m.url,m.path from games g left join media m
                             on g.app=m.app and m.kind=? where g.active
                             and (? is null or g.app in (select value from json_each(?)))""",
            (kind, scope, scope),
        ).fetchall():
            if row["url"] and (
                not row["url"].startswith("steam-local:")
                or (row["path"] and (DATA / row["path"]).exists())
            ):
                continue
            app = row["app"]
            src = root / str(app) / filename
            if not src.is_file():
                continue
            dest = DATA / "cache" / str(app) / f"{kind}_0.webp"
            dest.parent.mkdir(parents=True, exist_ok=True)
            with Image.open(src) as img:
                img.convert("RGB").save(dest, format="WEBP", quality=86)
            with db:
                db.execute(
                    "insert or replace into media values(?,?,0,?,?)",
                    (
                        app,
                        kind,
                        f"steam-local:{app}/{filename}",
                        dest.relative_to(DATA).as_posix(),
                    ),
                )
                task(db, app, kind + "_0", "ok")


def run(ids=None):
    db = connect()
    try:
        local_art(db, ids)
    except OSError:
        pass
    scope = None if ids is None else json.dumps(list(ids))
    rows = [
        r
        for r in db.execute(
            """select m.* from media m join games using(app)
        where active and (kind in ('cover','header') or (kind='shot' and seq<5))
        and (? is null or m.app in (select value from json_each(?)))
        order by seq,kind,app""",
            (scope, scope),
        )
        if (not r["path"] or not (DATA / r["path"]).is_file())
    ]
    if ids is None:
        print("pending", len(rows), flush=True)
    with cf.ThreadPoolExecutor(10) as pool:
        jobs = {pool.submit(cache, r): r for r in rows}
        for n, f in enumerate(cf.as_completed(jobs), 1):
            r = jobs[f]
            path, status = f.result()
            if status == "paused":
                continue
            with db:
                db.execute(
                    "update media set path=? where app=? and kind=? and seq=? and url=?",
                    (path, r["app"], r["kind"], r["seq"], r["url"]),
                )
                task(db, r["app"], f"{r['kind']}_{r['seq']}", status)
            if n % 500 == 0 and ids is None:
                print("processed", n, flush=True)
    db.close()
    sync.checkpoint()


if __name__ == "__main__":
    run()
