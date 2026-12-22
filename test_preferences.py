import json
import tempfile
import unittest
import zipfile
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from PIL import Image

import ai_queue
import library
import personal
import preferences as api
import sync

SID = "1" * 17
KEY = "a" * 32


class SettingsTest(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        data = root / "data"
        self.enterContext(
            patch.multiple(sync, ROOT=root, DATA=data, DB=data / "game_explorer.db")
        )
        self.enterContext(
            patch.multiple(library, OUT=root / "results", ENV=root / ".env")
        )
        self.enterContext(patch.object(personal, "DB", data / "personal.db"))
        self.enterContext(patch.object(ai_queue, "ROOT", data))
        library.OUT.mkdir()
        library.write(
            library.OUT / "combined.json",
            json.dumps(
                {
                    "stats": {"combined": 1},
                    "rows": [
                        {
                            "app": 1,
                            "name": "first",
                            "minutes": 30,
                            "family": False,
                            "personal": True,
                            "personal_name": "first",
                        }
                    ],
                }
            ),
        )
        sync.seed()
        with closing(personal.connect()) as db, db:
            db.execute("insert into records(app,note) values(1,'hello')")
            db.execute("insert into collections(name) values('my group')")
            db.execute("insert into members values(1,1)")
        self.options = api.Options(prefs={"ge.grid": "true"})
        library.save_config(SID, KEY)

    def test_env_roundtrip(self):
        library.ENV.write_bytes(
            b"\xef\xbb\xbf# keep\r\nOTHER=hello\r\nSTEAM_ID = "
            + SID.encode()
            + b' # user\r\nSTEAM_WEB_API_KEY="'
            + KEY.encode()
            + b'"\r\n'
        )
        self.assertEqual(library.config(), (SID, KEY))
        answer = api.settings(api.Steam(sid="2" * 17, key="", save=True))
        self.assertEqual(answer, {"sid": "2" * 17, "configured": True})
        self.assertEqual(library.config(), ("2" * 17, KEY))
        self.assertIn(b"OTHER=hello\r\n", library.ENV.read_bytes())
        self.assertIn(b"# user\r\n", library.ENV.read_bytes())
        original = library.ENV.read_bytes()
        with self.assertRaises(HTTPException):
            api.settings(api.Steam(sid=SID, key="bad", save=True))
        with patch.object(library, "owned", return_value=({"unique": 1}, [])):
            self.assertEqual(
                api.settings(api.Steam(sid=SID, key="c" * 32)), {"count": 1}
            )
        self.assertEqual(original, library.ENV.read_bytes())

    def test_encrypted_restore(self):
        img = sync.DATA / "cache/1/cover_0.webp"
        img.parent.mkdir(parents=True)
        Image.new("RGB", (100, 100)).save(img)
        with closing(sync.connect()) as db, db:
            db.execute(
                "insert into media values(1,'cover',0,'url','cache/1/cover_0.webp')"
            )
        with closing(ai_queue.connect()) as db, db:
            db.execute(
                "insert into analyses values(1,'測試摘要','[]','codex','gpt-6-luna',1)"
            )
        item = api.backup(
            api.Options(prefs=self.options.prefs, steam=True, images=True)
        )
        name = item["name"]
        with zipfile.ZipFile(api.folder() / name) as archive:
            for entry in archive.namelist():
                self.assertNotIn(KEY.encode(), archive.read(entry))
        img.unlink()
        library.save_config("2" * 17, "b" * 32)
        with closing(personal.connect()) as db, db:
            db.execute("update records set note='newer'")
        with closing(ai_queue.connect()) as db, db:
            db.execute("delete from analyses")
        result = api.restore(api.Restore(name=name, prefs={}, steam=True))
        self.assertEqual(library.config(), (SID, KEY))
        self.assertTrue(img.exists())
        self.assertEqual(result["prefs"], self.options.prefs)
        with api.database() as db:
            self.assertEqual(
                db.execute("select note from private.records").fetchone()[0], "hello"
            )
            self.assertEqual(
                db.execute("select count(*) from ai.analyses").fetchone()[0], 1
            )
        api.restore(api.Restore(name=result["before"], prefs={}, steam=True))
        self.assertEqual(library.config(), ("2" * 17, "b" * 32))
        with api.database() as db:
            self.assertEqual(
                db.execute("select note from private.records").fetchone()[0], "newer"
            )

    def test_excluded_and_corrupt(self):
        name = api.backup(self.options)["name"]
        path = api.folder() / name
        with zipfile.ZipFile(path) as archive:
            self.assertNotIn("steam.dpapi", archive.namelist())
        library.save_config("2" * 17, "b" * 32)
        api.restore(api.Restore(name=name, prefs={}))
        self.assertEqual(library.config(), ("2" * 17, "b" * 32))
        with self.assertRaises(HTTPException):
            api.restore(api.Restore(name=name, prefs={}, steam=True))
        path.write_bytes(b"broken zip")
        for bad in [name, "../" + name]:
            with self.assertRaises(HTTPException):
                api.restore(api.Restore(name=bad, prefs={}))
        with api.database() as db:
            self.assertEqual(
                db.execute("select name from games").fetchone()[0], "first"
            )

    def test_rollback(self):
        name = api.backup(self.options)["name"]
        with closing(sync.connect()) as db, db:
            db.execute("update games set name='changed'")
        with (
            patch.object(
                api, "check_db", side_effect=[None, HTTPException(400, "fail")]
            ),
            self.assertRaises(HTTPException),
        ):
            api.restore(api.Restore(name=name, prefs={}))
        with api.database() as db:
            self.assertEqual(
                db.execute("select name from games").fetchone()[0], "changed"
            )
