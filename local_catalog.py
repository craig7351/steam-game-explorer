"""Offline candidates are hints, separate from confirmed Steam ownership."""

import struct
from contextlib import closing
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

import ai_api
import library
import sync
from tools.offline_probe import steam_root
from tools.offline_sources import scan_local

router = APIRouter(prefix="/api/local", dependencies=[Depends(ai_api.protect)])


class Options(BaseModel):
    mode: Literal["local", "api"]
    downloads: bool = False


def options():
    with closing(sync.connect()) as db:
        row = db.execute(
            "select mode,downloads from scan_options where id=1"
        ).fetchone()
    return (
        {"mode": row[0], "downloads": bool(row[1])}
        if row
        else {"mode": "legacy", "downloads": True}
    )


def configure(mode, downloads):
    with closing(sync.connect()) as db, db:
        db.execute(
            "insert or replace into scan_options values(1,?,?)",
            (mode, mode == "api" or downloads),
        )


@router.post("/options")
def change(request: Options):
    import preferences

    with preferences.guard(), preferences.exclusive():
        if request.mode == "api":
            library.validate(*library.config(file_only=True))
        configure(request.mode, request.downloads)
        return options()


def read():
    try:
        return scan_local(steam_root())
    except (
        OSError,
        ImportError,
        ValueError,
        IndexError,
        struct.error,
        KeyError,
    ) as exc:
        raise library.Problem(
            "無法讀取 Steam 遊戲快取。請先在這台電腦開啟 Steam 並載入遊戲庫，或改用 API 模式。"
        ) from exc


@router.post("/preview")
def preview():
    import preferences

    with preferences.guard():
        rows = read()
        review = sum(bool(r["review"]) for r in rows)
        return {"count": len(rows) - review, "review": review}


def activate(db, app, name, minutes):
    existing = db.execute("select active from games where app=?", (app,)).fetchone()
    if existing:
        db.execute("update games set active=1 where app=?", (app,))
        return not existing[0]
    db.execute(
        "insert into games(app,name,personal,family,active,minutes) values(?,?,0,0,1,?)",
        (app, name, minutes),
    )
    sync.task(db, app, "incremental", "metadata")
    return True


def items(db):
    return [
        dict(x)
        for x in db.execute("""
        select s.app,s.name,s.reason,s.hint,s.played,s.decision,s.present,s.minutes,g.app is not null as known,
            coalesce(g.active,0) as included from scan_items s left join games g using(app)
        where (g.app is null or (g.personal=0 and g.family=0))
        and (s.present or g.active or s.decision is not null)
        order by s.name collate nocase""")
    ]


@router.get("")
def state():
    with closing(sync.connect()) as db:
        return {**options(), "rows": items(db)}


def merge(rows, job):
    added = []
    with closing(sync.connect()) as db, db:
        db.execute("begin immediate")
        db.execute("update scan_items set present=0")
        db.executemany(
            """insert into scan_items(app,name,reason,hint,played,present,minutes)
            values(:app,:name,:review,:hint,:played,1,:minutes) on conflict(app) do update set
            name=excluded.name,reason=excluded.reason,hint=excluded.hint,played=excluded.played,present=1,minutes=excluded.minutes""",
            ({"minutes": None, **r} for r in rows),
        )
        db.execute("""update games set minutes=(select minutes from scan_items where app=games.app)
            where personal=0 and family=0 and app in
            (select app from scan_items where present and minutes is not null)""")
        for r in items(db):
            if not r["present"] or r["known"] or r["decision"] == "ignore":
                continue
            if r["reason"] and r["decision"] != "include":
                continue
            activate(db, r["app"], r["name"], r["minutes"])
            added.append(r)
        sync.checkpoint()
        job.update(
            scanned=len(rows),
            review=sum(
                bool(r["reason"] and not r["decision"])
                for r in items(db)
                if r["present"]
            ),
        )
    return added


class Decision(BaseModel):
    app: int
    action: Literal["include", "ignore"]


@router.post("/decision")
def decide(request: Decision):
    import preferences

    with (
        preferences.guard(),
        preferences.exclusive(),
        closing(sync.connect()) as db,
        db,
    ):
        db.execute("begin immediate")
        row = next((r for r in items(db) if r["app"] == request.app), None)
        if not row:
            raise HTTPException(404, "此項目已更新，請重新載入。")
        db.execute(
            "update scan_items set decision=? where app=?",
            (request.action, request.app),
        )
        if request.action == "include":
            activate(db, row["app"], row["name"], row["minutes"])
        else:
            db.execute(
                "update games set active=0 where app=? and personal=0 and family=0",
                (row["app"],),
            )
        return {"rows": items(db)}


@router.get("/cover/{app}")
def cover(app: int):
    with closing(sync.connect()) as db:
        if not (
            0 < app <= 4294967295
            and db.execute(
                "select 1 from scan_items join games using(app) where active and app=?",
                (app,),
            ).fetchone()
        ):
            raise HTTPException(404)
    try:
        folder = steam_root() / "appcache" / "librarycache" / str(app)
        for file in folder.glob("**/library_600x900*.jpg"):
            if file.is_file() and file.resolve().is_relative_to(folder.resolve()):
                return FileResponse(
                    file,
                    media_type="image/jpeg",
                    headers={"Cache-Control": "private, max-age=86400"},
                )
    except OSError:
        pass
    raise HTTPException(404)
