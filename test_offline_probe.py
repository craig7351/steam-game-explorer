import struct
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from tools.offline_probe import compare, package_apps, scan, shard


def kv(tag, key):
    return struct.pack("<BI", tag, key)


def sample():
    keys = b"appinfo\0appid\0public_only\0common\0type\0name\0"
    body = (
        bytes(20)
        + kv(0, 0)
        + kv(2, 1)
        + struct.pack("<I", 42)
        + kv(2, 2)
        + struct.pack("<I", 1)
        + kv(0, 3)
        + kv(1, 4)
        + b"Game\0"
        + kv(1, 5)
        + "測試".encode()
        + b"\0\x08\x08"
    )
    return (
        b"*DV\x07"
        + bytes(12)
        + struct.pack("<5I", 1, 80, 6, len(keys), len(body))
        + bytes(8)
        + struct.pack("<3I", 42, 0, len(body))
        + bytes(68)
        + keys
        + body
    )


class OfflineTests(unittest.TestCase):
    def test_no_account_or_art(self):
        with TemporaryDirectory() as tmp:
            cache = Path(tmp) / "appcache"
            (cache / "appinfo").mkdir(parents=True)
            (cache / "appinfo/appinfo_00.vdf").write_bytes(sample())
            (cache / "packageinfo.vdf").write_bytes(
                b"(UV\x06\0appids\0\x020\0" + struct.pack("<I", 42) + b"\x08"
            )
            apps, sets = scan(Path(tmp))
            self.assertEqual(apps[42], ("game", "測試"))
            self.assertEqual(sets["by_package"], {42})
            self.assertEqual(sets["with_art"], set())

    def test_invalid_cache(self):
        with self.assertRaises(ValueError):
            list(shard(sample()[:-1]))
        with self.assertRaises(ValueError):
            package_apps(b"(UV\x06\0appids\0\x020\0")

    def test_overlap(self):
        stats = compare(
            {1, 2, 4},
            [
                {"app": 1, "personal": True, "family": True},
                {"app": 2, "personal": False, "family": True},
                {"app": 3, "personal": True, "family": False},
            ],
        )
        self.assertEqual(
            stats,
            {
                "total": 3,
                "matched": 2,
                "missing": 1,
                "extra": 1,
                "personal": 1,
                "family": 2,
                "family_only": 1,
            },
        )
