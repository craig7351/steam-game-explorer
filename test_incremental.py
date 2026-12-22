"""Offline integration tests. Each run has its own catalog, media and AI queue."""

import hashlib
import io
import json
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from PIL import Image

import ai_api
import ai_queue
import cache_images
import explorer
import library
import steam_update as update
import sync

SID = "1" * 17
MODEL = "gpt-6-luna"


class UpdateTests(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        data = root / "data"
        for module, attrs in [
            (library, {"OUT": root / "results", "ENV": root / ".env"}),
            (sync, {"ROOT": root, "DATA": data, "DB": data / "game_explorer.db"}),
            (cache_images, {"DATA": data}),
            (explorer, {"DATA": data}),
            (ai_queue, {"ROOT": data}),
        ]:
            self.enterContext(patch.multiple(module, **attrs))
        library.OUT.mkdir()
        old = {
            "app": 1,
            "name": "old",
            "personal": True,
            "personal_name": "old",
            "family": False,
            "minutes": 10,
        }
        library.write(
            library.OUT / "combined.json",
            json.dumps({"stats": {"combined": 1}, "rows": [old]}),
        )
        sync.seed()
        self.enterContext(patch.object(library, "config", return_value=(SID, "a" * 32)))
        self.owned = self.enterContext(
            patch.object(
                library,
                "owned",
                return_value=(
                    {"unique": 2},
                    [old, {"app": 2, "name": "new", "minutes": 0}],
                ),
            )
        )
        self.enterContext(patch.object(update, "locate", return_value="mock.exe"))
        self.enterContext(patch.object(sync.time, "sleep"))
        self.enterContext(patch.object(cache_images, "local_art"))
        self.fetch = self.enterContext(
            patch.object(sync, "fetch", side_effect=self.steam)
        )
        img = io.BytesIO()
        Image.new("RGB", (90, 90)).save(img, format="PNG")
        self.download = self.enterContext(
            patch.object(cache_images, "download", return_value=img.getvalue())
        )
        self.ai = self.enterContext(
            patch.object(
                ai_queue,
                "run",
                return_value=[
                    {
                        "id": 2,
                        "summary": "探索城市，找出解開謎題的線索。",
                        "mechanics": ["解謎"],
                    }
                ],
            )
        )

    def steam(self, url, **args):
        if "GetTagList" in url:
            return {"tags": [{"tagid": 5, "name": "解謎"}]}
        payload = json.loads(args["input_json"])
        if "GetAppReviews" in url:
            self.assertEqual(payload["appid"], 2)
            return {
                "query_summary": {
                    "total_reviews": 10,
                    "total_positive": 9,
                    "total_negative": 1,
                }
            }
        self.assertEqual(payload["ids"], [{"appid": 2}])
        return {
            "store_items": [
                {
                    "success": 1,
                    "id": 2,
                    "name": "new",
                    "basic_info": {"short_description": "Puzzle"},
                    "tagids": [5],
                    "assets": {
                        "asset_url_format": "2/${FILENAME}",
                        "library_capsule": "box.jpg",
                    },
                    "screenshots": {"all_ages_screenshots": [{"filename": "2/1.jpg"}]},
                }
            ]
        }

    def dispatch(self):
        update.run({"running": True, "auto":True}, update.acquire(), "codex", MODEL)
        return update.status()

    def test_new_only_then_noop(self):
        result = self.dispatch()
        self.assertEqual((result["added"], result["analyzed"]), (1, 1))
        self.assertEqual(self.download.call_count, 2)
        self.assertEqual(self.fetch.call_count, 3)
        self.assertEqual(ai_api.catalog()[2]["mechanics"], ["解謎"])
        g = explorer.games()[-1]
        self.assertEqual(g["pct"], 90)
        self.assertEqual(g["tags"], ["解謎"])
        self.assertIn("cover0", g["images"])
        self.assertNotIn('"id":1,', self.ai.call_args.args[2])
        self.assertEqual(self.dispatch()["added"], 0)
        self.assertEqual(self.fetch.call_count, 3)
        self.assertEqual(self.download.call_count, 2)
        self.ai.assert_called_once()

    def test_resume_review_only(self):
        def offline(url, **args):
            if "GetAppReviews" in url:
                raise TimeoutError
            return self.steam(url, **args)

        self.fetch.side_effect = offline
        self.assertTrue(self.dispatch()["warning"])
        self.ai.assert_not_called()
        self.fetch.reset_mock()
        self.fetch.side_effect = self.steam
        result = self.dispatch()
        self.assertEqual(
            (result["added"], result["resumed"], result["analyzed"]), (0, 1, 1)
        )
        self.fetch.assert_called_once()

    def test_family_and_preserve(self):
        library.write(
            library.OUT / "family.json",
            json.dumps(
                {
                    "account": hashlib.sha256(SID.encode()).hexdigest(),
                    "date": "2026-12-22",
                    "included": 1,
                    "rows": [{"app": 2, "name": "new"}],
                }
            ),
        )
        self.owned.return_value = (
            {"unique": 1},
            [{"app": 3, "name": "third", "minutes": 0}],
        )
        _, fresh = update.discover()
        self.assertEqual([r["app"] for r in fresh], [2, 3])
        with closing(sync.connect()) as db:
            self.assertEqual(
                db.execute("select count(*) from games where active").fetchone()[0], 3
            )
            self.assertEqual(
                tuple(
                    db.execute(
                        "select personal,family,minutes from games where app=2"
                    ).fetchone()
                ),
                (0, 1, None),
            )

    def test_pause_does_not_replace_queue(self):
        ai_queue.enqueue([1], "codex", MODEL, 1)
        with closing(ai_queue.connect()) as db, db:
            db.execute("update control set mode='paused'")
        self.assertTrue(self.dispatch()["warning"])
        self.ai.assert_not_called()
        self.assertEqual(ai_api.status()["counts"], {"pending": 1})
        with closing(ai_queue.connect()) as db, db:
            db.execute("update control set mode='idle'")
            db.execute("delete from queue")
        self.assertEqual(self.dispatch()["analyzed"], 1)
        self.assertEqual(self.download.call_count, 2)

    def test_lock_and_failure(self):
        with update.acquire():
            self.assertIsNone(update.acquire())
        self.owned.side_effect = library.Problem("無法取得遊戲庫")
        self.assertTrue(self.dispatch()["warning"])
        self.assertEqual(len(explorer.games()), 1)
        self.fetch.assert_not_called()
        self.ai.assert_not_called()
