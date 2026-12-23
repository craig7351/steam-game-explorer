"""Additive library updates. The desktop and browser share a queue and a job journal."""

import json
import msvcrt
import sqlite3
import threading
import time
from contextlib import closing
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, HTTPException

import ai_api
import ai_queue
import cache_images
import library
import local_catalog
import family
import supplement
import sync
from ai_cli import MODELS, CliError, locate

router = APIRouter(prefix="/api/sync", dependencies=[Depends(ai_api.protect)])


def configure(home: Path):
    library.ENV = home / ".env"
    library.OUT = home / "results"
    sync.DATA = cache_images.DATA = home / "data"
    sync.DB = sync.DATA / "game_explorer.db"


def acquire():
    handle = (sync.DATA / "update.lock").open("a+b")
    try:
        handle.seek(0)
        msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError:
        handle.close()
        return None
    return handle


journal_lock = threading.Lock()


def read_job():
    with journal_lock:
        return json.loads((sync.DATA / "update.json").read_text("utf8"))


def save(job, stage, **changes):
    job.update(stage=stage, **changes)
    with journal_lock:
        for retry in range(4):
            try:
                library.write(
                    sync.DATA / "update.json", json.dumps(job, ensure_ascii=False)
                )
                break
            except PermissionError:
                if retry == 3:
                    raise
                time.sleep(0.03)


@router.get("")
def status():
    try:
        job = read_job()
    except FileNotFoundError:
        return {"running": False, "stage": "尚未同步"}
    if job["running"] and (lock := acquire()):
        # Short local scans can finish between reading the journal and acquiring the lock.
        with lock:
            job = read_job()
            if job["running"]:
                job.update(
                    running=False,
                    paused=True,
                    stage="同步已中斷，按同步可接續",
                    warning=True,
                )
    return job


def discover(snapshot=None, incoming=None):
    sid, key = library.config(file_only=True)
    stats, owned = snapshot if snapshot is not None else library.owned(sid, key)
    previous = None
    if incoming is not None:
        incoming = family.validate(incoming, sid)
        previous = family.current(sid)
    rows = library.merge(sid, owned, stats, incoming)
    with closing(sync.connect()) as db, db:
        db.execute("begin immediate")
        old = {r[0] for r in db.execute("select app from games")}
        fresh = [r for r in rows if r["app"] not in old]
        # Only reconcile games from a previous snapshot for this same account.
        # Keep metadata, personal ownership, notes and favorites on withdrawal.
        if previous:
            removed = {r["app"] for r in previous["rows"]} - {
                r["app"] for r in incoming["rows"]
            }
            db.executemany(
                "update games set family=0, active=personal where app=? and family=1",
                [(a,) for a in removed],
            )
            stats["withdrawn"] = len(removed)
        db.executemany(
            """insert into games(app,name,personal_name,personal,family,minutes,active)
            values(:app,:name,:personal_name,:personal,:family,:minutes,1)
            on conflict(app) do update set active=1, personal=max(games.personal,excluded.personal),
            family=max(games.family,excluded.family),
            personal_name=coalesce(nullif(excluded.personal_name,''),games.personal_name),
            minutes=coalesce(excluded.minutes,games.minutes)""",
            rows,
        )
        for r in fresh:
            sync.task(db, r["app"], "incremental", "metadata")
        if incoming is not None:
            sync.checkpoint()
            library.OUT.mkdir(exist_ok=True, parents=True)
            library.write(
                library.OUT / "family.json", json.dumps(incoming, ensure_ascii=False)
            )
    return stats, fresh


def pending(db, phase):
    return {
        r[0]
        for r in db.execute(
            """select app from sync_tasks join games using(app)
        where active and task='incremental' and status=?""",
            (phase,),
        )
    }


def remaining(db, ids, task):
    return ids - {
        r[0]
        for r in db.execute(
            """select app from sync_tasks where task=?
        and status in ('ok','unavailable')""",
            (task,),
        )
    }


