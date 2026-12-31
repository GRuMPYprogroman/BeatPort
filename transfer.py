# SPDX-License-Identifier: GPL-3.0-only
import contextlib
import hashlib
import ipaddress
import json
import os
import threading
import sys
import tempfile
import time
import uuid
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import install as core


def emit(**data):
    print(json.dumps(data), file=sys.__stdout__, flush=True)


class Duplicate(Exception):
    pass


cancelled = threading.Event()


def watch_parent():
    os.read(sys.stdin.fileno(), 1)
    cancelled.set()


class Meter:
    def __init__(self):
        self.done = self.last = self.total = 0
        self.locked = False
        self.rate = self.sample = 0
        self.stage = None

    def remember(self, path):
        self.stage = path

    def cleanup(self, ip, tmp):
        if not self.stage or self.locked:
            return
        with core.connect(ip) as f:
            if self.stage.endswith(".part"):
                f.delete(self.stage)
                return
            f.cwd(self.stage)
            folder = tmp / core.SONGS[1:]
            for path in sorted(folder.rglob("*"), reverse=True):
                name = path.relative_to(folder).as_posix()
                with contextlib.suppress(*core.ftplib.all_errors):
                    (f.rmd if path.is_dir() else f.delete)(name)
            f.cwd(core.SONGS)
            f.rmd(self.stage)

    def check_cancel(self):
        if not self.locked and cancelled.is_set():
            raise InterruptedError("Отменено")

    def __call__(self, phase, count=0):
        self.check_cancel()
        self.locked |= phase == "Публикация"
        self.done += count
        now = time.monotonic()
        if not count or now - self.last >= .15 or self.done == self.total:
            if count:
                instant = (self.done - self.sample) / max(.001, now - self.last)
                self.rate = .55 * self.rate + .45 * instant if self.rate else instant
                self.sample = self.done
            rate = self.rate
            emit(phase=phase, percent=min(99, self.done * 100 / max(1, self.total)),
                 speed=rate / 1e6, eta=(self.total-self.done)/rate if rate else None)
            self.last = now

    def begin(self, size):
        self.total = 2 * size
        self("Отправка")


def model(ip, path, repeat, meter):
    ext = path.suffix.lower()
    kind = core.CATEGORIES[ext]
    if ext == ".json":
        obj = json.loads(path.read_text(encoding="utf-8-sig"))
        modules = obj.get("Modules") if isinstance(obj, dict) else None
        core.check(isinstance(modules, list) and modules, "Нужен JSON с модулями ReeSabers.")
    name = core.model_stem(path.stem) + ext
    with core.connect(ip) as f:
        plan = core.plan_models(f, {kind: [(path, name)]})
        if plan:
            meter.begin(path.stat().st_size)
            core.publish_models(f, plan)
            return
        if not repeat and name in core.names(f):
            raise Duplicate()
        core.check(repeat and name in core.names(f), "Имя занято на PS4. Переименуйте файл.")
        resend(f, core.MODELS + "/" + kind, [(path, name)], meter)


def resend(f, directory, files, meter, index=None):
    meter("Сверка с PS4")
    for path, name in files:
        digest = hashlib.sha256()
        def verify(chunk):
            meter.check_cancel()
            digest.update(chunk)
        f.retrbinary("RETR " + name, verify, 65536)
        with path.open("rb") as src:
            expected = hashlib.file_digest(src, "sha256").digest()
        core.check(digest.digest() == expected, "На PS4 другое содержимое. Замена отменена: " + name)
    meter.begin(sum(p.stat().st_size for p, _ in files))
    for path, name in files:
        stage = "orb-" + uuid.uuid4().hex + ".part"
        meter.remember(directory + "/" + stage)
        core.put(f, path, stage)
        if index is not None:
            core.check(core.read_index(f) == index, "Индекс изменился. Передача остановлена.")
        meter.check_cancel()
        f.rename(stage, name)
        meter.stage = None


def song(ip, path, tmp, meter, repeat):
    with core.connect(ip) as f:
        remote, old, mask = core.read_songs(f)
    meter("Конвертация")
    folder = core.convert(tmp, [path], old, mask, remote)
    if not folder:
        if not repeat:
            raise Duplicate()
        fresh = tmp / "repeat"
        fresh.mkdir()
        payload = core.convert(fresh, [path], None, mask, set())
        song_id = core.tool(fresh)
        core.check(song_id in core.tool(tmp).splitlines(), "Не удалось подтвердить ID карты.")
        files = [(p, p.relative_to(payload).as_posix()) for p in payload.rglob("*")
                 if p.is_file() and p.name != core.INDEX]
        with core.connect(ip) as f:
            f.cwd(core.SONGS)
            core.check(core.read_index(f) == old, "Индекс изменился.")
            resend(f, core.SONGS, files, meter, old)
        return
    core.backup_index(folder, old, datetime.now().strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:8])
    with core.connect(ip) as f:
        f.cwd(core.HOME)
        if "songs" not in core.names(f):
            core.check(not remote and old is None, "Папка songs исчезла.")
            f.mkd("songs")
        f.cwd(core.SONGS)
        meter.begin(sum(p.stat().st_size for p in folder.rglob("*") if p.is_file()))
        core.publish(f, folder, remote, old)


def run(ip, source, digest, repeat):
    addr = ipaddress.IPv4Address(ip)
    core.check(any(addr in ipaddress.ip_network(n) for n in
                   ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")), "Нужен локальный IP")
    path = Path(source)
    meter = core.transfer_event = Meter()
    core.staging_path = meter.remember
    meter("Подготовка")
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        (tmp/"input").mkdir()
        copy = tmp/"input"/path.name
        sha = hashlib.sha256()
        with path.open("rb") as src, copy.open("wb") as dst:
            while chunk := src.read(1048576):
                meter.check_cancel()
                sha.update(chunk)
                dst.write(chunk)
                core.check(dst.tell() <= 400000000, "Слишком большой файл.")
        core.check(sha.hexdigest() == digest, "Файл изменился. Добавьте заново.")
        meter("Подключение")
        try:
            if copy.suffix.lower() == ".zip":
                song(ip, copy, tmp, meter, repeat == "yes")
            else:
                model(ip, copy, repeat == "yes", meter)
        except InterruptedError:
            with contextlib.suppress(*core.ftplib.all_errors):
                meter.cleanup(ip, tmp)
            raise


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    if sys.argv[1:] == ["--cli"]:
        core.main()
        sys.exit()
    threading.Thread(target=watch_parent, daemon=True).start()
    try:
        with contextlib.redirect_stdout(sys.stderr):
            run(*sys.argv[1:])
        emit(ok=True)
    except Duplicate:
        emit(duplicate=True)
    except InterruptedError:
        emit(cancelled=True)
    except Exception as error:
        emit(error=core.show(str(error))[:600] or "Ошибка импорта")
