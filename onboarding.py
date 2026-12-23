"""Bootstrap an empty per-user installation. Never import a developer's profile."""

import json
import shutil
import threading
from contextlib import closing
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException

import ai_api
import ai_queue
import library
import local_catalog
from typing import Literal
import personal
import preferences
import steam_update
import sync

router = APIRouter(prefix="/api/setup", dependencies=[Depends(ai_api.protect)])
PROFILE = INSTALL = Path(__file__).parent
gate = threading.Lock()


def storage(home):
    import explorer

    home.mkdir(exist_ok=True, parents=True)
    steam_update.configure(home)
    # Account credentials always stay in the user's local profile.
    library.ENV = PROFILE / ".env"
    explorer.DATA = ai_queue.ROOT = personal.ROOT = sync.DATA
    personal.DB = sync.DATA / "personal.db"
    sync.initialize()


def configure(profile, install):
    global PROFILE, INSTALL
    PROFILE, INSTALL = profile.resolve(), install.resolve()
    location = PROFILE / "location.json"
    home = PROFILE
    if location.is_file():
        home = Path(json.loads(location.read_text("utf8"))["home"])
        if (
            home.name != "GameExplorerData"
            or not (home / "data/game_explorer.db").is_file()
        ):
            raise RuntimeError(
                "找不到自訂資料夾，請重新接上原磁碟或將資料夾移回原位置。"
            )
    storage(home)


@router.get("")
def status():
    with closing(sync.connect()) as db:
        count = db.execute("select count(*) from games where active").fetchone()[0]
    configured = local_catalog.options()["mode"] != "legacy"
    account = {} if configured else preferences.account()
    other = INSTALL / "GameExplorerData"
    return {
        "ready": bool(
            configured or count or (account["sid"] and account["configured"])
        ),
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
        if request.alternate:
            if not status()["alternate"]:
                raise HTTPException(409, "資料夾已存在，請改用預設位置。")
            home = INSTALL / "GameExplorerData"
            previous = sync.DATA.parent
            try:
                home.mkdir()
                storage(home)
                library.write(
                    PROFILE / "location.json", json.dumps({"home": str(home)})
                )
            except OSError:
                storage(previous)
                raise HTTPException(400, "無法建立資料夾，請改用預設位置。") from None
        if request.mode != "local":
            library.save_config(sid, key)
        if request.mode != "legacy":
            local_catalog.configure(request.mode, request.downloads)
        return steam_update.launch(choice, snapshot)
