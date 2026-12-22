"""Persistent Phase 7 queue shared by desktop and browser. One worker per data directory."""

import json
import msvcrt
import sqlite3
import threading
import time
from contextlib import closing
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError

from ai_cli import MECHANICS, MODELS, CliError, prompt_for, run

ROOT = Path(__file__).resolve().parent / "data"


def connect():
    db = sqlite3.connect(ROOT / "analysis.db", timeout=15)
    db.row_factory = sqlite3.Row
    db.executescript("""
    create table if not exists analyses(app integer primary key,summary text,mechanics text,provider text,model text,updated int);
    create table if not exists queue(app integer primary key,status text,error text);
    create table if not exists control(id integer primary key,mode text,provider text,model text,size int,info text);
    insert or ignore into control values(1,'idle','codex','gpt-6-luna',25,'');
    create table if not exists runs(id integer primary key,model text,n int,elapsed real,usage text);
    """)
    return db


class Row(BaseModel):
    id: int = Field(strict=True)
    summary: str = Field(min_length=6, max_length=180)
    mechanics: list[str] = Field(max_length=7)


def accept(db, items, raw, provider, model):
    if not isinstance(raw, list):
        raise CliError("請重試，輸出不是遊戲清單")
    ids = {g["id"] for g in items}
    good = {}
    for obj in raw:
        try:
            r = Row.model_validate(obj)
        except ValidationError:
            continue
        if r.id not in ids or not any("\u4e00" <= c <= "\u9fff" for c in r.summary):
            continue
        tags = list(dict.fromkeys(t for t in r.mechanics if t in MECHANICS))
        if not tags and any(t for t in r.mechanics):
            continue
        good[r.id] = (r.summary, json.dumps(tags, ensure_ascii=False))
    for i in ids:
        if i in good:
            db.execute(
                "insert or replace into analyses values(?,?,?,?,?,?)",
                (i, *good[i], provider, model, int(time.time())),
            )
            db.execute("update queue set status='done',error='' where app=?", (i,))
        else:
            db.execute(
                "update queue set status='failed',error='結果缺漏或格式錯誤' where app=?",
                (i,),
            )
    return len(good)


def enqueue(ids, provider, model, size, redo=False):
    if model not in MODELS.get(provider, []) or not 1 <= size <= 40:
        raise CliError("請選擇有效的模型與批次大小")
    with closing(connect()) as db, db:
        db.execute("begin immediate")
        if db.execute("select mode from control").fetchone()[0] == "running":
            raise CliError("已有任務執行中")
        db.execute("delete from queue")
        done = set() if redo else {r[0] for r in db.execute("select app from analyses")}
        db.executemany(
            "insert or replace into queue values(?,'pending','')",
            [(i,) for i in ids if i not in done],
        )
        db.execute(
            "update control set mode='running',provider=?,model=?,size=?,info=''",
            (provider, model, size),
        )


def acquire():
    lock = (ROOT / "ai.lock").open("a+b")
    lock.seek(0)
    try:
        msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError:
        lock.close()
        raise CliError("上一批仍在收尾，請稍後再試") from None
    return lock


def worker(games, lock=None):
    with lock or acquire():
        catalog = {g["id"]: g for g in games()}
        with closing(connect()) as db:
            with db:
                db.execute("update queue set status='pending' where status='working'")
            while True:
                with db:
                    db.execute("begin immediate")
                    job = db.execute("select * from control").fetchone()
                    if job["mode"] != "running":
                        return
                    ids = [
                        r[0]
                        for r in db.execute(
                            "select app from queue where status='pending' order by app limit ?",
                            (job["size"],),
                        )
                    ]
                    if not ids:
                        db.execute("update control set mode='idle',info=''")
                        return
                    db.executemany(
                        "update queue set status='working' where app=?",
                        [(i,) for i in ids],
                    )
                start = time.monotonic()
                try:
                    items = [catalog[i] for i in ids if i in catalog]
                    usage = {}
                    raw = (
                        run(
                            job["provider"],
                            job["model"],
                            prompt_for(items),
                            usage=usage,
                        )
                        if items
                        else []
                    )
                    with db:
                        n = accept(db, items, raw, job["provider"], job["model"])
                        db.execute(
                            "update queue set status='failed',error='找不到遊戲' where status='working'"
                        )
                        db.execute(
                            "insert into runs(model,n,elapsed,usage) values(?,?,?,?)",
                            (
                                job["model"],
                                n,
                                time.monotonic() - start,
                                json.dumps(usage),
                            ),
                        )
                        if (
                            not n
                            and db.execute("select mode from control").fetchone()[0]
                            == "running"
                        ):
                            db.execute(
                                "update control set mode=case when exists(select 1 from queue where status='pending') then 'paused' else 'idle' end,info='沒有有效結果，請重試失敗項目'"
                            )
                            return
                except (
                    CliError,
                    OSError,
                    ValueError,
                    sqlite3.Error,
                    KeyError,
                    TypeError,
                ) as e:
                    with db:
                        db.execute(
                            "update queue set status='pending' where status='working'"
                        )
                        db.execute(
                            "update control set mode='paused',info=? where mode!='idle'",
                            (
                                str(e)
                                if isinstance(e, CliError)
                                else "執行失敗，請重試",
                            ),
                        )
                    return
                time.sleep(1)


def start(games, lock):
    threading.Thread(target=worker, args=(games, lock), daemon=True).start()


def busy():
    with (ROOT / "ai.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            return True
        return False
