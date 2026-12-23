"""First-run tests use isolated Windows profiles and synthetic ownership data."""

import json
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException

import ai_queue
import cache_images
import explorer
import library
import local_catalog
import onboarding
import personal
import steam_update as update
import sync


class FirstRunTests(unittest.TestCase):
    def setUp(self):
        # Windows may give TEMP an 8.3 alias. Compare canonical paths like onboarding.
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.install = self.home / "install"
        self.install.mkdir()
        for module, fields in [
            (library, "OUT ENV"),
            (sync, "DATA DB"),
            (personal, "ROOT DB"),
            (onboarding, "PROFILE INSTALL picker selection missing"),
            (cache_images, "DATA"),
            (explorer, "DATA"),
            (ai_queue, "ROOT"),
        ]:
            for field in fields.split():
                self.enterContext(patch.object(module, field, getattr(module, field)))
        explorer.initialize(self.home, self.install)
        self.assertFalse(onboarding.status()["ready"])
        self.assertFalse(library.ENV.exists())
        self.assertEqual(explorer.games(), [])
        self.request = onboarding.Setup(sid="1" * 17, key="a" * 32)

    def test_offline_and_reconcile(self):
        from fastapi import HTTPException

        import preferences

        rows = [
            {
                "app": i,
                "name": f"Sample {i}",
                "played": True,
                "minutes": 10,
                "review": None if i == 1 else "package_zero_only",
                "hint": None,
            }
            for i in (1, 2, 3)
        ]

        def run():
            update.run(
                {"running": True, "auto": True}, update.acquire(), "codex", "gpt-6-luna"
            )
            return update.status()

        with (
            patch.object(local_catalog, "read", return_value=rows),
            patch.object(library, "owned", side_effect=AssertionError),
            patch.object(update, "metadata", side_effect=AssertionError),
            patch.object(update, "analyze", side_effect=AssertionError),
        ):
            with patch.object(update, "launch"):
                onboarding.setup(onboarding.Setup(mode="local"))
            self.assertTrue(onboarding.status()["ready"])
            self.assertFalse(library.ENV.exists())
            job = run()
            self.assertFalse(job["warning"])
            self.assertEqual((job["review"], job["added"]), (2, 1))
            self.assertEqual(explorer.games()[0]["minutes"], 10)
            self.assertFalse(explorer.games()[0]["personal"])
            local_catalog.decide(local_catalog.Decision(app=1, action="ignore"))
            local_catalog.decide(local_catalog.Decision(app=2, action="include"))
            self.assertEqual(run()["added"], 0)
            self.assertEqual([x["id"] for x in explorer.games()], [2])
            backup = preferences.backup(preferences.Options(prefs={}))
            local_catalog.decide(local_catalog.Decision(app=1, action="include"))
            self.assertEqual(len(explorer.games()), 2)
            preferences.restore(preferences.Restore(name=backup["name"], prefs={}))
            self.assertEqual(local_catalog.options()["mode"], "local")
            self.assertEqual(run()["added"], 0)
            self.assertEqual([x["id"] for x in explorer.games()], [2])
        with closing(sync.connect()) as db, db:
            db.execute("update games set personal=1,family=1,minutes=90 where app=2")
        local_catalog.merge(rows, {})
        with self.assertRaises(HTTPException):
            local_catalog.decide(local_catalog.Decision(app=2, action="ignore"))
        self.assertEqual(explorer.games()[0]["minutes"], 90)
        self.assertEqual(explorer.games()[0]["family"], 1)
        self.assertEqual(explorer.games()[0]["personal"], 1)

    def test_api_without_client_cache(self):
        library.save_config("1" * 17, "a" * 32)
        local_catalog.configure("api", True)
        rows = [{"app": 17, "name": "Example", "minutes": 5}]
        job = {"running": True}
        with (
            patch.object(
                local_catalog, "read", side_effect=library.Problem("no cache")
            ),
            patch.object(library, "owned", return_value=({"unique": 1}, rows)),
            patch.object(update, "metadata"),
        ):
            update.run(job, update.acquire(), "codex", "gpt-6-luna")
        self.assertIn("scanWarning", job)
        self.assertEqual(job["added"], 1)
        self.assertEqual(explorer.games()[0]["personal"], 1)

    def choose(self, folder):
        with patch.object(onboarding, "picker", return_value=str(folder)):
            return onboarding.pick()

    def test_missing_path_shows_first_run_even_with_key(self):
        library.save_config("1" * 17, "a" * 32)
        local_catalog.configure("api", True)
        location = self.home / "location.json"
        old = self.install / "GameExplorerData"
        location.write_text(json.dumps({"home": str(old)}))
        explorer.initialize(self.home, self.install)
        self.assertFalse(old.exists())
        self.assertTrue(onboarding.status()["missing"])
        self.assertFalse(onboarding.status()["ready"])
        new = sync.DATA
        self.assertNotEqual(new, self.home / "data")
        explorer.initialize(self.home, self.install)
        self.assertEqual(new, sync.DATA)
        self.assertFalse(onboarding.status()["ready"])
        new.rename(self.home / "disconnected")
        explorer.initialize(self.home, self.install)
        self.assertFalse(onboarding.status()["ready"])

    def test_direct_data_and_change_folder(self):
        source = self.home / "任意名稱"
        source.mkdir()
        token = self.choose(source)["token"]
        with (
            patch.object(local_catalog, "read", return_value=[]),
            patch.object(update, "launch"),
        ):
            onboarding.setup(onboarding.Setup(mode="local", folder=token))
        self.assertEqual(sync.DATA, source)
        self.assertFalse((source / "data").exists())
        with closing(sync.connect()) as db, db:
            db.execute("insert into games(app,name,active) values(1,'Test',1)")
        with closing(personal.connect()) as db, db:
            db.execute("insert into records(app,note) values(1,'saved')")
        for name in ("cache", "backups"):
            (source / name).mkdir()
            (source / name / "sample").write_text("test")
        other = self.home / "other"
        other.mkdir()
        target = self.choose(other)
        req = onboarding.Folder(token=target["token"], copy_current=True)
        with update.acquire(), self.assertRaises(HTTPException):
            onboarding.change_folder(req)
        onboarding.change_folder(req)
        explorer.initialize(self.home, self.install)
        self.assertEqual(sync.DATA, other)
        self.assertEqual(onboarding.status()["count"], 1)
        self.assertTrue((source / "game_explorer.db").exists())
        self.assertTrue((other / "cache/sample").exists())
        self.assertTrue((other / "backups/sample").exists())
        with closing(personal.connect()) as db:
            self.assertEqual(
                db.execute("select note from records").fetchone()[0], "saved"
            )
        old = self.choose(source)
        self.assertEqual(old["count"], 1)
        with self.assertRaises(HTTPException):
            onboarding.change_folder(
                onboarding.Folder(token=old["token"], copy_current=True)
            )
        onboarding.change_folder(onboarding.Folder(token=old["token"]))
        self.assertEqual(sync.DATA, source)
        empty = self.home / "empty"
        empty.mkdir()
        onboarding.change_folder(onboarding.Folder(token=self.choose(empty)["token"]))
        self.assertFalse(onboarding.status()["ready"])

    def test_reject_nonempty_and_changed_folder(self):
        folder = self.home / "custom"
        folder.mkdir()
        tok = self.choose(folder)["token"]
        (folder / "private").write_text("unrelated")
        with self.assertRaises(HTTPException):
            onboarding.change_folder(onboarding.Folder(token=tok))
        self.assertFalse((folder / "game_explorer.db").exists())
        (folder / "game_explorer.db").write_text("invalid")
        with self.assertRaises(HTTPException):
            self.choose(folder)
        self.assertEqual(sync.DATA, self.home / "data")

    def test_zero_and_alternate_storage(self):
        self.request.alternate = True
        with (
            patch.object(library, "owned", return_value=({"unique": 0}, [])),
            patch.object(update, "launch") as launch,
        ):
            onboarding.setup(self.request)
            self.assertFalse(launch.call_args.args[0].auto)
        explorer.initialize(self.home, self.install)
        self.assertEqual(sync.DATA, self.install / "GameExplorerData" / "data")
        self.assertEqual(library.ENV, self.home / ".env")
        self.assertTrue(onboarding.status()["ready"])
        self.assertEqual(explorer.games(), [])

    def test_large_catalog_and_resume(self):
        library.save_config("1" * 17, "a" * 32)
        rows = [dict(app=i + 1, name=f"Demo {i}", minutes=0) for i in range(10000)]
        snapshot = ({"unique": len(rows)}, rows)
        seen = set()

        def batch(db, ids, job):
            self.assertLessEqual(len(ids), 25)
            self.assertFalse(seen & ids)
            seen.update(ids)
            with db:
                for i in ids:
                    sync.task(db, i, "incremental", "ai")
            if len(seen) == 25:
                (sync.DATA / "pause.sync").touch()

        def run():
            job = {"running": True}
            update.run(job, update.acquire(), "codex", "gpt-6-luna", snapshot)
            return job

        with (
            patch.object(update, "metadata", batch),
            patch.object(update, "analyze") as analyze,
        ):
            self.assertTrue(run()["paused"])
            (sync.DATA / "pause.sync").unlink()
            result = run()
            self.assertEqual(result["completed"], 9975)
            self.assertEqual(len(seen), 10000)
            self.assertEqual(run()["total"], 0)
            analyze.assert_not_called()
        with closing(sync.connect()) as db:
            self.assertFalse(update.pending(db, "metadata"))
        self.assertEqual(len(explorer.games()), 10000)
