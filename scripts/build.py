import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

root = Path(__file__).resolve().parents[1]
os.chdir(root / "src")
build = root / "build"
build.mkdir(exist_ok=True)
windows = sys.platform == "win32"
mac = sys.platform == "darwin"
exe = build / ("orzip.exe" if windows else "orzip")
flags = ["-O2", "-DORBEATS_OFFLINE", "-ffunction-sections", "-fdata-sections", "-ffp-contract=off",
         "-Iapp/core", "-Iplugin", "-Iapp/third_party", "-DMINIZ_NO_STDIO", "-DMINIZ_NO_TIME",
         "-DMINIZ_NO_ZLIB_COMPATIBLE_NAMES", '-DAPP_VERSION="0.24.0"']
if windows:
    flags += ["-D_USE_MATH_DEFINES", "-D_WIN32_WINNT=0x0A00", "-fms-runtime-lib=static"]

def compile_file(path):
    obj = build / (path.name + ".o")
    cpp = path.suffix == ".cpp"
    cc = ("clang" if windows or mac else "g") + "++" if cpp else ("clang" if windows or mac else "gcc")
    args = ["-std=c++17"] if cpp else []
    if cpp:
        for header in ("cstring", "cstdint", "limits", "algorithm", "cmath"):
            args += ["-include", header]
    subprocess.run([cc, *flags, *args, "-c", path, "-o", obj], check=True)
    return obj

sources = [p for p in Path("app/core").glob("*.cpp") if p.name != "clock.cpp"]
sources.extend(Path("app/third_party/meshoptimizer").glob("*.cpp"))
sources.extend(map(Path, ["app/host/platform_host.cpp", "local.cpp", "app/third_party/build.c", "app/third_party/miniz.c"]))
with ThreadPoolExecutor(max_workers=4) as pool:
    objects = list(pool.map(compile_file, sources))
link = (["-fms-runtime-lib=static", "-lbcrypt", "-Wl,/OPT:REF,/STACK:8388608"] if windows else
        ["-Wl,-dead_strip"] if mac else ["-Wl,--gc-sections", "-lcrypto", "-pthread"])
subprocess.run(["clang++" if mac or windows else "g++", *objects, *link, "-o", exe], check=True)

os.chdir(root)
runtime = root / "desktop/src-tauri/runtime"
subprocess.run([sys.executable, "-m", "PyInstaller", "--clean", "--noconfirm", "--onefile",
                "--name", "beatport-worker", "--add-binary", f"{exe}{os.pathsep}.",
                "--distpath", runtime, "--specpath", build, "--workpath", build / "worker",
                "transfer.py"], check=True)
