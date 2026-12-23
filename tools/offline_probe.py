"""Read Steam game metadata offline. Package membership is not proof of ownership."""

import argparse
import json
import re
import struct
from collections import Counter
from pathlib import Path

OUTPUT = Path(__file__).resolve().parents[1] / "results" / "offline"
TYPES = {"game", "application", "demo"}


def steam_root():
    import winreg

    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as key:
        return Path(winreg.QueryValueEx(key, "SteamPath")[0])


def common_fields(record, keys, *, details=False):
    """Walk binary KV only for selected game metadata."""
    pos = 0
    path = []
    fields = {}
    while pos < len(record):
        tag = record[pos]
        pos += 1
        if tag == 8:
            if not path or (path.pop() == b"common" and not details):
                break
            continue
        key = keys[struct.unpack_from("<I", record, pos)[0]]
        pos += 4
        if tag == 0:
            path.append(key)
        elif tag == 1:
            end = record.index(0, pos)
            if path == [b"appinfo", b"common"] and key in (b"type", b"name"):
                fields[key] = record[pos:end].decode("utf-8")
                if not details and len(fields) == 2:
                    break
            if details and path == [b"appinfo", b"extended"] and key == b"isfreeapp":
                fields[key] = int(record[pos:end] == b"1")
            pos = end + 1
        elif tag in (2, 3, 4, 6, 7, 10):
            if (
                details
                and tag == 2
                and (
                    (
                        path == [b"appinfo", b"common"]
                        and key in (b"exfgls", b"community_hub_visible")
                    )
                    or (path == [b"appinfo", b"extended"] and key == b"isfreeapp")
                )
            ):
                fields[key] = struct.unpack_from("<I", record, pos)[0]
            pos += 8 if tag in (7, 10) else 4
        else:
            raise ValueError(f"Unsupported KV type {tag}")
    if details:
        return fields
    return fields.get(b"type", "").lower(), fields.get(b"name", "")


def shard(data, *, details=False):
    if data[:4] != b"*DV\x07":
        raise ValueError("Expected Steam appinfo v42")
    n, headers, count, size, payload = struct.unpack_from("<5I", data, 16)
    start = 44 + headers
    base = start + size
    if headers != 80 * n or base + payload != len(data):
        raise ValueError("Invalid appinfo length")
    keys = data[start:base].split(b"\0")[:count]
    for j in range(n):
        app, offset, length = struct.unpack_from("<3I", data, 44 + 80 * j)
        if length < 20 or offset + length > payload:
            raise ValueError("Invalid appinfo record")
        yield (
            app,
            common_fields(
                data[base + offset + 20 : base + offset + length], keys, details=details
            ),
        )


def package_apps(data):
    if data[:4] != b"(UV\x06":
        raise ValueError("Expected Steam packageinfo v40")
    # Numeric children in binary KV appids blocks. Ignore other package fields.
    ids = set()
    entry = re.compile(rb"\x02[0-9]+\0(.{4})", re.DOTALL)
    for section in re.finditer(rb"\x00appids\x00", data):
        pos = section.end()
        while match := entry.match(data, pos):
            ids.add(int.from_bytes(match[1], "little"))
            pos = match.end()
        if data[pos : pos + 1] != b"\x08":
            raise ValueError("Unexpected package appids format")
    if not ids:
        raise ValueError("No package app IDs")
    return ids


def scan(root):
    cache = root / "appcache"
    files = sorted((cache / "appinfo").glob("appinfo_*.vdf"))
    if not files:
        raise ValueError("No sharded appinfo found")
    apps = dict(row for f in files for row in shard(f.read_bytes()))
    packages = package_apps((cache / "packageinfo.vdf").read_bytes())
    art = {
        int(p.name)
        for p in (cache / "librarycache").glob("*")
        if p.name.isdecimal() and p.is_dir()
    }
    candidates = {i for i, (kind, name) in apps.items() if kind in TYPES and name}
    return apps, {
        "appinfo": set(apps),
        "packages": packages,
        "art": art,
        "by_type": candidates,
        "by_package": candidates & packages,
        "with_art": candidates & packages & art,
        "games_only": {i for i in candidates & packages if apps[i][0] == "game"},
    }


def compare(ids, reference):
    personal = {int(x["app"]) for x in reference if x["personal"]}
    family = {int(x["app"]) for x in reference if x["family"]}
    expected = {int(x["app"]) for x in reference}
    return {
        "total": len(ids),
        "matched": len(ids & expected),
        "missing": len(expected - ids),
        "extra": len(ids - expected),
        "personal": len(ids & personal),
        "family": len(ids & family),
        "family_only": len(ids & (family - personal)),
    }


def save(name, obj):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    (OUTPUT / name).write_text(
        json.dumps(obj, indent=2, ensure_ascii=False), encoding="utf-8"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--steam", type=Path, help="Steam installation directory")
    parser.add_argument(
        "--reference", type=Path, help="Optional combined.json for comparison only"
    )
    args = parser.parse_args()
    apps, sets = scan(args.steam or steam_root())
    ids = sets["by_package"]

    def rows(values):
        return [
            {
                "app": i,
                "name": apps.get(i, ("", ""))[1],
                "type": apps.get(i, ("", ""))[0],
                "art": i in sets["art"],
            }
            for i in sorted(values)
        ]

    save("candidates.json", rows(ids))
    print("Offline candidates (not verified licenses):", len(ids))
    if args.reference:
        ref = json.loads(args.reference.read_text(encoding="utf-8-sig"))["rows"]
        expected = {int(x["app"]) for x in ref}
        stats = {k: compare(v, ref) for k, v in sets.items()}
        print(json.dumps(stats, indent=2))
        save(
            "comparison.json",
            {
                "stats": stats,
                "extra_types": Counter(apps[i][0] for i in ids - expected),
                "extra": rows(ids - expected),
                "missing": sorted(expected - ids),
            },
        )


if __name__ == "__main__":
    main()
