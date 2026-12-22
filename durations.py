"""Import a local HowLongToBeat snapshot, keyed only by exact Steam AppID."""

import csv
import io
import sqlite3
import zipfile
from contextlib import closing
from pathlib import Path

SOURCE = "https://www.kaggle.com/datasets/zaireali/howlongtobeat-games-scraper-2162025"
ROOT = Path(__file__).resolve().parent


def read(data, ids):
    path = data / "durations.db"
    if not path.exists():
        return {}
    with closing(
        sqlite3.connect(path.as_uri() + "?mode=ro", timeout=4, uri=True)
    ) as db:
        return {
            app: {
                "id": gid,
                "main": main,
                "plus": plus,
                "full": full,
                "samples": samples,
            }
            for app, gid, main, plus, full, samples in db.execute(
                "select * from times where app in (select value from json_each(?))",
                ("[" + ",".join(map(str, ids)) + "]",),
            )
        }


def import_data(source, dest):
    entries = {}
    with zipfile.ZipFile(source) as archive, archive.open("hltb_data.csv") as file:
        for row in csv.DictReader(io.TextIOWrapper(file, encoding="utf-8-sig")):
            app = row["game_profile_steam"]
            if (
                not app.isdigit()
                or int(app) <= 0
                or row["game_game_type"] not in ("game", "compil", "dlc")
            ):
                continue
            values = []
            for field in ("main", "plus", "100"):
                seconds = int(row["game_comp_" + field] or 0)
                count = int(row["game_comp_" + field + "_count"] or 0)
                values.append(seconds if seconds > 0 and count > 0 else None)
            if not any(values):
                continue
            samples = int(row["game_comp_main_count"] or 0)
            key = int(app)
            rank = (
                row["game_game_type"] == "game",
                samples,
                int(row["game_comp_all_count"] or 0),
            )
            if key not in entries or rank > entries[key][0]:
                entries[key] = (rank, (key, int(row["game_game_id"]), *values, samples))
    if not entries:
        raise ValueError("Empty duration snapshot")
    with closing(sqlite3.connect(dest)) as db, db:
        db.execute(
            "create table if not exists times(app integer primary key,gid integer,main integer,plus integer,full integer,samples integer)"
        )
        db.execute("delete from times")
        db.executemany(
            "insert into times values(?,?,?,?,?,?)", [v for _, v in entries.values()]
        )


if __name__ == "__main__":
    import_data(ROOT / "results/hltb.zip", ROOT / "data/durations.db")
