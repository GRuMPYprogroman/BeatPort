import json
import platform
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

tauri = Path("desktop/src-tauri")
version = json.loads((tauri / "tauri.conf.json").read_text())["version"]
release = tauri / "target/release"
bundle = release / "bundle"
out = Path("dist")
out.mkdir(exist_ok=True)
prefix = f"BeatPort-{version}-"

def copy(pattern, suffix):
    source, = bundle.glob(pattern)
    shutil.copyfile(source, out / (prefix + suffix))

if sys.platform == "win32":
    copy("nsis/*.exe", "Windows-x64-Setup.exe")
    with zipfile.ZipFile(out / (prefix + "Windows-x64-Portable.zip"), "w", zipfile.ZIP_DEFLATED) as z:
        z.write(release / "beatport.exe", "BeatPort.exe")
        z.write(tauri / "runtime/beatport-worker.exe", "runtime/beatport-worker.exe")
        z.writestr("portable.txt", "Keep this file beside BeatPort.exe to use the data folder.")
        for path in ["START.cmd", "README.txt", "README.md", "src/LICENSE", "src/SOURCE_ORIGIN.md", "desktop/shadcn-LICENSE.md"]:
            z.write(path)
        for directory in ["maps", "sabers", "characters", "stages", "notes"]:
            z.mkdir(directory)
elif sys.platform == "darwin":
    arch = "arm64" if platform.machine() == "arm64" else "x64"
    prefix += "macOS-" + arch
    copy("dmg/*.dmg", ".dmg")
    app = bundle / "macos/BeatPort.app"
    subprocess.run(["ditto", "-c", "-k", "--keepParent", app, out / (prefix + "-Portable.zip")], check=True)
else:
    copy("deb/*.deb", "Linux-x64.deb")
    copy("appimage/*.AppImage", "Linux-x64-Portable.AppImage")
