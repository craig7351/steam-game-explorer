"""Desktop configuration and local, versioned Game Explorer snapshots."""

import hashlib
import json
import os
import re
import sqlite3
import uuid
import zipfile
from contextlib import closing, contextmanager
from datetime import datetime

import httpx
import pywintypes
import win32crypt
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, SecretStr

import ai_api
import ai_queue
import library
import personal
import steam_update
import sync
from ai_cli import CliError

router = APIRouter(prefix="/api/settings", dependencies=[Depends(ai_api.protect)])
KEYS = {
    "ge.grid",
    "ge.model",
    "ge.presets",
    "ge.previewPrefs",
    "ge.previewWidth",
    "ge.traits",
    "ge.volume",
}
TABLES = {
    "main": ("games", "store", "reviews", "tags", "game_tags", "media", "sync_tasks", "scan_options", "scan_items"),
    "private": ("records", "collections", "members"),
    "ai": ("analyses", "control", "queue", "runs"),
}
NAME = re.compile(r"GE-\d{8}-\d{6}-(?:manual|before)-[0-9a-f]{8}\.zip")
IMAGE = re.compile(r"cache/[1-9][0-9]*/(?:cover|header|shot)_[0-9]+\.webp")
ENTROPY = b"GameExplorer/Steam/v1"


def reject(msg):
    raise HTTPException(400, msg)


@contextmanager
def guard():
    try:
        yield
    except library.Problem as exc:
        reject(str(exc))
    except httpx.HTTPError:
        reject("Steam 連線失敗，請稍後再試。")
    except pywintypes.error:
        reject("無法處理 Steam 設定，請使用原 Windows 帳戶或取消還原帳號。")
    except CliError:
        reject("AI 正在執行，請等待本批結束。")
    except (OSError, sqlite3.Error):
        reject("無法讀寫檔案，請檢查權限、可用空間及資料庫狀態。")
    except (
        KeyError,
        TypeError,
        ValueError,
        AttributeError,
        IndexError,
        zipfile.BadZipFile,
        RuntimeError,
        OverflowError,
    ):
        reject("檔案或資料格式不符，請確認設定與備份完整性。")


@contextmanager
def exclusive():
    lock = steam_update.acquire()
    if not lock:
        raise HTTPException(409, "正在同步或處理其他資料，請稍後再試。")
    with lock:
        yield


def account():
    sid, key = library.config(file_only=True)
    return {
        "sid": sid if re.fullmatch("[0-9]{17}", sid) else "",
        "configured": bool(key),
    }


@router.get("/steam")
def steam(response: Response):
    response.headers["Cache-Control"] = "no-store"
    with guard():
        return account()


class Steam(BaseModel):
    sid: str
    key: SecretStr = SecretStr("")
    save: bool = False


@router.post("/steam")
def settings(request: Steam):
    with guard(), exclusive():
        sid = request.sid.strip()
        key = (
            request.key.get_secret_value().strip() or library.config(file_only=True)[1]
        )
        library.validate(sid, key)
        if request.save:
            library.save_config(sid, key)
            return account()
        stats, _ = library.owned(sid, key)
        return {"count": stats["unique"]}


def folder():
    path = sync.DATA / "backups"
    path.mkdir(exist_ok=True)
    return path


def info(path):
    try:
        with zipfile.ZipFile(path) as archive:
            steam="steam.dpapi" in archive.namelist()
            images=any(IMAGE.fullmatch(n) for n in archive.namelist())
    except (OSError,zipfile.BadZipFile):
        steam=images=False
    return {
        "steam":steam,"images":images,
        "name": path.name,
        "size": path.stat().st_size,
        "created": int(path.stat().st_mtime),
    }


@router.get("/backups")
def backups():
    with guard():
        return [
            info(p)
            for p in sorted(folder().glob("GE-*.zip"), reverse=True)
            if NAME.fullmatch(p.name) and p.is_file()
        ]


@router.post("/folder")
def open_folder():
    with guard():
        os.startfile(str(folder()))
        return {"ok": True}


class Options(BaseModel):
    prefs: dict[str, str]
    steam: bool = False
    images: bool = False


