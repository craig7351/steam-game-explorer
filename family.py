"""Read and validate previously saved Steam family snapshots only."""

import hashlib
import json
from datetime import date

import library


def account(sid):
    return hashlib.sha256(sid.encode()).hexdigest()


def current(sid):
    path = library.OUT / "family.json"
    if not path.is_file():
        return None
    data = json.loads(path.read_text("utf-8-sig"))
    return (
        data if isinstance(data, dict) and data.get("account") == account(sid) else None
    )


def validate(data, sid):
    if not isinstance(data, dict) or data.get("account") != account(sid):
        raise library.Problem("親友快照與目前 Steam ID 不符。")
    rows = data.get("rows")
    if (
        not isinstance(rows, list)
        or not 0 < len(rows) <= 50000
        or type(data.get("included")) is not int
        or len(rows) != data["included"]
    ):
        raise library.Problem("親友遊戲數量不符或清單為空，已保留原資料。")
    try:
        day = date.fromisoformat(data["date"]).isoformat()
    except (TypeError, ValueError, KeyError):
        raise library.Problem("親友快照日期格式錯誤。") from None
    clean = {}
    for r in rows:
        if not isinstance(r, dict):
            raise library.Problem("親友清單格式錯誤。")
        app, name = r.get("app"), r.get("name")
        if (
            type(app) is not int
            or not 0 < app < 2**32
            or app in clean
            or not isinstance(name, str)
            or not 0 < len(name.strip()) <= 512
            or "\0" in name
        ):
            raise library.Problem("親友清單包含重複或無效的 AppID 或名稱。")
        clean[app] = name.strip()
    return dict(
        account=account(sid),
        date=day,
        included=len(clean),
        rows=[dict(app=a, name=n) for a, n in clean.items()],
    )
