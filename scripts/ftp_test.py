"""Exercise the packaged worker against an FTP fixture on a host-only adapter."""
import hashlib
import ipaddress
import json
import logging
import os
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from pyftpdlib.authorizers import DummyAuthorizer
from pyftpdlib.filesystems import AbstractedFS
from pyftpdlib.handlers import FTPHandler
from pyftpdlib.servers import FTPServer

ip = sys.argv[1]
assert ipaddress.IPv4Address(ip).is_private
worker = Path("desktop/src-tauri/runtime/beatport-worker" + (".exe" if os.name == "nt" else "")).resolve()
logging.disable(logging.INFO)


class ReplaceFS(AbstractedFS):
    def rename(self, src, dst):
        os.replace(src, dst)


class LocalOnly(FTPHandler):
    abstracted_fs = ReplaceFS
    corrupt_info = False

    def on_file_received(self, file):
        path = Path(file)
        if self.corrupt_info and path.suffix == ".part" and path.read_bytes().startswith(b'{"author"'):
            path.write_bytes(b"damaged")

    def on_connect(self):
        if self.remote_ip != ip:
            self.close()


def send(path, expected="ok", repeat=False, digest=None):
    cmd = [worker, ip, path, digest or hashlib.sha256(path.read_bytes()).hexdigest(), "yes" if repeat else "no"]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          env=dict(os.environ, BEATPORT_DATA=str(base / "data"))) as p:
        lines = []
        for line in p.stdout:
            lines.append(json.loads(line))
            if expected == "cancelled" and len(lines) == 1:
                p.stdin.write(b"x\n")
                p.stdin.flush()
        assert p.wait(timeout=30) == 0 and lines and lines[-1].get(expected), lines[-3:]
        print(path.name, lines[-1])
        return lines[-1]


with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp) / "Проверка передачи"
    home = base / "remote/data/orbeats"
    (home / "mods").mkdir(parents=True)
    (home / "mods/songcore.prx").touch()
    auth = DummyAuthorizer()
    auth.add_anonymous(str(base / "remote"), perm="elradfmw")
    LocalOnly.authorizer = auth
    with FTPServer((ip, 2121), LocalOnly) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        path = base / "Модель с пробелами.json"
        path.write_bytes(b'{"Modules":[{"ModuleId":"reezonate.simple-trail","Config":{}}]}')
        LocalOnly.corrupt_info = True
        assert "Проверка передачи" in send(path, "error")["error"]
        assert not list((home / "models/sabers").iterdir())
        LocalOnly.corrupt_info = False
        send(path)
        remote = home / "models/sabers" / path.name
        assert remote.read_bytes() == path.read_bytes()
        bsm = remote.with_suffix(".bsm")
        info = remote.with_suffix(".info")
        assert bsm.read_bytes().startswith(b"BSM2")
        assert json.loads(info.read_bytes())["name"] == path.stem
        converted = bsm.read_bytes()
        bsm.unlink()
        info.unlink()
        send(path)
        assert bsm.read_bytes() == converted and info.exists()
        bsm.write_bytes(b"other")
        assert "другое содержимое" in send(path, "error", True)["error"]
        assert bsm.read_bytes() == b"other"
        bsm.write_bytes(converted)
        send(path, "duplicate")
        send(path, repeat=True)
        remote.write_bytes(b"changed")
        assert "другое содержимое" in send(path, "error", True)["error"]
        assert remote.read_bytes() == b"changed"
        assert "изменился" in send(path, "error", digest="0" * 64)["error"]
        path = base / "cancel.avatar"
        path.write_bytes(b"x" * 25000000)
        send(path, "cancelled")
        assert not list(home.rglob("*.part")) and not list(home.rglob("cancel.avatar"))
        for ext in ["whacker", "reesaber", "json", "plat", "avatar", "vrm", "bloq", "cyoob"]:
            path = base / f"model-{ext}.{ext}"
            path.write_bytes(b'{"Modules":[{}]}')
            send(path, "error")
            assert not list(home.rglob(path.stem + ".*"))
        assert not list(home.rglob("*.part"))
        if len(sys.argv) > 2:
            path = Path(sys.argv[2]).resolve()
            send(path)
            index = (home / "songs/library.bin").read_bytes()
            assert next(base.rglob("library.after.bin")).read_bytes() == index
            send(path, "duplicate")
            send(path, repeat=True)
            assert index == (home / "songs/library.bin").read_bytes()
            if len(sys.argv) > 3:
                ref = Path(sys.argv[3])
                for file in ref.rglob("*"):
                    if file.is_file():
                        assert file.read_bytes() == (home / "songs" / file.relative_to(ref)).read_bytes()