class Restore(Options):
    name: str


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def preferences(values):
    if (
        not isinstance(values, dict)
        or set(values) - KEYS
        or len(encode(values)) > 4_000_000
    ):
        reject("介面偏好格式錯誤。")
    for k, v in values.items():
        if not isinstance(v, str):
            reject("偏好資料無效。")
        if k == "ge.model":
            if v not in {
                p + "/" + m for p, models in ai_api.MODELS.items() for m in models
            }:
                reject("備份模型不受支援。")
        elif k == "ge.volume":
            if not 0 < float(v) <= 1:
                reject("音量超出範圍。")
        elif k == "ge.previewWidth":
            if not 0 < float(v) < 100000:
                reject("預覽寬度無效。")
        else:
            data = json.loads(v)
            expected = {
                "ge.grid": bool,
                "ge.presets": list,
                "ge.traits": dict,
                "ge.previewPrefs": dict,
            }[k]
            if not isinstance(data, expected):
                reject("偏好類型錯誤。")
            if k == "ge.traits" and not all(
                isinstance(t, list) and all(isinstance(s, str) for s in t)
                for t in data.values()
            ):
                reject("標記資料錯誤。")
            if k == "ge.presets" and not all(
                isinstance(t, dict)
                and isinstance(t.get("name"), str)
                and isinstance(t.get("f"), dict)
                for t in data
            ):
                reject("篩選資料錯誤。")
    return values


@contextmanager
def database():
    with closing(personal.connect()), closing(ai_queue.connect()):
        pass
    with closing(sync.connect()) as db, db:
        db.execute("attach database ? as private", (str(personal.DB),))
        db.execute("attach database ? as ai", (str(ai_queue.ROOT / "analysis.db"),))
        db.execute("begin immediate")
        yield db


def tables():
    return [schema + "." + name for schema, names in TABLES.items() for name in names]


def columns(db, table):
    return [c[0] for c in db.execute("select * from " + table + " limit 0").description]


def check_db(db):
    for schema in TABLES:
        if (
            db.execute(f"pragma {schema}.quick_check").fetchone()[0] != "ok"
            or db.execute(f"pragma {schema}.foreign_key_check").fetchone()
        ):
            reject("資料庫完整性檢查失敗。")
    if (
        db.execute("select count(*) from ai.control where id=1").fetchone()[0] != 1

    ):
        reject("遊戲庫或佇列資料不完整。")


def save(db, options, kind):
    check_db(db)
    filename = f"GE-{datetime.now():%Y%m%d-%H%M%S}-{kind}-{uuid.uuid4().hex[:8]}.zip"
    path = folder() / filename
    temp = path.with_suffix(".part")
    manifest = {"format": 1, "files": {}}

    def add(name, data):
        manifest["files"][name] = hashlib.sha256(data).hexdigest()
        archive.writestr(
            name,
            data,
            compress_type=zipfile.ZIP_STORED
            if name.endswith(".webp")
            else zipfile.ZIP_DEFLATED,
        )

    try:
        with zipfile.ZipFile(temp, "x") as archive:
            for table in tables():
                add(
                    table + ".json",
                    encode(
                        {
                            "columns": columns(db, table),
                            "rows": [
                                list(r) for r in db.execute("select * from " + table)
                            ],
                        }
                    ),
                )
            add("settings.json", encode(preferences(options.prefs)))
            family = library.OUT / "family.json"
            if family.exists():
                add("family.json", family.read_bytes())
            if options.steam:
                sid, key = library.config(file_only=True)
                if sid or key:
                    library.validate(sid, key)
                encrypted = win32crypt.CryptProtectData(
                    encode([sid, key]), "Game Explorer", ENTROPY, None, None, 1
                )
                add("steam.dpapi", encrypted)
            if options.images:
                for row in db.execute(
                    "select distinct path from media where path is not null"
                ):
                    name = row[0]
                    if IMAGE.fullmatch(name) and (sync.DATA / name).is_file():
                        add(name, (sync.DATA / name).read_bytes())
            archive.writestr("manifest.json", encode(manifest))
        temp.replace(path)
        return info(path)
    finally:
        temp.unlink(missing_ok=True)


