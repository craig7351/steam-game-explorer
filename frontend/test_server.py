"""Offline Playwright fixtures. Never access an installed Steam library or a profile."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from contextlib import closing
import uvicorn
from PIL import Image
from fastapi.responses import FileResponse

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import explorer
import steam_update as update
import sync


def seed(home):
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=navy:s=320x180:r=10",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440",
            "-t",
            "40",
            "-c:v",
            "libx264",
            "-g",
            "20",
            "-c:a",
            "aac",
            "-f",
            "hls",
            "-hls_time",
            "2",
            "-hls_list_size",
            "0",
            "preview.m3u8",
        ],
        cwd=home,
        check=True,
    )

    @explorer.app.get("/demo/{app}/{filename}")
    def demo(app: int, filename: str):
        assert filename == "preview.m3u8" or (
            filename.startswith("preview")
            and filename.endswith(".ts")
            and filename[7:-3].isdigit()
        )
        return FileResponse(
            home / filename,
            media_type="application/vnd.apple.mpegurl"
            if filename.endswith("m3u8")
            else "video/mp2t",
        )

    original = explorer.games

    def games():
        rows = original()
        for g in rows:
            if g["id"] in (1332010, 2358720, 413150, 588650):
                g["trailer"] = f"/demo/{g['id']}/preview.m3u8"
        return rows

    route = next(
        r for r in explorer.app.routes if getattr(r, "path", "") == "/api/games"
    )
    route.dependant.call = games
    explorer.games = games
    titles = {
        1332010: "Stray",
        2358720: "黑神話：悟空",
        413150: "Stardew Valley",
        588650: "Dead Cells",
        10: "Counter-Strike",
    }
    titles.update({9000000 + i: f"Fixture {i:04}" for i in range(995)})
    image = Image.new("RGB", (96, 72), "#553498")
    with closing(sync.connect()) as db, db:
        db.executemany(
            "insert into tags values(?,?)",
            enumerate(["單人", "動作", "冒險", "控制器", "快節奏", "放鬆", "休閒"]),
        )
        for i, (app, name) in enumerate(titles.items()):
            db.execute(
                "insert into games values(?,?,?,?,?,?,1)",
                (
                    app,
                    name,
                    name,
                    int(i < 400),
                    int(i >= 300),
                    None if i >= 400 else (0 if i % 2 else i + 1),
                ),
            )
            for t, n in enumerate([1, 2, 3, 4, 5, 6, 7]):
                if i % n == 0:
                    db.execute("insert into game_tags values(?,?,?)", (app, t, t))
            details = {
                "categories": {"supported_player_categoryids": [2]},
                "supported_languages": [{"elanguage": 7, "supported": True}],
            }
            db.execute(
                "insert into store values(?,?,?,?,0)",
                (app, name, "Demo", json.dumps(details)),
            )
            if i % 10:
                db.execute(
                    "insert into reviews values(?,?,?,?,?,0)",
                    (app, 950, 50, 1000, 95 if i % 2 else 78),
                )
            if i < 5:
                folder = sync.DATA / "cache" / str(app)
                folder.mkdir(parents=True)
                for k, j in [("cover", 0), ("shot", 0), ("shot", 1), ("shot", 2)]:
                    path = folder / f"{k}_{j}.webp"
                    image.save(path)
                    db.execute(
                        "insert into media values(?,?,?,?,?)",
                        (app, k, j, "fixture", path.relative_to(sync.DATA).as_posix()),
                    )


def slow_batch(db, ids, job):
    for _ in range(14):
        sync.checkpoint()
        time.sleep(0.1)
    with db:
        for i in ids:
            sync.task(db, i, "incremental", "ai")


with tempfile.TemporaryDirectory() as folder:
    home = Path(folder)
    local = "--local" in sys.argv
    fresh = "--fresh" in sys.argv or local
    explorer.initialize(home, home / "install")
    update.local_catalog.steam_root = lambda: home
    update.local_catalog.read = lambda: []
    if local:
        paths = [home / "custom", home / "copied", home / "empty", home / "custom"]
        for target in paths[:3]:
            target.mkdir()
        explorer.onboarding.picker = lambda: paths.pop(0)
        update.local_catalog.read = lambda: [
            dict(
                app=i,
                name="Sample " + str(i),
                review="package_zero_only" if i > 1 else None,
                hint="family_possible",
                played=False,
            )
            for i in (1, 2, 3)
        ]
        cache = home / "appcache/librarycache/1"
        cache.mkdir(parents=True)
        Image.new("RGB", (300, 450), "navy").save(cache / "library_600x900.jpg")
    if fresh:
        update.library.owned = lambda *args: (
            {"unique": 60},
            [{"app": i + 1, "name": f"Demo {i + 1}", "minutes": 0} for i in range(60)],
        )
        update.metadata = slow_batch
    else:
        seed(home)
        update.library.owned = lambda *args: ({"unique": 1}, [])
        update.discover = lambda: ({"unique": 400, "family_date": None}, [])
    ai = explorer.ai_api
    ai.locate = lambda name: True
    ai.run = lambda *args, **kwargs: dict(include=["失落貓城"], single=True)
    ai.queue.run = lambda *args, **kwargs: [
        dict(
            id=1332010, summary="探索失落貓城，尋找返回地面的道路。", mechanics=["解謎"]
        )
    ]
    uvicorn.run(
        explorer.app,
        host="127.0.0.1",
        port=18763 if local else 18764 if fresh else 18765,
        access_log=False,
    )
