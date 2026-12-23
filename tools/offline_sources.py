"""Offline, read-only triage. No account ownership is inferred from playtime."""

import argparse
import json
import re
import time
from collections import Counter, defaultdict
from pathlib import Path

if __package__:
    from .offline_probe import TYPES, compare, package_apps, save, shard, steam_root
else:
    from offline_probe import TYPES, compare, package_apps, save, shard, steam_root


def play_history(root):
    # Only use a single unambiguous local profile. Missing history is unknown.
    configs = [
        p
        for p in (root / "userdata").glob("*/config/localconfig.vdf")
        if p.parents[1].name.isdecimal() and int(p.parents[1].name)
    ]
    if len(configs) != 1:
        return None
    history = {}
    path = []
    key = ""
    with configs[0].open(encoding="utf-8-sig", errors="replace") as stream:
        for line in stream:
            t = line.strip()
            if t == "{":
                path.append(key)
            elif t == "}":
                if not path:
                    return None
                path.pop()
            elif m := re.match(r'"([^"]+)"', t):
                key = m[1].lower()
                if (
                    key == "playtime"
                    and path[-5:-1] == ["software", "valve", "steam", "apps"]
                    and path[-1].isdecimal()
                    and (minutes := re.match(r'\s+"([1-9]\d{0,8})"', t[m.end() :]))
                ):
                    history[int(path[-1])] = int(minutes[1])
    return history if history and not path else None


def packages(data, now):
    known = package_apps(data)
    pattern = re.compile(
        rb"\x02packageid\0(.{4})\x02billingtype\0(.{4})\x02licensetype\0.{4}\x02status\0.{4}(.*?)\x00appids\x00",
        re.DOTALL,
    )
    children = re.compile(rb"\x02\d+\0(.{4})", re.DOTALL)
    links = defaultdict(list)
    for match in pattern.finditer(data):
        pkg, billing = (int.from_bytes(v, "little") for v in match.groups()[:2])
        extended = match[3]
        expiry = re.search(rb"\x02expirytime\0(.{4})", extended, re.DOTALL)
        # A promotion's redemption window may end while the game remains available.
        expired = bool(
            expiry
            and 0 < int.from_bytes(expiry[1], "little") <= now
            and b"freepromotion\0" not in extended
            and b"basepackage\0" not in extended
        )
        pos = match.end()
        while child := children.match(data, pos):
            links[int.from_bytes(child[1], "little")].append((pkg, billing, expired))
            pos = child.end()
    if set(links) != known:
        raise ValueError("Incomplete package index")
    return links


def classify(fields, links, art, played):
    kind = fields[b"type"].lower()
    restricted = bool(fields.get(b"exfgls"))
    active = [bill for pkg, bill, expired in links if pkg and not expired]
    demand = set(active) == {12}
    reason = None
    if not any(pkg for pkg, _, _ in links):
        reason = "package_zero_only"
    elif not active:
        reason = "expired_package"
    elif demand and played is False:
        reason = "on_demand_no_playtime"
    elif restricted and not art:
        reason = "restricted_no_art"
    elif restricted and not fields.get(b"community_hub_visible") and played is False:
        reason = "restricted_no_hub_or_playtime"

    # Hints about inclusion in a family catalog, never current license checks.
    likely_personal = (
        restricted
        or kind != "game"
        or demand
        or (12 in active and bool(fields.get(b"isfreeapp")))
    )
    return reason, "personal_only_hint" if likely_personal else "family_possible"


def scan_local(root):
    cache = root / "appcache"
    history = play_history(root)
    links = packages((cache / "packageinfo.vdf").read_bytes(), time.time())
    rows = []
    for file in sorted((cache / "appinfo").glob("appinfo_*.vdf")):
        for app, fields in shard(file.read_bytes(), details=True):
            if (
                app not in links
                or not fields.get(b"name")
                or fields.get(b"type", "").lower() not in TYPES
            ):
                continue
            played = None if history is None else app in history
            art = (cache / "librarycache" / str(app)).is_dir()
            reason, hint = classify(fields, links[app], art, played)
            rows.append(
                {
                    "app": app,
                    "name": fields[b"name"],
                    "review": reason,
                    "hint": None if reason else hint,
                    "played": played,
                    "minutes": history.get(app) if history else None,
                }
            )
    if not rows or len({x["app"] for x in rows}) != len(rows):
        raise ValueError("Empty or inconsistent app index")
    return sorted(rows, key=lambda x: x["app"])


def evaluate(rows, ref):
    old = {int(x["app"]): x for x in ref}
    kept = {x["app"] for x in rows if not x["review"]}
    family = {int(x["app"]) for x in ref if x["family"]}
    own = {int(x["app"]) for x in ref if x["personal"]}
    hints = {x["app"] for x in rows if x["hint"] == "family_possible"}

    def score(actual, expected):
        return {
            "total": len(actual),
            "matched": len(actual & expected),
            "missing": len(expected - actual),
            "extra": len(actual - expected),
        }

    return {
        "kept": compare(kept, ref),
        "family_hint": score(hints, family),
        "personal_only_hint": score(kept - hints, own - family),
        "overlap_in_family_hint": len(own & family & hints),
        "review_matches": sorted({x["app"] for x in rows if x["review"]} & old.keys()),
        "extra": [x for x in rows if x["app"] in kept - old.keys()],
        "missing": sorted(old.keys() - kept),
    }


def reconcile(rows, ref):
    """Preserve prior labels as historical facts, never fabricate labels for new IDs."""
    old = {int(x["app"]): x for x in ref}
    local = {x["app"]: x for x in rows}
    result = []
    for app in sorted(old.keys() | local.keys()):
        previous = old.get(app)
        current = local.get(app)
        result.append(
            {
                "app": app,
                "name": (current or previous)["name"],
                "previous_personal": previous["personal"] if previous else None,
                "previous_family": previous["family"] if previous else None,
                "status": (
                    "not_cached"
                    if not current
                    else "unconfirmed"
                    if not previous
                    else "review_cached"
                    if current["review"]
                    else "previously_listed"
                ),
            }
        )
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--steam", type=Path)
    parser.add_argument("--reference", type=Path)
    args = parser.parse_args()
    rows = scan_local(args.steam or steam_root())
    save("phase2.json", rows)
    print(Counter(x["review"] or x["hint"] for x in rows))
    if args.reference:
        ref = json.loads(args.reference.read_text(encoding="utf-8-sig"))["rows"]
        stats = evaluate(rows, ref)
        save("phase2-comparison.json", stats)
        save("phase2-history.json", reconcile(rows, ref))
        print({k: v for k, v in stats.items() if k != "extra"})


if __name__ == "__main__":
    main()
