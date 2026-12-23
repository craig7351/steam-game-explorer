"""Phase 1. Run from the project venv. Only public Steam catalog endpoints."""

import concurrent.futures as cf
import json
from pathlib import Path
import sqlite3
import time

import httpx

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
DB = DATA / "game_explorer.db"
API = "https://api.steampowered.com/"
CDN = "https://shared.fastly.steamstatic.com/store_item_assets/"
VIDEO = "https://video.akamai.steamstatic.com/store_trailers/"
client = httpx.Client(timeout=20, trust_env=False)


def connect():
    DATA.mkdir(exist_ok=True)
    db = sqlite3.connect(DB, timeout=30)
    db.execute("pragma foreign_keys=on")
    db.row_factory = sqlite3.Row
    return db


def initialize():
    db = connect()
    db.executescript("""
    pragma journal_mode=WAL;
    create table if not exists scan_options(id integer primary key check(id=1),
      mode text check(mode in ('local','api')),downloads integer);
    create table if not exists scan_items(app integer primary key,name text,reason text,
      hint text,decision text,played integer,present integer,minutes integer);
    create table if not exists games(app integer primary key,name text,personal_name text,
      personal integer,family integer,minutes integer,active integer default 1);
    create table if not exists store(app integer primary key references games, title text,description text,
      details text, updated integer);
    create table if not exists reviews(app integer primary key references games, positive integer,
      negative integer,total integer, pct real,updated integer);
    create table if not exists tags(id integer primary key,name text);
    create table if not exists game_tags(app integer references games,tag integer,rank integer,primary key(app,tag));
    create table if not exists media(app integer references games,kind text,seq integer,url text,
      path text,primary key(app,kind,seq));
    create table if not exists sync_tasks(app integer references games,task text,status text,
      updated integer,primary key(app,task));
    create index if not exists by_tag on game_tags(tag);
    create index if not exists by_score on reviews(pct,total);
    """)
    db.close()


def seed():
    doc = json.loads((ROOT / "results/combined.json").read_text("utf8"))
    rows = doc["rows"]
    if (
        not rows
        or len(rows) != len({r["app"] for r in rows})
        or len(rows) != doc["stats"]["combined"]
    ):
        raise ValueError("Invalid combined list")
    initialize()
    db = connect()
    with db:
        db.execute("update games set active=0")
        db.executemany(
            """insert into games values(:app,:name,:personal_name,:personal,:family,:minutes,1)
        on conflict(app) do update set name=excluded.name,personal_name=excluded.personal_name,
          personal=excluded.personal,family=excluded.family,minutes=excluded.minutes,active=1""",
            rows,
        )
    db.close()


class Interrupted(Exception):
    pass


def checkpoint():
    if (DATA / "pause.sync").exists():
        raise Interrupted()


def delay(seconds):
    while seconds > 0:
        checkpoint()
        time.sleep(min(0.5, seconds))
        seconds -= 0.5


def fetch(url, **params):
    for i in range(3):
        checkpoint()
        try:
            res = client.get(url, params=params)
            if res.status_code == 429:
                delay(max(60, int(res.headers.get("retry-after", "60"))))
            res.raise_for_status()
            return res.json()["response"]
        except (httpx.HTTPError, KeyError, ValueError):
            if i == 2:
                raise
            delay(3 * (i + 1))


def task(db, app, name, status):
    db.execute(
        "insert or replace into sync_tasks values(?,?,?,?)",
        (app, name, status, int(time.time())),
    )


def pending(db, name, days):
    return [
        r[0]
        for r in db.execute(
            """select app from games where active and app not in
      (select app from sync_tasks where task=? and status in ('ok','unavailable') and updated>?) order by app""",
            (name, time.time() - 86400 * days),
        )
    ]


def reviews(ids=None):
    db = connect()
    for num, app in enumerate(pending(db, "reviews", 7) if ids is None else ids, 1):
        try:
            payload = dict(appid=app, languages=["all"], num_per_page=1, review_type=0)
            s = fetch(
                API + "IUserReviewsService/GetAppReviews/v1/",
                input_json=json.dumps(payload),
            ).get("query_summary")
            if not s:
                with db:
                    task(db, app, "reviews", "unavailable")
                time.sleep(0.22)
                continue
            n, p, m = (
                int(s[k]) for k in ("total_reviews", "total_positive", "total_negative")
            )
            if p + m != n:
                raise ValueError("review totals")
            with db:
                db.execute(
                    "insert or replace into reviews values(?,?,?,?,?,?)",
                    (app, p, m, n, 100 * p / n if n else None, int(time.time())),
                )
                task(db, app, "reviews", "ok")
        except (Interrupted, httpx.TransportError):
            db.close()
            raise
        except Exception as e:
            if isinstance(e, httpx.HTTPStatusError) and e.response.status_code == 429:
                db.close()
                raise
            with db:
                task(db, app, "reviews", type(e).__name__)
        if num % 100 == 0 and ids is None:
            print("reviews", num, flush=True)
        time.sleep(0.22)
    db.close()


