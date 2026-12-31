import json
import os
import subprocess
import tempfile
from pathlib import Path

worker = Path("desktop/src-tauri/runtime/beatport-worker" + (".exe" if os.name == "nt" else "")).resolve()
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
