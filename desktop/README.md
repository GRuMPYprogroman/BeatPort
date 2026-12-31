# Building BeatPort for Windows x64

For the prebuilt app, see the [main README](../README.md).

## Development

Install Node.js 22.12+ with npm (the packaged build uses Node.js 24), stable Rust targeting x86_64-pc-windows-msvc, Visual Studio Build Tools with **Desktop development with C++**, the Windows SDK and WebView2 Runtime. Transfers also need the [WSL setup](../README.md#requirements).

From this directory in PowerShell, run

```powershell
npm ci
npm run tauri dev
```

Use `npm run dev` for a Vite preview. File dialogs, discovery, catalog requests, transfer history and transfers require Tauri.

## Release

Close BeatPort before replacing the executable. If the logo changes, regenerate the app icons with `npm run tauri icon -- src/logo.png` before building.

```powershell
npm run tauri build -- --no-bundle
cargo test --locked --manifest-path src-tauri/Cargo.toml
Copy-Item .\src-tauri\target\release\beatport.exe ..\BeatPort.exe
```

The build runs TypeScript checks and bundles the frontend with Vite. Keep `transfer.py`, `install.py` and `orzip` beside the executable. Refresh [SHA256SUMS](../SHA256SUMS) when replacing packaged files.

## Project layout

- [Frontend](src) uses React, TypeScript, Tailwind CSS, Radix UI, lucide-react and local Manrope fonts. Button, input, dialog and progress components are adapted from [shadcn/ui](shadcn-LICENSE.md).
- [Locale provider](src/locale.tsx) stores the selected language in WebView2 local storage. Keep [UI strings](src/strings.ts) paired and update [worker message translations](src/messages.ts) when changing native messages. File kinds and transfer phases retain their original values across languages.
- [Tauri backend](src-tauri/src) handles native dialogs, catalog downloads, network checks and history. See [Cargo.lock](src-tauri/Cargo.lock) and [package-lock.json](package-lock.json) for exact dependency versions.
- [transfer.py](../transfer.py) runs through WSL, emits newline-delimited JSON on stdout and reads cancellation requests on stdin. [install.py](../install.py) provides shared import logic and the standalone command-line workflow.

## Rebuilding orzip

The repository includes a Linux x86-64 binary. To rebuild with GCC, G++, C++17 and system OpenSSL 3, run these commands from the repository root in Ubuntu 24.04 x86-64.

```bash
sudo apt update
sudo apt install build-essential libssl-dev
make -C src -j2
cp src/orzip ./orzip
```

See [source origins and licenses](../src/SOURCE_ORIGIN.md).