def metadata(db, ids, job):
    for task, fetch, label in [
        ("store", sync.store, "下載商店資料與影片連結"),
        ("reviews", sync.reviews, "取得玩家評價"),
    ]:
        todo = remaining(db, ids, task)
        if todo:
            save(job, label)
            fetch(sorted(todo))
    ready = ids - remaining(db, ids, "store") - remaining(db, ids, "reviews")
    if ready:
        save(job, "補充介紹與快取圖片")
        supplement.run(remaining(db, ready, "fallback"))
        cache_images.run(ready)
        errors = {
            r[0]
            for r in db.execute("""select app from sync_tasks where
            (task='fallback' or task like 'shot_%' or task in ('cover_0','header_0'))
            and status not in ('ok','unavailable','invalid')""")
        }
        with db:
            for app in ready - errors:
                sync.task(db, app, "incremental", "ai")


def analyze(db, job, provider, model):
    from explorer import games

    targets = pending(db, "ai")
    if not targets:
        return ""

    def outstanding():
        with closing(ai_queue.connect()) as ai:
            missing = targets - {r[0] for r in ai.execute("select app from analyses")}
        with db:
            for app in targets - missing:
                sync.task(db, app, "incremental", "done")
        return missing

    ids = outstanding()
    if not ids:
        return ""
    save(job, "生成玩法摘要與機制分類", aiCount=len(ids))
    if not locate(provider):
        return "找不到所選 CLI，請在 AI 面板選擇可用模型再同步"
    try:
        with ai_queue.acquire() as lock:
            with closing(ai_queue.connect()) as ai:
                mode = ai.execute("select mode from control").fetchone()[0]
                failed = {
                    r[0]
                    for r in ai.execute("select app from queue where status='failed'")
                }
            if mode != "idle" or failed - ids:
                return "請先在 AI 面板處理現有佇列，再同步"
            ai_queue.enqueue(sorted(ids), provider, model, 32)
            ai_queue.worker(games, lock)
    except CliError as exc:
        return str(exc)
    missing = outstanding()
    job["analyzed"] = len(ids) - len(missing)
    if missing:
        return ai_api.status()["info"] or "部分分析未完成，請在 AI 面板繼續或重試"
    return ""


def run(job, lock, provider, model, snapshot=None, family_request=None):
    with lock:
        warning = True
        message = "同步中斷，請再試一次"
        try:
            config = local_catalog.options()
            mode = config["mode"]
            job.update(mode=mode, downloads=config["downloads"])
            if mode == "local":
                save(job, "正在掃描本機 Steam 遊戲庫")
                rows = snapshot if snapshot is not None else local_catalog.read()
                fresh = local_catalog.merge(rows, job)
                stats = {"family_date": None, "unique": 0}
            elif family_request:
                sid, key = library.config(file_only=True)
                library.validate(sid, key)
                incoming = family.validate(family_request.data, sid)
                sync.checkpoint()
                save(job, "正在比對個人與親友遊戲庫")
                stats, fresh = discover(incoming=incoming)
            else:
                stats, fresh = (
                    discover(snapshot) if snapshot is not None else discover()
                )
            if mode == "api":
                save(job, "正在比對本機快取與個人遊戲庫")
                try:
                    rows = local_catalog.read()
                except library.Problem:
                    job["scanWarning"] = "無法讀取本機快取，僅更新 API 清單與親友快照。"
                else:
                    fresh.extend(local_catalog.merge(rows, job))
            job.update(
                added=len(fresh),
                names=[r["name"] for r in fresh[:20]],
                family=stats["family_date"],
                owned=stats["unique"],
                shared=stats.get("family_included", 0),
                extra=stats.get("family_only", 0),
                overlap=stats.get("overlap", 0),
                withdrawn=stats.get("withdrawn", 0),
                familyUpdated=bool(family_request),
            )
            if not config["downloads"]:
                warning = False
                message = "本機掃描完成"
                return
            with closing(sync.connect()) as db:
                ids = pending(db, "metadata")
                job["resumed"] = max(0, len(ids) + len(pending(db, "ai")) - len(fresh))
                ordered = sorted(ids)
                started = time.monotonic()
                save(
                    job,
                    "已取得清單，準備下載",
                    total=len(ids),
                    processed=0,
                    completed=0,
                )
                for offset in range(0, len(ordered), 25):
                    sync.checkpoint()
                    batch = set(ordered[offset : offset + 25])
                    metadata(db, batch, job)
                    processed = offset + len(batch)
                    done = len(ids) - len(pending(db, "metadata"))
                    eta = round(
                        (time.monotonic() - started)
                        * (len(ids) - processed)
                        / processed
                    )
                    save(
                        job,
                        "已更新遊戲資料",
                        processed=processed,
                        completed=done,
                        eta=eta,
                    )
                sync.checkpoint()
                if job.get("auto", False):
                    message = analyze(db, job, provider, model)
                else:
                    with db:
                        db.execute(
                            "update sync_tasks set status='done' where task='incremental' and status='ai'"
                        )
                    message = ""
                left = len(pending(db, "metadata"))
                if left:
                    message = (
                        message + " " if message else ""
                    ) + f"{left} 款下載未完成，請再同步"
                warning = bool(message)
                message = message or (
                    "同步完成"
                    if fresh or job["resumed"] or family_request
                    else "遊戲庫已是最新狀態"
                )
        except sync.Interrupted:
            job["paused"] = True
            message = "同步已暫停，按同步可繼續"
        except library.Problem as exc:
            message = str(exc)
        except httpx.HTTPStatusError as exc:
            job["paused"] = True
            message = (
                "Steam 限制請求次數，請稍後繼續"
                if exc.response.status_code == 429
                else "Steam 暫時無法回應，請稍後繼續"
            )
        except httpx.HTTPError:
            job["paused"] = True
            message = "Steam 連線失敗，請檢查網路後重試"
        except (ValueError, KeyError, TypeError, AttributeError):
            message = "Steam 回應或親友快照格式不符，請檢查後重試"
        except (OSError, sqlite3.Error):
            message = "無法讀寫遊戲庫，請確認資料夾權限與可用空間"
        finally:
            save(
                job, message, running=False, warning=warning, finished=int(time.time())
            )


