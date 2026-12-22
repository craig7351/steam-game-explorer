import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import explorer
import family
import library
import steam_update as update
import sync


class FamilyTests(unittest.TestCase):
    sid = "1" * 17

    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        data = root / "data"
        self.enterContext(
            patch.multiple(library, OUT=root / "results", ENV=root / ".env")
        )
        self.enterContext(patch.multiple(sync, DATA=data, DB=data / "game_explorer.db"))
        self.enterContext(patch.object(explorer, "DATA", data))
        sync.initialize()
        library.save_config(self.sid, "a" * 32)
        self.enterContext(
            patch.object(
                library,
                "owned",
                side_effect=lambda *_: (
                    {"unique": 2},
                    [dict(app=i, name=f"Demo {i}", minutes=17) for i in [1, 2]],
                ),
            )
        )

    def snapshot(self, ids):
        return dict(
            account=family.account(self.sid),
            date="2026-12-22",
            included=len(ids),
            rows=[dict(app=i, name=f"Demo {i}") for i in ids],
        )

    def test_replace_preserve_personal_and_return(self):
        stats, first = update.discover(incoming=self.snapshot([2, 3]))
        self.assertEqual(
            (len(first), stats["overlap"], stats["family_only"]), (3, 1, 1)
        )
        stats, second = update.discover(incoming=self.snapshot([4]))
        self.assertEqual([r["app"] for r in second], [4])
        self.assertEqual(stats["withdrawn"], 2)
        with closing(sync.connect()) as db:
            self.assertEqual(
                [
                    tuple(r)
                    for r in db.execute(
                        "select app,personal,family,active from games order by app"
                    )
                ],
                [(1, 1, 0, 1), (2, 1, 0, 1), (3, 0, 0, 0), (4, 0, 1, 1)],
            )
        self.assertEqual(update.discover(incoming=self.snapshot([3, 4]))[1], [])
        self.assertEqual(len(explorer.games()), 4)
        self.assertEqual(update.family_status()["count"], 2)
        self.assertEqual(update.discover()[0]["family_only"], 2)

    def test_bad_snapshot_and_network_failure(self):
        original = self.snapshot([2, 3])
        update.discover(incoming=original)
        for doc in (
            self.snapshot([5, 5]),
            self.snapshot([]),
            dict(original, included=1),
            dict(original, account="wrong"),
            self.snapshot([True]),
            self.snapshot([-1]),
        ):
            with self.assertRaises(library.Problem):
                update.discover(incoming=doc)
        with patch.object(library, "owned", side_effect=library.Problem("offline")):
            with self.assertRaises(library.Problem):
                update.discover(incoming=self.snapshot([4]))
        self.assertEqual(family.current(self.sid), original)
        self.assertEqual(len(explorer.games()), 3)

    def test_online_and_file_dispatch(self):
        def metadata(db, ids, job):
            with db:
                for app in ids:
                    sync.task(db, app, "incremental", "ai")

        with (
            patch.object(update, "metadata", metadata),
            patch.object(
                family, "read_online", return_value=self.snapshot([2, 3])
            ) as reader,
        ):
            job = {"running": True}
            update.run(
                job,
                update.acquire(),
                "codex",
                "gpt-6-luna",
                family_request=update.FamilyChoice(online=True),
            )
            self.assertEqual(
                (job["shared"], job["extra"], job["overlap"], job["completed"]),
                (2, 1, 1, 3),
            )
            second = {"running": True}
            update.run(
                second,
                update.acquire(),
                "codex",
                "gpt-6-luna",
                family_request=update.FamilyChoice(data=self.snapshot([2, 4])),
            )
            self.assertEqual((second["added"], second["withdrawn"]), (1, 1))
            reader.assert_called_once()

    def test_unknown_cover_requires_unambiguous_match(self):
        with patch.object(family, "lookup", return_value={"A": {1, 2}}):
            with self.assertRaises(library.Problem):
                family.resolve(self.sid, [("A", None)], 1)
        with patch.object(family, "lookup", return_value={"A": {1}}):
            result = family.resolve(self.sid, [("A", None), ("B", 2)], 2)
        self.assertEqual({r["app"] for r in result["rows"]}, {1, 2})
