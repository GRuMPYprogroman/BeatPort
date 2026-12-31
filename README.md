<div align="center">
  <img src="desktop/src-tauri/icons/128x128.png" width="92" alt="">
  <h1>BeatPort</h1>
  <p><strong>Send custom Beat Saber maps and models from Windows to PS4</strong></p>
  <p><a href="https://github.com/GRuMPYprogroman/BeatPort/archive/refs/heads/main.zip"><strong>Download for Windows x64</strong></a> · <a href="#requirements">Requirements</a> · <a href="#supported-files">File formats</a> · <a href="desktop/README.md">Build from source</a></p>
</div>

BeatPort prepares maps on your PC, transfers files over GoldHEN FTP and reads them back to verify their SHA-256 hashes. Queue your own files offline or browse the built-in catalog with an internet connection.

![BeatPort in English showing the PS4 connection controls, drop area and transfer queue](docs/transfer.png)

## First transfer

1. Extract the **entire ZIP** to a writable folder such as `C:\BeatPort`. Keep `BeatPort.exe`, `transfer.py`, `install.py` and `orzip` together. Check the [requirements](#requirements) before sending files.
2. Close Beat Saber and OrBeats Manager on your PS4. Enable **FTP Server** in GoldHEN. Keep both apps closed until the transfer finishes.
3. Launch **BeatPort.exe**. The first launch is in Russian. Click the **UK flag** just left of **?** for English. The flag shows the language you can switch to. BeatPort remembers your choice.
4. In **Transfer**, click **Find PS4** or enter the console’s private IPv4 address without a port. Check it against **Settings → Network → View Connection Status** on the PS4. A green dot means the FTP server responded. The number beside it is the response time.
5. Drop files into the window, click **Choose files** or [add items from the catalog](#catalog-and-history). Review the queue and click **Send to PS4**. Wait for **Sent and verified**, then turn off FTP.

**Maps** appear in **Beat Saber → Solo** under custom songs. For **models**, open **OrBeats → Models → category → Installed → model → Convert for the PS4**. Repeat for each model, close OrBeats and select it in **Beat Saber → Mods → Custom Models**.

## Requirements

| Component | Target setup |
| --- | --- |
| PC | Windows 11 x64 with Microsoft Edge WebView2 Runtime |
| Transfer tools | WSL 2 with Ubuntu 24.04 x86-64 registered as `Ubuntu`, Python 3, `wslpath`, glibc and OpenSSL 3 (`libcrypto.so.3`) |
| PS4 | GoldHEN FTP on port 2121, Beat Saber CUSA12878 version 02.04 and OrBeats 0.24.0 |
| OrBeats mods | SongCore for maps, Custom Models and Mod Settings for models |
| Network | PC and console on the same trusted local network. Keep port 2121 off the public internet. |

The download includes the Linux converter. You can run the app without installing Node.js, Rust or Windows Python. The game, mods, music and models are separate.

<details>
<summary><strong>Set up and check WSL</strong></summary>

Run `wsl -l -v` in PowerShell. If you need a new distribution, use an elevated PowerShell window and a WSL version that supports `--name`.

```powershell
wsl --install -d Ubuntu-24.04 --name Ubuntu
```

Restart if prompted, complete Ubuntu’s first launch and run these checks from the extracted BeatPort folder. Adjust the example path if needed.

```powershell
wsl -l -v
wsl -d Ubuntu --exec python3 --version
wsl -d Ubuntu --exec wslpath -u "C:\BeatPort"
wsl -d Ubuntu --exec ldd ./orzip
```

All libraries should resolve. If Python or OpenSSL is missing, run `sudo apt update && sudo apt install python3 libssl3t64` inside Ubuntu 24.04. The scripts use the Python standard library.

The desktop app calls `Ubuntu` by name. If your distribution is called `Ubuntu-24.04`, you can use the command-line launcher by changing `-d Ubuntu` to `-d Ubuntu-24.04` in `START.cmd`. That edit only affects the launcher.

</details>

## Catalog and history

Choose a category, search or filter the results, then click **Download & queue**. Click **Go to transfer** to review your selection. Downloads stay in the category folders next to BeatPort. Follow each creator’s terms.

![BeatMods saber results in BeatPort with search, sorting, status filters and download buttons](docs/catalog.png)

- **BeatSaver** supplies map ZIPs. **BeatMods** supplies sabers, notes, platforms and avatars. **BeatLeader** supplies ReeSabers presets.
- **VRoid Hub** opens in a separate window. Choose a downloadable model, sign in if required and accept the creator’s terms. BeatPort saves the VRM in `characters` and queues it.
- **New** filters the current page for maps and ReeSabers. **On PC** and **Installed** search saved entries in the selected category. **Installed** means the file hash appears in successful transfers to the selected IP. BeatPort cannot detect later deletions or confirm model conversion.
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

Extract models from ordinary ZIP archives. Leave `.whacker`, `.cyoob` and `.reesaber` files intact. JSON presets need a non-empty `Modules` array. The importer shortens model names to 60 UTF-8 bytes before the extension and allows up to 500 names per category. Final compatibility depends on conversion on the PS4.

## Troubleshooting and recovery

> [!IMPORTANT]
> Before a large import, back up the entire `/data/orbeats/songs` folder. BeatPort’s `backups` folder contains indexes and a file list only. Keep a single import running at a time.

| Symptom | What to check |
| --- | --- |
| Window won’t open | Extract the whole archive and check WebView2 Runtime. |
| No PS4 found | Discovery checks the primary connection’s /24 subnet. Try the IP manually, check FTP and check guest network isolation or VPN routing. |
| Import won’t start | Check the Ubuntu name, Python and converter dependencies above. |
| Model name in use | Check the category for case-insensitive matches including `.bsm`, `.info` and `.png`. Give a different variant a unique name. |
| Cancellation takes time | Wait for conversion or an FTP response. Cancellation is disabled during final publication. |
| Connection lost | Keep the game closed. Save the error and follow the [recovery steps](README.txt) before changing any console files. |

BeatPort stores the last IP and transfer history in `%APPDATA%\local.orbeats.desktop\console.txt` and `history.json`. WebView2 stores the language and catalog associations. On PS4, maps go to `/data/orbeats/songs` and models to `/data/orbeats/models`.

### Try a local build without a PS4

Place files directly in the folders above and launch **START.cmd**. The command-line prompts are in Russian. Press Enter at the IP prompt to build in `local`. This creates a fresh library. Never copy it over your existing PS4 library. See the [offline guide](README.txt) for the full workflow.

## Source and licenses

[Build instructions](desktop/README.md) · [React UI](desktop/src) · [Tauri backend](desktop/src-tauri/src) · [Transfer worker](transfer.py) · [Checksums](SHA256SUMS)

BeatPort is an independent project distributed under [GPL-3.0-only](src/LICENSE). The bundled `orzip` converter uses code from [OrBeats 0.24.0](https://github.com/Wkrotik/OrBeats/tree/978b4163bcfd8ba6fd6d610774205a603468e461). See the [converter sources](src), [attribution notes](src/SOURCE_ORIGIN.md) and [shadcn/ui license](desktop/shadcn-LICENSE.md).