def load(db, path, restore_steam):
    payload = {}
    with zipfile.ZipFile(path) as archive:
        entries = archive.infolist()
        if (
            len(entries) > 150000
            or sum(r.file_size for r in entries) > 4_000_000_000
            or any(r.file_size > 160_000_000 for r in entries)
        ):
            reject("備份超出容量限制。")
        manifest = json.loads(archive.read("manifest.json"))
        files = manifest["files"]
        if (
            manifest["format"] != 1
            or len(files) + 1 != len(entries)
            or set(files) | {"manifest.json"} != set(archive.namelist())
        ):
            reject("備份版本或清單不符。")
        images = []
        for name, digest in files.items():
            data = archive.read(name)
            if hashlib.sha256(data).hexdigest() != digest:
                reject("備份檔內容已損壞。")
            if IMAGE.fullmatch(name):
                if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
                    reject("圖片格式錯誤。")
                images.append(name)
            elif name == "steam.dpapi":
                if restore_steam:
                    sid, key = json.loads(
                        win32crypt.CryptUnprotectData(data, ENTROPY, None, None, 1)[1]
                    )
                    if sid or key:
                        library.validate(sid, key)
                    payload["steam"] = (sid, key)
            elif (
                name == "family.json"
                or name == "settings.json"
                or name in {t + ".json" for t in tables()}
            ):
                payload[name] = json.loads(data)
            else:
                reject("不支援的備份項目。")
    if restore_steam and "steam" not in payload:
        reject("此備份沒有包含 Steam 設定，請取消勾選。")
    preferences(payload["settings.json"])
    for table in tables():
        if table in {"main.scan_options","main.scan_items"}:
            payload.setdefault(table+".json", {"columns":columns(db,table),"rows":[]})
        block = payload[table + ".json"]
        cols = columns(db, table)
        if (
            block["columns"] != cols
            or not isinstance(block["rows"], list)
            or any(
                not isinstance(r, list) or len(r) != len(cols) for r in block["rows"]
            )
        ):
            reject("資料表格式不相容。")
    if "family.json" in payload:
        family=payload["family.json"]
        if not isinstance(family,dict) or not isinstance(family.get("rows"),list) or len(family["rows"])!=family.get("included"):
            reject("親友快照格式不符。")
    for entry in payload["main.store.json"]["rows"]:
        if not isinstance(json.loads(entry[3] or "{}"), dict):
            reject("遊戲資料錯誤。")
    for entry in payload["ai.analyses.json"]["rows"]:
        if not isinstance(json.loads(entry[2]), list):
            reject("AI 分析格式錯誤。")
    return payload, images


@router.post("/backup")
def backup(options: Options):
    with guard(), exclusive(), ai_queue.acquire(), database() as db:
        return save(db, options, "manual")


@router.post("/restore")
def restore(options: Restore):
    if not NAME.fullmatch(options.name):
        reject("無效的備份名稱。")
    with guard(), exclusive(), ai_queue.acquire():
        path = folder() / options.name
        if not path.is_file() or path.is_symlink():
            reject("找不到備份檔。")
        family = library.OUT / "family.json"
        undo = {}
        try:
            with database() as db:
                payload, images = load(db, path, options.steam)
                before = save(
                    db, Options(prefs=options.prefs, steam=options.steam), "before"
                )
                for table in reversed(tables()):
                    db.execute("delete from " + table)
                for table in tables():
                    marks = ",".join("?" for _ in columns(db, table))
                    db.executemany(
                        f"insert into {table} values({marks})",
                        payload[table + ".json"]["rows"],
                    )
                db.execute("update ai.control set mode='paused' where mode='running'")
                check_db(db)
                with zipfile.ZipFile(path) as archive:
                    for name in images:
                        dest = sync.DATA / name
                        if dest.exists():
                            continue
                        if not dest.resolve().is_relative_to(
                            (sync.DATA / "cache").resolve()
                        ):
                            reject("圖片路徑錯誤。")
                        dest.parent.mkdir(parents=True, exist_ok=True)
                        with dest.open("xb") as image:
                            image.write(archive.read(name))
                if "family.json" in payload:
                    library.OUT.mkdir(exist_ok=True)
                    undo[family] = family.read_bytes() if family.exists() else None
                    library.write(family, encode(payload["family.json"]).decode())
                if "steam" in payload:
                    undo[library.ENV] = (
                        library.ENV.read_bytes() if library.ENV.exists() else None
                    )
                    sid, key = payload["steam"]
                    if sid:
                        library.save_config(sid, key)
                    else:
                        library.clear_config()
            return {"prefs": payload["settings.json"], "before": before["name"]}
        except BaseException:
            for file, content in undo.items():
                if content is None:
                    file.unlink(missing_ok=True)
                else:
                    file.write_bytes(content)
            raise
