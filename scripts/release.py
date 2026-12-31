"""Publish BeatPort from main and install the same Windows build locally."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import zipfile


ROOT = Path(__file__).resolve().parents[1]
REPO = "GRuMPYprogroman/BeatPort"
TARGETS = {
    "windows-2025": ("Windows-x64-Setup.exe", "Windows-x64-Portable.zip"),
    "ubuntu-24.04": ("Linux-x64.deb", "Linux-x64-Portable.AppImage"),
    "macos-latest": ("macOS-arm64.dmg", "macOS-arm64-Portable.zip"),
    "macos-15-intel": ("macOS-x64.dmg", "macOS-x64-Portable.zip"),
}
RELEASE = Path("desktop/src-tauri/target/release")


def read(*args):
    return subprocess.check_output(args, encoding="utf-8").strip()


def run(*args):
    subprocess.run(args, check=True)


def gh(*args):
    return json.loads(read("gh", *args))


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def version_changes(old, new):
    changes = {}
    for name in ("package.json", "package-lock.json", "src-tauri/tauri.conf.json",
                 "src-tauri/Cargo.toml", "src-tauri/Cargo.lock"):
        path = Path("desktop") / name
        data = path.read_bytes()
        if name.endswith(".json"):
            pattern = rb'(?m)^([ ]*"version": ")([^"]+)(")'
            count = 2 if name == "package-lock.json" else 1
        else:
            pattern = rb'(name = "beatport"\r?\nversion = ")([^"]+)(")'
            count = 1
        matches = list(re.finditer(pattern, data))[:count]
        if len(matches) != count or any(m[2].decode() != old for m in matches):
            raise RuntimeError(f"Unexpected version in {path}")
        changes[path] = re.sub(pattern, lambda m: m[1] + new.encode() + m[3], data, count=count)
    return changes


def build(sha):
    for _ in range(24):
        runs = gh("run", "list", "-w", "packages.yml", "-b", "native-release",
                  "-c", sha, "-L", "1", "--json", "databaseId,status,conclusion")
        if runs:
            break
        time.sleep(5)
    else:
        raise RuntimeError("No matching packages.yml run. Check GitHub Actions and retry.")
    job = runs[0]
    number = str(job["databaseId"])
    print(f"https://github.com/{REPO}/actions/runs/{number}", flush=True)
    if job["status"] == "completed" and job["conclusion"] != "success":
        run("gh", "run", "rerun", number, "--failed")
    if job["conclusion"] != "success":
        run("gh", "run", "watch", number, "--exit-status", "--compact", "--interval", "20")
    result = gh("run", "view", number, "--json", "headSha,conclusion,jobs")
    if (result["headSha"] != sha or result["conclusion"] != "success"
            or len(result["jobs"]) != len(TARGETS)
            or any(j["conclusion"] != "success" for j in result["jobs"])):
        raise RuntimeError("Not all package checks passed for this commit")
    return number


def collect(folder, version, number):
    sums = {}
    for platform, suffixes in TARGETS.items():
        run("gh", "run", "download", number, "-n", f"beatport-{platform}", "-D", folder)
        for suffix in suffixes:
            path = folder / f"BeatPort-{version}-{suffix}"
            if not path.is_file() or not path.stat().st_size:
                raise RuntimeError(f"Missing package {path.name}")
            if path.suffix == ".zip":
                with zipfile.ZipFile(path) as archive:
                    if archive.testzip():
                        raise RuntimeError(f"Damaged archive {path.name}")
                    if platform == "windows-2025":
                        for name in ("BeatPort.exe", "runtime/beatport-worker.exe"):
                            if name not in archive.namelist() or not archive.getinfo(name).file_size:
                                raise RuntimeError(f"Missing {name} in {path.name}")
            sums[path.name] = digest(path)
    if len(list(folder.iterdir())) != len(sums):
        raise RuntimeError("Unexpected files in build artifacts")
    lines = [f"{sums[name]}  {name}\n" for name in sorted(sums, key=str.casefold)]
    (folder / "SHA256SUMS").write_bytes("".join(lines).encode())


def verify(tag, sha, folder, draft):
    release = gh("release", "view", tag, "--json", "assets,isDraft,targetCommitish")
    if release["isDraft"] != draft or release["targetCommitish"] != sha:
        raise RuntimeError(f"Unexpected release state or commit for {tag}")
    expected = {p.name: "sha256:" + digest(p) for p in folder.iterdir()}
    for asset in release["assets"]:
        if asset["state"] != "uploaded" or expected.pop(asset["name"], None) != asset["digest"]:
            raise RuntimeError(f"Unexpected release asset {asset['name']}")
    return [folder / name for name in expected]


def publish(tag, sha, number, folder):
    releases = gh("release", "list", "--json", "tagName,isDraft")
    if not any(r["tagName"] == tag for r in releases):
        url = f"https://github.com/{REPO}"
        notes = (f"[Installation and downloads]({url}/blob/{tag}/README.md) · "
                 f"[Package checks]({url}/actions/runs/{number})\n\n"
                 "Windows builds are unsigned. macOS builds are not notarized.")
        run("gh", "release", "create", tag, "--draft", "--target", sha,
            "--title", f"BeatPort {tag[1:]} — Windows, Linux & macOS",
            "--generate-notes", "--notes", notes)
    missing = verify(tag, sha, folder, True)
    if missing:
        run("gh", "release", "upload", tag, *missing)
    if verify(tag, sha, folder, True):
        raise RuntimeError("Incomplete upload")
    run("gh", "release", "edit", tag, "--draft=false", "--latest")
    if gh("release", "view", "--json", "tagName")["tagName"] != tag:
        raise RuntimeError(f"GitHub has not marked {tag} as Latest")


def install(folder, version):
    release = ROOT / RELEASE
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    (release / "runtime").mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT / "build") as tmp:
        temp = Path(tmp)
        files = {}
        with zipfile.ZipFile(folder / f"BeatPort-{version}-Windows-x64-Portable.zip") as archive:
            for name in ("BeatPort.exe", "runtime/beatport-worker.exe"):
                source = temp / Path(name).name
                source.write_bytes(archive.read(name))
                files[release / name.lower()] = source
        for path in folder.iterdir():
            files[dist / path.name] = path
        saved = {}
        try:
            for dest, source in files.items():
                backup = None
                if dest.exists():
                    if digest(dest) == digest(source):
                        continue
                    backup = temp / f"{dest.name}.bak"
                    shutil.copyfile(dest, backup)
                source.replace(dest)
                saved[dest] = backup
        except OSError:
            for dest, backup in reversed(saved.items()):
                if backup:
                    backup.replace(dest)
                else:
                    dest.unlink()
            raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--sync", action="store_true", help="Only install the latest published release")
    mode.add_argument("--dry-run", action="store_true", help="Show the plan without changing anything")
    args = parser.parse_args()
    os.chdir(ROOT)
    os.environ["GH_REPO"] = REPO
    latest = gh("release", "view", "--json", "tagName,targetCommitish")
    tag, sha = latest["tagName"], latest["targetCommitish"]
    if not re.fullmatch(r"v\d+\.\d+\.\d+", tag):
        raise RuntimeError(f"Unexpected tag {tag}")
    version = tag[1:]
    if not args.sync:
        if read("git", "branch", "--show-current") != "main":
            raise RuntimeError("Run from main")
        origin = read("git", "remote", "get-url", "--push", "origin").removesuffix(".git")
        if origin.lower() not in (f"https://github.com/{REPO}".lower(), f"git@github.com:{REPO}".lower()):
            raise RuntimeError("Unexpected origin")
        sha = read("git", "rev-parse", "HEAD")
        args.sync = sha == latest["targetCommitish"]
        if read("git", "status", "--porcelain"):
            message = "Commit your changes before releasing"
            if not args.dry_run:
                raise RuntimeError(message)
            print(message)
            args.sync = False
    if args.sync:
        print(f"Sync {tag} to dist and {RELEASE}", flush=True)
        if args.dry_run:
            return
    else:
        prefix, patch = version.rsplit(".", 1)
        new = f"{prefix}.{int(patch) + 1}"
        current = json.loads(Path("desktop/package.json").read_bytes())["version"]
        if current not in (version, new):
            raise RuntimeError(f"Expected {version} or {new}, found {current}")
        changes = version_changes(current, new)
        version, tag = new, f"v{new}"
        print(f"Build and publish {tag} from main, then sync local packages", flush=True)
        if args.dry_run:
            return
        if current != new:
            for path, data in changes.items():
                path.write_bytes(data)
            run("git", "commit", "-m", f"Release BeatPort {new}", "--", *changes)
            sha = read("git", "rev-parse", "HEAD")
        run("git", "push", "--atomic", "origin", f"{sha}:refs/heads/main",
            f"{sha}:refs/heads/native-release")
        number = build(sha)
    (ROOT / "build").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT / "build") as tmp:
        folder = Path(tmp)
        if args.sync:
            run("gh", "release", "download", tag, "-D", folder)
        else:
            collect(folder, version, number)
            publish(tag, sha, number, folder)
        expected = {f"BeatPort-{version}-{s}" for pair in TARGETS.values() for s in pair}
        if ({p.name for p in folder.iterdir()} != expected | {"SHA256SUMS"}
                or verify(tag, sha, folder, False)):
            raise RuntimeError("Published packages do not match")
        try:
            install(folder, version)
        except PermissionError as exc:
            raise RuntimeError("Close BeatPort and run python scripts/release.py --sync") from exc
    print(f"https://github.com/{REPO}/releases/tag/{tag}")
    print(ROOT / RELEASE / "beatport.exe")


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, subprocess.CalledProcessError, zipfile.BadZipFile) as exc:
        raise SystemExit(f"Release stopped: {exc}") from exc
