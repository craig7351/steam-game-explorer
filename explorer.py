"""Serve the compiled React UI and only the catalog's public-facing fields on loopback."""

import json
import re
import sqlite3
from contextlib import closing
from datetime import datetime, timezone, timedelta
from pathlib import Path
import webbrowser
import personal
import durations
import ai_api
import steam_update
import onboarding
import local_catalog
import preferences
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "frontend" / "dist"
DATA = ROOT / "data"
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(onboarding.router)
app.include_router(local_catalog.router)
app.include_router(personal.router)
app.include_router(ai_api.router)
app.include_router(steam_update.router)
app.include_router(preferences.router)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


def initialize(profile, install):
    onboarding.configure(profile, install)


@app.get("/api/games")
def games():
    with closing(
        sqlite3.connect((DATA / "game_explorer.db").as_uri() + "?mode=ro", uri=True)
    ) as db:
        db.row_factory = sqlite3.Row
        db.execute("begin")
        times = durations.read(
            DATA, [r[0] for r in db.execute("select app from games where active")]
        )
        items = {}
        for row in db.execute("""select g.app id,g.name,g.personal_name alias,g.personal,g.family,g.minutes,
              s.description,s.details,r.total,r.pct,s.title
              from games g left join store s using(app) left join reviews r using(app)
              where g.active order by g.app"""):
            game = dict(row)
            d = json.loads(game.pop("details") or "{}")
            release = d.get("release", {}).get("steam_release_date")
            year = (
                datetime.fromtimestamp(release, timezone(timedelta(hours=8))).year
                if release
                else None
            )
            game.update(
                duration=times.get(game["id"]),
                controller=bool(d.get("categories", {}).get("controller_categoryids")),
                tags=[],
                images={},
                trailer=None,
                year=year,
                langs=[
                    l["elanguage"]
                    for l in d.get("supported_languages", [])
                    if l.get("supported")
                ],
                modes=d.get("categories", {}).get("supported_player_categoryids", []),
                dev=", ".join(
                    x.get("name", "")
                    for x in d.get("basic_info", {}).get("developers", [])
                ),
            )
            items[game["id"]] = game
        for a, t in db.execute(
            "select app,name from game_tags join tags on id=tag order by rank"
        ):
            if a in items:
                items[a]["tags"].append(t)
        for a, k, i, p in db.execute(
            "select app,kind,seq,path from media where path is not null order by seq"
        ):
            if a in items and re.fullmatch(
                r"cache/\d+/(cover|header|shot)_\d+\.webp", p
            ):
                items[a]["images"][k + str(i)] = "/" + p
        mode = db.execute(
            "select mode,downloads from scan_options where id=1"
        ).fetchone()
        offline = mode and mode[0] == "local" and not mode[1]
        for a, url in db.execute(
            "select app,url from media where kind='hls' and seq=0"
        ):
            if (
                not offline
                and a in items
                and url.startswith(
                    "https://video.akamai.steamstatic.com/store_trailers/"
                )
            ):
                items[a]["trailer"] = url
        for app, hint in db.execute("select app,hint from scan_items where present"):
            if app in items:
                items[app]["hint"] = hint
                items[app]["images"].setdefault("cover0", f"/api/local/cover/{app}")
        return list(items.values())


@app.get("/")
def home():
    return FileResponse(DIST / "index.html")


@app.get("/cache/{game}/{filename}")
def image(game: int, filename: str):
    if not re.fullmatch(r"(cover|header|shot)_\d+\.webp", filename):
        raise HTTPException(404)
    file = DATA / "cache" / str(game) / filename
    if not file.is_file():
        raise HTTPException(404)
    return FileResponse(file, headers={"Cache-Control": "private, max-age=3600"})


app.mount("/assets", StaticFiles(directory=DIST / "assets", check_dir=False))
if __name__ == "__main__":
    import uvicorn
    import socket
    from threading import Timer

    initialize(ROOT, ROOT)
    for port in (18865,):
        url = f"http://127.0.0.1:{port}/"
        with socket.socket() as sock:
            if sock.connect_ex(("127.0.0.1", port)) != 0:
                break
        import httpx

        try:
            with httpx.Client(trust_env=False, timeout=2) as client:
                if (
                    "Game Explorer" in client.get(url).text
                    and client.get(url + "api/settings/backups").is_success
                ):
                    webbrowser.open(url)
                    raise SystemExit
        except httpx.HTTPError:
            continue
    else:
        raise SystemExit("Port 18865 is in use.")
    Timer(1, webbrowser.open, args=[url]).start()
    uvicorn.run(app, host="127.0.0.1", port=port, access_log=False)
