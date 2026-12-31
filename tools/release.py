"""Build or verify RelayDesk release assets using Python 3.9+ and Node.js 22+."""
from __future__ import annotations

import argparse
from datetime import date
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_STORED

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "dist" / "release"
MANIFEST = "tools/release-files.txt"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def source_bytes(relative):
    path = ROOT / relative
    require(path.is_file() and ROOT in path.resolve().parents, f"Missing or external file: {relative}")
    require(not path.is_symlink(), f"Do not package symlinks: {relative}")
    data = path.read_bytes()
    if path.suffix == ".png":
        return data
    text = data.decode("utf-8").replace("\r\n", "\n")
    if path.suffix == ".cmd":
        text = text.replace("\n", "\r\n")
    return text.encode("utf-8")


def source_files():
    # A user's working tree can include real backups and test data. Never glob it into a release.
    files = {}
    seen = set()
    for item in source_bytes(MANIFEST).decode().splitlines():
        if not item or item.startswith("#"):
            continue
        path = PurePosixPath(item)
        require(not path.is_absolute() and ".." not in path.parts and item == path.as_posix()
                and "\\" not in item and ":" not in item, f"Unexpected archive path: {item}")
        require(not set(path.parts) & {".git", "dist", "node_modules", "backups", "projects.json"},
                f"Forbidden release path: {item}")
        require(item.casefold() not in seen, f"Duplicate path: {item}")
        seen.add(item.casefold())
        files[item] = source_bytes(item)
    for name in ("LICENSE", MANIFEST, "tools/release.py", "public/index.html", "启动接续.cmd",
                 "examples/接续开发档案.json", "tools/build.mjs", "package.json", "package-lock.json"):
        require(name in files, f"Required release file missing: {name}")
    return files


def check_metadata(files):
    package = json.loads(files["package.json"])
    version = package["version"]
    require(re.fullmatch(r"\d+\.\d+\.\d+", version), "Use a semantic release version")
    require(package["license"] == "MIT" and files["LICENSE"].startswith(b"MIT License"),
            "Check the repository license")
    require(json.loads(files["package-lock.json"])["packages"][""]["version"] == version,
            "The dependency lockfile is out of date")
    found = re.search(r"^## " + re.escape(version) + r" — (\d{4}-\d{2}-\d{2})$",
                      files["CHANGELOG.md"].decode(), re.MULTILINE)
    require(found, "Add a dated changelog section matching the release version")
    release_day = date.fromisoformat(found[1])
    notes = files[f"docs/releases/v{version}.md"].decode()
    for ext in ("html", "zip"):
        require(f"RelayDesk-v{version}.{ext}" in notes, "The release notes list an outdated asset")
    example = json.loads(files["examples/接续开发档案.json"])
    require(example.get("format") == "RelayDesk" and len(example["projects"]) == 1 and
            all(p["root"] == "" and p["mode"] == "portable" for p in example["projects"]),
            "Only distribute the portable development example with no root path")
    return version, release_day


def build_html(license_text):
    with TemporaryDirectory(prefix="relaydesk-build-") as folder:
        target = Path(folder) / "RelayDesk.html"
        subprocess.run(["node", "tools/build.mjs", str(target)], check=True, cwd=ROOT)
        data = target.read_bytes()
    require(license_text.strip() in data, "The HTML asset is missing the license notice")
    require(b"connect-src 'none'" in data and b'content="standalone"' in data,
            "The portable content policy or mode is missing")
    require(b'<script type="module" src=' not in data, "Unbundled module in standalone asset")
    return data


def make_zip(prefix, files, release_day):
    # Store bytes without library-dependent compression or local file timestamps.
    stamp = (release_day.year, release_day.month, release_day.day, 0, 0, 0)
    buf = BytesIO()
    with ZipFile(buf, "w", compression=ZIP_STORED) as archive:
        for filename, data in sorted(files.items()):
            info = ZipInfo(prefix + "/" + filename, stamp)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    with ZipFile(buf, "r") as archive:
        require(archive.testzip() is None and len(archive.namelist()) == len(files), "Bad ZIP")
        for filename, data in files.items():
            require(archive.read(prefix + "/" + filename) == data, f"ZIP mismatch: {filename}")
    return buf.getvalue()


def artifacts():
    files = source_files()
    version, day = check_metadata(files)
    prefix = "RelayDesk-v" + version
    html = build_html(files["LICENSE"])
    files["接续工作台.html"] = html
    files["先读我.txt"] = (
        f"接续 RelayDesk {version}\r\n\r\n"
        "快速试用    用 Chrome 或 Edge 打开「接续工作台.html」。\r\n"
        "本机开发    Windows 双击「启动接续.cmd」。需要 Node.js 22+，Git 可选。\r\n"
        "实际案例    在「数据管理」导入 examples/接续开发档案.json。\r\n"
        "使用说明    阅读 docs/使用指南.md。\r\n\r\n"
        "两个版本各自保存在本机。切换版本、移动文件或清理浏览器之前，请先导出 JSON 备份。\r\n"
    ).encode("utf-8-sig")
    assets = {prefix + ".html": html, prefix + ".zip": make_zip(prefix, files, day)}
    sums = "".join(f"{sha256(raw).hexdigest()}  {name}\n" for name, raw in assets.items())
    assets["SHA256SUMS.txt"] = sums.encode("ascii")
    return assets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify", action="store_true",
                        help="Rebuild in memory and compare with the existing release artifacts")
    args = parser.parse_args()
    expected = artifacts()
    if not args.verify:
        OUTPUT.mkdir(parents=True, exist_ok=True)
    for filename, content in expected.items():
        path = OUTPUT / filename
        require(not path.is_symlink(), f"Unexpected output link: {filename}")
        if not args.verify:
            path.write_bytes(content)
        require(path.is_file() and path.read_bytes() == content, f"Release mismatch: {filename}")
        print(f"OK  {filename}  {len(content)} bytes")
    if args.verify:
        others = sorted(p.name for p in OUTPUT.iterdir() if p.name not in expected)
        require(not others, f"Unexpected files in dist/release: {others}")


if __name__ == "__main__":
    main()
