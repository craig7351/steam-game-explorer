"""Bootstrap an empty per-user installation. Never import a developer's profile."""

import json
import shutil
import sqlite3
import threading
import tempfile
import uuid
from contextlib import closing
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

import ai_api
import ai_queue
import cache_images
import library
import local_catalog
import personal
import preferences
import steam_update
import sync

router = APIRouter(prefix="/api/setup", dependencies=[Depends(ai_api.protect)])
PROFILE = INSTALL = Path(__file__).parent
gate = threading.Lock()


picker = None
selection = None
missing = None


def storage(data):
    import explorer

    data.mkdir(exist_ok=True, parents=True)
    steam_update.configure(data.parent)
    library.ENV = PROFILE / ".env"
    if (
        data != PROFILE / "data"
        and (data.name.lower() != "data" or data.parent.name != "GameExplorerData")
    ) or (data / "results").is_dir():
        library.OUT = data / "results"
    sync.DATA = cache_images.DATA = explorer.DATA = ai_queue.ROOT = personal.ROOT = data
    sync.DB = data / "game_explorer.db"
    personal.DB = data / "personal.db"
    sync.initialize()


def configure(profile, install):
    global PROFILE, INSTALL, missing, selection
    PROFILE, INSTALL = profile.resolve(), install.resolve()
    selection = missing = None
    data = PROFILE / "data"
    location = PROFILE / "location.json"
    if location.is_file():
        try:
            cfg = json.loads(location.read_text("utf-8-sig"))
            if "data" in cfg:
                target = Path(cfg["data"])
            else:
                home = Path(cfg["home"])
                if home.name != "GameExplorerData":
                    raise ValueError()
                target = home / "data"
            if not target.is_absolute() or not (target / "game_explorer.db").is_file():
                raise ValueError()
            data = target.resolve()
        except (OSError, ValueError, KeyError, TypeError):
            # Do not reattach a different library, even if old credentials exist.
            missing = True
            if data.exists() and any(data.iterdir()):
                data = PROFILE / "new-library" / "data"
                if data.exists() and any(data.iterdir()):
                    data = PROFILE / ("new-library-" + uuid.uuid4().hex) / "data"
            storage(data)
            remember(data, reset=True)
            return
        missing = cfg.get("reset", False)
    storage(data)


def remember(data, reset=False):
    global missing
    library.write(
        PROFILE / "location.json", json.dumps({"data": str(data), "reset": reset})
    )
    missing = reset


def inspect_folder(folder):
    d = Path(folder).resolve(strict=True)
    if not d.is_dir():
        raise HTTPException(400, "請選擇資料夾。")
    if (
        not (d / "game_explorer.db").exists()
        and (d / "data/game_explorer.db").is_file()
    ):
        d = (d / "data").resolve()
    if d == sync.DATA:
        raise HTTPException(400, "這已經是目前的資料夾。")
    if d.is_relative_to(sync.DATA) or sync.DATA.is_relative_to(d):
        raise HTTPException(400, "請選擇與目前資料夾分開的位置。")
    file = d / "game_explorer.db"
    count = None
    if file.is_file():
        try:
            with closing(sqlite3.connect(file.as_uri() + "?mode=ro", uri=True)) as db:
                if db.execute("pragma quick_check").fetchone()[0] != "ok":
                    raise sqlite3.DatabaseError()
                tables = {
                    r[0]
                    for r in db.execute(
                        "select name from sqlite_master where type='table'"
                    )
                }
                if not {"games", "store", "media", "reviews", "sync_tasks"} <= tables:
                    raise sqlite3.DatabaseError()
                db.execute(
                    "select app,name,personal_name,personal,family,minutes,active from games limit 0"
                )
                count = db.execute(
                    "select count(*) from games where active"
                ).fetchone()[0]
        except sqlite3.Error as exc:
            raise HTTPException(400, "無法辨識這個遊戲庫，請選擇其他資料夾。") from exc
    elif any(d.iterdir()):
        raise HTTPException(400, "請選空資料夾，或選擇含 game_explorer.db 的遊戲庫。")
    return d, count


