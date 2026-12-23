"""First-run tests use isolated Windows profiles and synthetic ownership data."""

from contextlib import closing
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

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
            (onboarding, "PROFILE INSTALL"),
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