class Choice(ai_api.Provider):
    auto: bool = False


class FamilyChoice(Choice):
    data: dict


@router.get("/family")
def family_status():
    if local_catalog.options()["mode"] == "local":
        return dict(local=True, configured=False, date=None, count=0)
    sid, key = library.config(file_only=True)
    current = family.current(sid) if sid else None
    return dict(
        configured=bool(sid and key),
        date=current.get("date") if current else None,
        count=current.get("included", 0) if current else 0,
    )


@router.post("/family")
def family_start(choice: FamilyChoice):
    if local_catalog.options()["mode"] == "local":
        raise HTTPException(400, "匯入親友快照需要先切換至 API 模式。")
    try:
        sid, key = library.config(file_only=True)
        library.validate(sid, key)
        choice.data = family.validate(choice.data, sid)
    except library.Problem as exc:
        raise HTTPException(400, str(exc)) from None
    return launch(choice, family_request=choice)


@router.post("/pause")
def pause():
    current = status()
    if current.get("running"):
        if current.get("aiCount"):
            raise HTTPException(409, "請到 AI 面板暫停分析")
        (sync.DATA / "pause.sync").touch()
    return current


@router.post("")
def start(choice: Choice):
    return launch(choice)


def launch(choice, snapshot=None, family_request=None):
    if choice.model not in MODELS[choice.provider]:
        raise HTTPException(400, "不支援的模型")
    lock = acquire()
    if not lock:
        raise HTTPException(409, "另一個視窗正在同步")
    job = {
        "running": True,
        "id": str(time.time_ns()),
        "model": choice.model,
        "auto": choice.auto,
    }
    try:
        (sync.DATA / "pause.sync").unlink(missing_ok=True)
        save(job, "正在比對 Steam 遊戲庫", mode=local_catalog.options()["mode"])
        first = job.copy()
        threading.Thread(
            target=run,
            args=(job, lock, choice.provider, choice.model, snapshot, family_request),
            daemon=True,
        ).start()
        return first
    except (RuntimeError, OSError):
        lock.close()
        raise HTTPException(500, "無法啟動同步，請確認資料夾可寫入") from None