@router.post("/pick")
def pick():
    global selection
    if not picker:
        raise HTTPException(400, "請在桌面程式中選擇資料夾。")
    with preferences.guard():
        folder = picker()
        if not folder:
            return None
        with gate:
            d, count = inspect_folder(folder)
            token = uuid.uuid4().hex
            selection = (token, d, count)
            return dict(
                token=token, path=str(d), count=count, free=shutil.disk_usage(d).free
            )


def selected(token):
    if not selection or selection[0] != token:
        raise HTTPException(409, "請重新選擇資料夾。")
    _, d, count = selection
    if inspect_folder(d) != (d, count):
        raise HTTPException(409, "資料夾內容已變動，請重新選擇。")
    return d, count


def copy_library(target):
    # Only application files. SQLite backup also includes committed WAL entries.
    for name in ("personal.db", "analysis.db", "durations.db", "game_explorer.db"):
        source = sync.DATA / name
        if source.is_file():
            with (
                closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as db,
                closing(sqlite3.connect(target / name)) as dest,
            ):
                db.backup(dest)
    for name in ("cache", "backups"):
        source = sync.DATA / name
        if source.is_dir():
            shutil.copytree(source, target / name)
    if (library.OUT / "family.json").is_file():
        (target / "results").mkdir()
        shutil.copy2(library.OUT / "family.json", target / "results/family.json")


def switch(target):
    global selection
    previous = sync.DATA
    try:
        storage(target)
        remember(target)
        selection = None
    except Exception:
        storage(previous)
        raise


class Folder(BaseModel):
    token: str
    copy_current: bool = False


@router.post("/folder")
def change_folder(request: Folder):
    with gate, preferences.guard(), preferences.exclusive(), ai_queue.acquire():
        target, count = selected(request.token)
        if request.copy_current:
            if count is not None:
                raise HTTPException(409, "目標已經有資料庫，不能覆蓋。")
            # Prepare the copy separately. Publish the main database last so
            # an interrupted copy cannot be mistaken for an intact library.
            with tempfile.TemporaryDirectory(dir=target) as temp:
                staging = Path(temp)
                copy_library(staging)
                for child in sorted(
                    staging.iterdir(), key=lambda p: p.name == "game_explorer.db"
                ):
                    child.rename(target / child.name)
        switch(target)
        return status()


@router.get("")
def status():
    with closing(sync.connect()) as db:
        count = db.execute("select count(*) from games where active").fetchone()[0]
    configured = local_catalog.options()["mode"] != "legacy"

    other = INSTALL / "GameExplorerData"
    return {
        "ready": bool(configured or count),
        "missing": bool(missing),
        "picker": bool(picker),
        "path": str(sync.DATA),
        "alternate": str(other / "data")
        if INSTALL != PROFILE and not other.exists()
        else None,
        "free": shutil.disk_usage(sync.DATA).free,
        "count": count,
    }


class Setup(preferences.Steam):
    sid: str = ""
    mode: Literal["legacy", "api", "local"] = "legacy"
    downloads: bool = False
    folder: str = ""
    alternate: bool = False
    auto: bool = False
    provider: str = "codex"
    model: str = "gpt-6-luna"


@router.post("")
def setup(request: Setup):
    with gate, preferences.guard():
        if status()["ready"]:
            raise HTTPException(409, "已完成設定，請重新整理。")
        choice = steam_update.Choice(
            provider=request.provider, model=request.model, auto=request.auto
        )
        if request.auto:
            ai_api.validate(choice)
        sid = request.sid.strip()
        key = request.key.get_secret_value().strip()
        if request.mode == "local":
            snapshot = local_catalog.read()
        else:
            library.validate(sid, key)
            snapshot = library.owned(sid, key)
        if request.folder:
            data, count = selected(request.folder)
            if count is not None:
                raise HTTPException(409, "請直接開啟現有遊戲庫。")
            switch(data)
        elif request.alternate:
            if not status()["alternate"]:
                raise HTTPException(409, "資料夾已存在，請改用預設位置。")
            home = INSTALL / "GameExplorerData"
            home.mkdir()
            switch(home / "data")
        elif missing:
            remember(sync.DATA)
        if request.mode != "local":
            library.save_config(sid, key)
        local_catalog.configure(
            "api" if request.mode == "legacy" else request.mode, request.downloads
        )
        return steam_update.launch(choice, snapshot)