def assets(d):
    a = d.get("assets", {})
    for key, kind in [("library_capsule", "cover"), ("header", "header")]:
        if a.get(key):
            yield (
                kind,
                0,
                CDN + a["asset_url_format"].replace("$" + "{FILENAME}", a[key]),
            )
    shots = d.get("screenshots", {})
    for i, s in enumerate(
        shots.get("all_ages_screenshots", [])
        + shots.get("mature_content_screenshots", [])
    ):
        yield "shot", i, CDN + s["filename"]
    i = 0
    for items in d.get("trailers", {}).values():
        if not isinstance(items, list):
            continue
        for trailer in items:
            for t in trailer.get("adaptive_trailers", []):
                if t.get("encoding") == "hls_h264":
                    yield "hls", i, VIDEO + t["cdn_path"]
                    i += 1


def put(db, d):
    app = d["id"]
    desc = d.get("basic_info", {}).get("short_description", "")
    db.execute(
        "insert or replace into store values(?,?,?,?,?)",
        (app, d.get("name"), desc, json.dumps(d, ensure_ascii=False), int(time.time())),
    )
    db.execute("delete from game_tags where app=?", (app,))
    db.executemany(
        "insert or ignore into tags values(?,?)",
        [(t, f"Steam #{t}") for t in d.get("tagids", [])],
    )
    db.executemany(
        "insert or ignore into game_tags values(?,?,?)",
        [(app, t, i) for i, t in enumerate(d.get("tagids", []))],
    )
    old = {
        r["url"]: r["path"]
        for r in db.execute("select * from media where app=?", (app,))
    }
    db.execute("delete from media where app=?", (app,))
    db.executemany(
        "insert into media values(?,?,?,?,?)",
        [(app, k, i, u, old.get(u)) for k, i, u in assets(d)],
    )
    task(db, app, "store", "ok")


def store(ids=None):
    db = connect()
    if ids is None or not db.execute("select 1 from tags limit 1").fetchone():
        try:
            tags = fetch(API + "IStoreService/GetTagList/v1/", language="tchinese")[
                "tags"
            ]
            with db:
                db.executemany("insert or replace into tags values(:tagid,:name)", tags)
        except BaseException:
            db.close()
            raise
    if ids is None:
        ids = pending(db, "store", 30)
    for start in range(0, len(ids), 25):
        batch = ids[start : start + 25]
        req = dict(
            ids=[dict(appid=a) for a in batch],
            context=dict(language="tchinese", country_code="TW"),
            data_request=dict(
                include_assets=True,
                include_basic_info=True,
                include_screenshots=True,
                include_trailers=True,
                include_tag_count=20,
                include_reviews=True,
                include_supported_languages=True,
                include_categories=True,
                include_release=True,
                include_platforms=True,
            ),
        )
        try:
            entries = fetch(
                API + "IStoreBrowseService/GetItems/v1/",
                input_json=json.dumps(req, separators=(",", ":")),
            )
            items = {x["id"]: x for x in entries.get("store_items", [])}
        except (Interrupted, httpx.TransportError):
            db.close()
            raise
        except Exception as e:
            if isinstance(e, httpx.HTTPStatusError) and e.response.status_code == 429:
                db.close()
                raise
            with db:
                for app in batch:
                    task(db, app, "store", type(e).__name__)
            continue
        for app in batch:
            d = items.get(app, {})
            with db:
                if d.get("success") == 1 and d.get("name"):
                    put(db, d)
                else:
                    task(db, app, "store", "unavailable" if d else "missing")
        if __name__ == "__main__":
            print("store", start, len(items), flush=True)
        time.sleep(0.55)
    db.close()


if __name__ == "__main__":
    seed()
    with cf.ThreadPoolExecutor(2) as pool:
        for job in [pool.submit(store), pool.submit(reviews)]:
            job.result()
