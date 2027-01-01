<div align="center">
  <img src="desktop/src-tauri/icons/128x128.png" width="92" alt="">
  <h1>BeatPort</h1>
  <p><strong>Send custom Beat Saber maps and models from Windows, Linux or macOS to PS4</strong></p>
  <p><a href="https://github.com/GRuMPYprogroman/BeatPort/releases/latest"><strong>Download BeatPort</strong></a> · <a href="#requirements">Requirements</a> · <a href="#supported-files">File formats</a> · <a href="desktop/README.md">Build from source</a></p>
</div>

BeatPort prepares maps on your PC, transfers files over GoldHEN FTP and reads them back to verify their SHA-256 hashes. Queue your own files offline or browse the built-in catalog with an internet connection.

![BeatPort in English showing the PS4 connection controls, drop area and transfer queue](docs/transfer.png)

## Download

Choose an asset from [GitHub Releases](https://github.com/GRuMPYprogroman/BeatPort/releases/latest). Each package includes the native map and model converter and a self-contained Python worker. No WSL, system Python, Node.js or Rust setup is needed.

| Platform | Install | Run without installation |
| --- | --- | --- |
| Windows x64 | Run the **Setup.exe** for your user account | Extract **Windows-x64-Portable.zip** to a writable folder and open **BeatPort.exe** |
| Linux x64 | Install the **.deb** on Ubuntu 24.04 | Make the **.AppImage** executable with `chmod +x BeatPort-*.AppImage` and run it |
| macOS Apple Silicon | Open the **arm64.dmg** and drag BeatPort to Applications | Extract **arm64-Portable.zip** and open BeatPort.app |
| macOS Intel | Use the **x64.dmg** | Extract **x64-Portable.zip** and open BeatPort.app |

Windows builds have no publisher signature. macOS builds have no Developer ID signature or notarization. SmartScreen or Gatekeeper may block first launch. Verify the download against **SHA256SUMS** in the release. Source archives are for developers.

## First transfer

1. Install or extract your package as described above. Check the [requirements](#requirements) before sending files.
2. Close Beat Saber and OrBeats Manager on your PS4. Enable **FTP Server** in GoldHEN. Keep both apps closed until the transfer finishes.
3. Launch **BeatPort**. The first launch is in Russian. Click the **UK flag** just left of **?** for English. The flag shows the language you can switch to. BeatPort remembers your choice.
4. In **Transfer**, click **Find PS4** or enter the console’s private IPv4 address without a port. Check it against **Settings → Network → View Connection Status** on the PS4. A green dot means the FTP server responded. The number beside it is the response time.
5. Drop files into the window, click **Choose files** or [add items from the catalog](#catalog-and-history). Review the queue and click **Send to PS4**. Wait for **Sent and verified**, then turn off FTP.

**Maps** appear in **Beat Saber → Solo** under custom songs. BeatPort converts **models** on your computer and verifies the original, metadata and converted file over FTP. Choose them directly in **Beat Saber → Mods → Custom Models**.

## Requirements

| Component | Target setup |
| --- | --- |
| Windows | Windows 11 x64 with Microsoft Edge WebView2 Runtime |
| Linux | Ubuntu 24.04 x64 with WebKitGTK 4.1 and OpenSSL 3. AppImage may need libfuse2t64 |
| macOS | Use the build matching your Mac’s processor |
| PS4 | GoldHEN FTP on port 2121, Beat Saber CUSA12878 version 02.04 and OrBeats 0.24.0 |
| OrBeats mods | SongCore for maps, Custom Models and Mod Settings for models |
| Network | PC and console on the same trusted local network. Keep port 2121 off the public internet. |

The game, mods, music and models are separate.

## Where files are stored

Downloads, index backups, history and the last console IP share a data directory.

- Windows installed — %APPDATA%\local.orbeats.desktop
- Windows portable — the **data** folder beside BeatPort.exe. Keep **portable.txt** in place.
- Linux — ~/.local/share/local.orbeats.desktop or the equivalent under XDG_DATA_HOME
- macOS — ~/Library/Application Support/local.orbeats.desktop

Linux and macOS portable builds run without installation and use the same user data as installed builds. The system webview stores language and catalog associations separately. History records absolute paths. Keep older download folders in place or re-add moved files. Preserve your old backups when upgrading.

## Catalog and history

Choose a category, search or filter the results, then click **Download & queue**. Click **Go to transfer** to review your selection. Downloads stay in the category folders in the data directory. Follow each creator’s terms.

![BeatMods saber results in BeatPort with search, sorting, status filters and download buttons](docs/catalog.png)

- **BeatSaver** supplies map ZIPs. **BeatMods** supplies sabers, notes, platforms and avatars. **BeatLeader** supplies ReeSabers presets.
- **VRoid Hub** opens in a separate window. Choose a downloadable model, sign in if required and accept the creator’s terms. BeatPort saves the VRM in `characters` and queues it.
- **New** filters the current page for maps and ReeSabers. **On PC** and **Installed** search saved entries in the selected category. **Installed** means the file hash appears in successful transfers to the selected IP. BeatPort cannot detect later deletions or confirm conversion for older transfers.
- **History** supports searches by file name and IP. **Add to queue** reads the original file again. If prompted to resend, BeatPort checks existing content before replacing it. Different content stops the repeat transfer. Maps already indexed stay listed once.

## Supported files

| Content | Extensions | Desktop limit per file | Folder for START.cmd |
| --- | --- | ---: | --- |
| Map | `.zip` | 100 MB | `maps` |
| Sabers | `.saber`, `.whacker` | 400 MB | `sabers` |
| ReeSabers presets | `.reesaber`, `.json` | 400 MB | `sabers` |
| Notes | `.bloq`, `.cyoob` | 400 MB | `notes` |
| Platforms | `.plat` | 400 MB | `stages` |
| Avatars | `.avatar`, `.vrm` | 400 MB | `characters` |

Keep **one map per ZIP** with `Info.dat`, difficulty files, cover art and Ogg Vorbis audio. One enclosing folder is supported. MP3, playlists and multi-map packs are unsupported. Linked platforms are skipped.

Extract models from ordinary ZIP archives. Leave `.whacker`, `.cyoob` and `.reesaber` files intact. JSON presets need a non-empty `Modules` array. The importer shortens model names to 60 UTF-8 bytes before the extension and allows up to 500 names per category. Conversion can omit unsupported effects or animations. If a model cannot be converted, BeatPort reports an error before uploading it. To finish an older transfer, queue the same original in the desktop app. BeatPort checks the existing files and adds the missing ones.

## Troubleshooting and recovery

> [!IMPORTANT]
> Before a large import, back up the entire `/data/orbeats/songs` folder. BeatPort’s `backups` folder contains indexes and a file list only. Keep a single import running at a time.

| Symptom | What to check |
| --- | --- |
| Window won’t open | Check platform requirements and extract the whole archive. |
| No PS4 found | Discovery checks the primary connection’s /24 subnet. Try the IP manually, check FTP and check guest network isolation or VPN routing. |
| Import won’t start | Reinstall or extract the full package. Check that the transfer worker can run and the data directory is writable. |
| Model name in use | Check the category for case-insensitive matches including `.bsm`, `.info` and `.png`. Give a different variant a unique name. |
| Cancellation takes time | Wait for conversion or an FTP response. Cancellation is disabled during final publication. |
| Connection lost | Keep the game closed. Save the error and follow the [recovery steps](README.txt) before changing any console files. |

On PS4, maps go to `/data/orbeats/songs` and models to `/data/orbeats/models`.

### Try a local build without a PS4

In the Windows portable package, place files directly in the folders above and launch **START.cmd**. The command-line prompts are in Russian. Press Enter at the IP prompt to build in `local`. This creates a fresh library. Never copy it over your existing PS4 library. See the [offline guide](README.txt) for the full workflow.

## Source and licenses

[Build instructions](desktop/README.md) · [React UI](desktop/src) · [Tauri backend](desktop/src-tauri/src) · [Transfer worker](transfer.py) · [Release checksums](https://github.com/GRuMPYprogroman/BeatPort/releases/latest)

BeatPort is an independent project distributed under [GPL-3.0-only](src/LICENSE). The bundled `orzip` converter uses code from [OrBeats 0.24.0](https://github.com/Wkrotik/OrBeats/tree/978b4163bcfd8ba6fd6d610774205a603468e461). See the [converter sources](src), [attribution notes](src/SOURCE_ORIGIN.md) and [shadcn/ui license](desktop/shadcn-LICENSE.md).
