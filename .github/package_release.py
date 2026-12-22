"""Build a small allowlisted release from a clean GitHub Windows runner."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import zipfile

from PyInstaller.archive.readers import CArchiveReader

version = json.loads(Path("frontend/package.json").read_text("utf8"))["version"]
if os.getenv("GITHUB_REF_TYPE") == "tag" and os.environ["GITHUB_REF_NAME"] != "v" + version:
    raise SystemExit("The tag must match frontend/package.json")
# Keep the public download entry points valid across releases.
for page in ("README.md", "docs/index.html"):
    text = Path(page).read_text("utf8")
    if "/releases/latest/download/GameExplorer.exe" not in text or re.search(
        r"/releases/(?:download|tag)/v[0-9]", text
    ):
        raise SystemExit(f"{page} must use the latest stable release links")
out = Path("release")
exe = out / "GameExplorer.exe"
if set(out.iterdir()) != {exe} or not exe.is_file():
    raise SystemExit("Expected only GameExplorer.exe after the build")

def check_name(name):
    parts = name.lower().replace(chr(92), "/").split("/")
    if (any(p in {"gameexplorerdata", "results", "backups", ".env", "cache"} for p in parts)
            or parts[-1].endswith((".db", ".db-wal", ".sqlite", ".sqlite3", ".dpapi", ".log"))
            or parts[-1] in {"snapshot.json", "combined.json", "family.json", "location.json"}):
        raise SystemExit("Private file type found in the package")

archive = CArchiveReader(str(exe))
for name in archive.toc:
    check_name(name)
    data = archive.extract(name)
    if data and re.search(rb"(?i)STEAM_(?:ID|WEB_API_KEY)\s*=\s*['\"]?(?:\d{17}|[a-f0-9]{32})\b", data):
        raise SystemExit("Steam credentials found in the package")

source = out / f"GameExplorer-{version}-source.zip"
subprocess.run(["git", "archive", "--format=zip", "--prefix=GameExplorer/",
                "-o", str(source), "HEAD"], check=True)
with zipfile.ZipFile(source) as z:
    for name in z.namelist():
        check_name(name)
    if z.testzip() is not None:
        raise SystemExit("Source archive failed verification")
for ext in ("srt", "mp4"):
    shutil.copyfile(Path("docs/media") / f"GameExplorer-Quickstart-zh-TW.{ext}",
                    out / f"GameExplorer-Quickstart-zh-TW.{ext}")
sums = [f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in sorted(out.iterdir())]
(out / "SHA256SUMS.txt").write_text("".join(sums), encoding="ascii", newline="\n")
