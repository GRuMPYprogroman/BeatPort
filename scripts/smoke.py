import hashlib
import shutil
import sys
import json
import os
import subprocess
import tempfile
from pathlib import Path

worker = Path("desktop/src-tauri/runtime/beatport-worker" + (".exe" if os.name == "nt" else "")).resolve()
if len(sys.argv) > 1:
    worker = Path(sys.argv[1]).resolve(strict=True)
with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    sample = base / "тест карты.zip"
    sample.write_bytes(b"invalid" * 1000000)
    for address, expected in [("127.0.0.1", "error"), ("192.168.0.1", "cancelled")]:
        result = subprocess.run([worker, address, sample, "0" * 64, "no"],
                                input=b"x", capture_output=True, timeout=30, check=True)
        assert json.loads(result.stdout.splitlines()[-1])[expected], result
    (base / "maps").mkdir()
    sample.rename(base / "maps" / sample.name)
    result = subprocess.run([worker, "--cli"], cwd=base, input=b"\n", capture_output=True, timeout=30)
    assert result.returncode and b"zip" in result.stderr.lower(), result
    shutil.copyfile("scripts/silent.zip", base / "maps" / sample.name)
    result = subprocess.run([worker, "--cli"], cwd=base, input=b"\n", capture_output=True, timeout=30)
    assert result.returncode == 0, result
    files = sorted(f for f in (base / "local").rglob("*") if f.is_file())
    assert len(files) == 6, files
    hashes = {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in files}
    print(worker, hashes)
    assert hashes == json.loads(Path("scripts/silent.json").read_text()), hashes

    preset = base / "sabers" / "Проверка.json"
    preset.parent.mkdir()
    preset.write_bytes(b'{"Modules":[{"ModuleId":"reezonate.simple-trail","Config":{}}]}')
    result = subprocess.run([worker, "--cli"], cwd=base, input=b"2\n\n", capture_output=True, timeout=30)
    assert result.returncode == 0, result
    model = next((base / "local").rglob("*.bsm"))
    assert model.read_bytes().startswith(b"BSM2")
    assert model.with_suffix(".json").read_bytes() == preset.read_bytes()
    assert json.loads(model.with_suffix(".info").read_bytes())["name"] == preset.stem
