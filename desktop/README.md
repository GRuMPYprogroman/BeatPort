# Building BeatPort

## Publish and update local builds

Close BeatPort, commit the changes you want to ship on `main`, and run this from the repository root with Python 3.11+, Git and an authenticated GitHub CLI with write access.

~~~powershell
python scripts/release.py
~~~

The script increments the patch version, commits the version files and pushes `main` and `native-release` together. It waits for the four GitHub Actions jobs, verifies all eight packages and their SHA-256 digests, then publishes the draft as Latest. It copies the downloads to `dist` and installs the Windows executable and worker from the same Portable ZIP into `desktop/src-tauri/target/release`. Older versioned downloads remain in `dist`.

Run the same command again after a network interruption. It reuses the version commit and skips matching draft assets. If the current commit is already published, it only refreshes local files.

- `python scripts/release.py --dry-run` previews the plan without writing files or publishing.
- `python scripts/release.py --sync` installs the latest published packages without committing or pushing. This replaces local builds even if your checkout has newer changes.

## Manual builds

Build on the target OS and architecture. Use Node.js 24, Python 3.12 in a virtual environment and current stable Rust (1.89 or newer). See the [package workflow](../.github/workflows/packages.yml) for exact commands.

- Windows x64 needs Visual Studio C++ Build Tools, the Windows SDK, WebView2 and the matching Visual Studio LLVM bin directory on PATH.
- Ubuntu 24.04 needs GCC/G++, libssl-dev, WebKitGTK 4.1 development files and the packaging dependencies listed in CI.
- macOS needs Xcode Command Line Tools and Apple Clang. Use an arm64 or x64 Python matching the Rust target.

From the repository root run

~~~sh
python -m pip install pyinstaller==6.22.3
python scripts/build.py
python scripts/smoke.py
cd desktop
npm ci
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri dev
~~~

For a release replace the last command with one of the following.

| Host | Command |
| --- | --- |
| Windows | npm run tauri build -- --bundles nsis |
| Linux | npm run tauri build -- --bundles deb,appimage |
| macOS | npm run tauri build -- --bundles app,dmg |

Return to the repository root and run **python scripts/package.py**. Output goes to **dist**. The workflow tests the worker extracted from each format. The silent ZIP fixture contains a synthetic one-note map, a solid cover and four seconds of silence. Its expected hashes come from the original Linux converter.

For an optional FTP integration test install pyftpdlib 2.2.0 and run **python scripts/ftp_test.py HOST_ONLY_IP scripts/silent.zip**. Use an isolated host-only adapter with TCP 2121 free. The fixture accepts connections only from its own address and uses temporary files. It does not need a console.

## Project layout

- [Frontend](src) uses React, TypeScript, Tailwind CSS, Radix UI, lucide-react and local Manrope fonts. Button, input, dialog and progress components are adapted from [shadcn/ui](shadcn-LICENSE.md).
- [Locale provider](src/locale.tsx) stores the selected language in webview local storage. Keep [UI strings](src/strings.ts) paired and update [worker message translations](src/messages.ts) when changing native messages. File kinds and transfer phases retain their original values across languages.
- [Tauri backend](src-tauri/src) handles native dialogs, catalog downloads, network checks and history. See [Cargo.lock](src-tauri/Cargo.lock) and [package-lock.json](package-lock.json) for exact dependency versions.
- [transfer.py](../transfer.py) runs as a native PyInstaller executable, emits newline-delimited JSON on stdout and reads cancellation requests on stdin. [install.py](../install.py) provides shared import logic and the standalone command-line workflow.

See [source origins and licenses](../src/SOURCE_ORIGIN.md).
