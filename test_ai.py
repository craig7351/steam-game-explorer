"""Exercise CLI boundaries without calling real models or changing the library."""

import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import ai_api as api
import ai_cli as cli
import ai_queue as queue

MODEL = "gpt-6-luna"
GAME = {
    "id": 620,
    "name": "Portal 2",
    "description": "Puzzle",
    "tags": ["解謎"],
    "personal_name": "private",
    "minutes": 98765,
}
ROW = {
    "id": 620,
    "summary": "用傳送門移動物件來解開謎題。",
    "mechanics": ["解謎", "解謎", "unknown"],
}


class AITests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for mock in (
            patch.object(queue, "ROOT", Path(folder.name)),
            patch.object(api, "locate", return_value="cli.exe"),
            patch("ai_queue.time.sleep"),
        ):
            mock.start()
            self.addCleanup(mock.stop)

    def test_whitelist(self):
        p = cli.prompt_for([GAME])
        self.assertNotIn("private", p)
        self.assertNotIn("98765", p)
        self.assertIsNone(cli.locate("arbitrary"))
        with (
            patch.object(cli, "locate", return_value="codex.exe"),
            self.assertRaises(cli.CliError),
        ):
            cli.command("codex", "--invalid")
        with self.assertRaises(cli.CliError):
            queue.enqueue([620], "codex", "random", 1)

    def test_resume_and_skip(self):
        queue.enqueue([620], "codex", MODEL, 1)
        self.assertEqual(api.status()["mode"], "paused")
        with closing(queue.connect()) as db, db:
            db.execute("update queue set status='working'")
        with patch.object(queue, "run", return_value=[ROW, dict(ROW, id=777)]):
            queue.worker(lambda: [GAME])
        self.assertEqual(api.status()["revision"], 1)
        self.assertEqual(list(api.catalog()), [620])
        self.assertEqual(api.catalog()[620]["mechanics"], ["解謎"])
        queue.enqueue([620], "codex", MODEL, 1)
        self.assertEqual(api.status()["counts"], {})
        with queue.acquire():
            self.assertTrue(queue.busy())
            with self.assertRaises(cli.CliError):
                queue.acquire()

    def test_retry(self):
        queue.enqueue([620], "codex", MODEL, 1)
        with patch.object(
            queue, "run", return_value=[dict(ROW, summary="english only")]
        ):
            queue.worker(lambda: [GAME])
        self.assertEqual(api.status()["failures"], [620])
        with (
            patch.object(queue, "start", side_effect=queue.worker),
            patch.object(queue, "run", return_value=[ROW]),
            patch("explorer.games", return_value=[GAME]),
        ):
            api.tasks(api.Action(action="retry"))
        self.assertEqual(api.status()["counts"], {"done": 1})

    def test_quota(self):
        queue.enqueue([620], "codex", MODEL, 1)
        with patch.object(queue, "run", side_effect=cli.CliError("額度不足")):
            queue.worker(lambda: [GAME])
        status = api.status()
        self.assertEqual(status["info"], "額度不足")
        self.assertEqual(status["counts"], {"pending": 1})

    def test_smart_cache(self):
        search = api.Search(query="解謎")
        with patch.object(api, "run", return_value={"include": ["解謎"]}) as mocked:
            self.assertEqual(api.search(search), api.search(search))
            mocked.assert_called_once()
        with (
            patch.object(api, "run", return_value={"score": 105}),
            self.assertRaises(api.HTTPException),
        ):
            api.search(api.Search(query="invalid"))

    def test_recommendation_scope_privacy_and_cache(self):
        req = api.Recommendation(ids=[620], query="動腦", minutes=30)
        answer = [
            {"id": 620, "reason": "解開空間機關來動動腦。"},
            {"id": 13, "reason": "不在遊戲庫的結果。"},
        ]
        with (
            patch("explorer.games", return_value=[GAME]),
            patch.object(api, "run", return_value=answer) as mock,
        ):
            self.assertEqual(api.recommend(req), answer[:1])
            self.assertEqual(api.recommend(req), answer[:1])
            mock.assert_called_once()
            self.assertNotIn("private", mock.call_args.args[2])
            self.assertNotIn("98765", mock.call_args.args[2])
