import struct
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from tools.offline_sources import classify, evaluate, packages, play_history, reconcile


class SourceTests(unittest.TestCase):
    def test_expired_promo_and_regular(self):
        def integer(k, v):
            return b"\x02" + k + b"\0" + struct.pack("<I", v)

        def pkg(i, promo):
            return (
                integer(b"packageid", i)
                + integer(b"billingtype", 12)
                + integer(b"licensetype", 1)
                + integer(b"status", 0)
                + integer(b"expirytime", 100)
                + (integer(b"freepromotion", 1) if promo else b"")
                + b"\0appids\0"
                + integer(b"0", 42)
                + b"\x08"
            )

        links = packages(b"(UV\x06" + pkg(1, False) + pkg(2, True), 200)
        self.assertEqual(links[42], [(1, 12, True), (2, 12, False)])
        self.assertIsNone(classify({b"type": "game"}, links[42], True, True)[0])

    def test_uncertain_history(self):
        f = {b"type": "Game", b"exfgls": 0}
        self.assertEqual(classify(f, [(1, 12, False)], True, None)[0], None)
        self.assertEqual(
            classify(f, [(1, 12, False)], True, False)[0], "on_demand_no_playtime"
        )
        self.assertEqual(
            classify(f, [(0, 0, False), (1, 10, False)], False, False),
            (None, "family_possible"),
        )
        self.assertEqual(
            classify(f, [(0, 0, False)], True, True)[0], "package_zero_only"
        )

    def test_ambiguous_profiles(self):
        with TemporaryDirectory() as root:
            for n in (1, 2):
                p = Path(root) / "userdata" / str(n) / "config"
                p.mkdir(parents=True)
                (p / "localconfig.vdf").write_text(
                    "".join(
                        f'"{x}"\n{{\n'
                        for x in ["Software", "Valve", "Steam", "apps", "42"]
                    )
                    + '"Playtime" "20"\n'
                    + "}\n" * 5
                )
                self.assertEqual(play_history(Path(root)), {42: 20} if n == 1 else None)

    def test_history_is_separate(self):
        rows = [
            {"app": i, "name": "test", "review": None, "hint": "family_possible"}
            for i in (1, 2)
        ]
        ref = [
            {"app": i, "name": "test", "personal": True, "family": True} for i in (1, 3)
        ]
        merged = reconcile(rows, ref)
        self.assertTrue(merged[0]["previous_family"] and merged[0]["previous_personal"])
        self.assertIsNone(merged[1]["previous_personal"])
        self.assertEqual(merged[2]["status"], "not_cached")
        self.assertEqual(
            evaluate(rows, ref)["family_hint"],
            {"total": 2, "matched": 1, "missing": 1, "extra": 1},
        )
