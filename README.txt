BeatPort for Windows
====================

Extract the whole package to a writable folder. Keep BeatPort.exe, transfer.py,
install.py and orzip together. The target setup is Windows 11 x64 with WebView2
and WSL 2 running Ubuntu 24.04 x86-64 under the name Ubuntu. Ubuntu needs
Python 3, wslpath and libcrypto.so.3. See README.md for setup and screenshots.

Use Beat Saber CUSA12878 02.04 with OrBeats 0.24.0. Install SongCore for maps,
and Custom Models and Mod Settings for models. Back up /data/orbeats/songs
before importing. Use FTP only on a trusted network.

Desktop quick start
-------------------

1. Close Beat Saber and OrBeats Manager. Enable FTP Server in GoldHEN.
   Keep the game and manager closed and run one import at a time.
2. Open BeatPort.exe. Select the UK flag beside the question mark for English.
   Select the Russian flag to switch back. The app remembers your choice.
3. Choose Find PS4 or enter the console's local IPv4 without a port. Verify it
   under Settings > Network > View Connection Status on PS4. Discovery checks
   port 2121 on the primary connection's /24 subnet. Green means FTP responded.
4. Drag files in or click Choose files. Alternatively, open Catalog, select
   Download & queue and click Go to transfer. VRoid Hub opens separately.
   Follow creator terms. Downloads stay in the folders listed below.
5. Review the queue and click Send to PS4. Each file is read back and checked
   with SHA-256. Cancellation may wait for conversion or an FTP response and
   is disabled while publishing. Wait for Sent and verified, then turn off FTP.
6. Find maps under Beat Saber > Solo > custom songs. For each model, open
   OrBeats > Models > category > Installed > model > Convert for the PS4.
   Close OrBeats and select it under Beat Saber > Mods > Custom Models.

History records successful transfers by IP and file hash. Installed reflects
that record, even if a file was later deleted or a model was never converted.
Add to queue reads the original file again. A repeat transfer checks existing
content before replacing it. Different content stops the repeat transfer.
The last IP and history are in %APPDATA%\local.orbeats.desktop. WebView2
stores language preferences and associations between catalog items and files.

Command-line mode and offline trial
-----------------------------------

START.cmd uses Russian prompts. Run wsl -l -v to check your distribution name.
For a distribution named Ubuntu-24.04, edit -d Ubuntu in START.cmd to read
-d Ubuntu-24.04. This affects the launcher only. Inside Ubuntu, you can also
run python3 -I -X utf8 ./install.py from the package directory.

Put files directly in the corresponding folders. Subfolders are skipped.

  maps        .zip (one map per archive, 100 MB desktop limit)
  sabers      .saber, .whacker, .reesaber and .json
  stages      .plat
  characters  .avatar and .vrm
  notes       .bloq and .cyoob

A map ZIP needs Info.dat, difficulties, cover art and Ogg Vorbis audio.
One enclosing folder is supported. MP3, playlists and map packs are unsupported.
Try a Standard map first. Linked platforms are skipped.

Extract models from ordinary ZIPs. Keep .whacker, .cyoob and .reesaber intact.
JSON presets need a non-empty Modules array. Models have a 400 MB file limit
and a limit of 500 names per category. Names are shortened to 60 UTF-8 bytes
before the extension. Check for case-insensitive collisions including .bsm,
.info and .png. Use a unique short name for a separate variant.

Launch START.cmd. With both maps and models present, Enter selects both,
2 selects models only and 3 selects maps only. At the IP prompt, press Enter
to build a trial under local without FTP. This creates a fresh library and
copies models without converting them. Never overwrite your PS4 library with it.

For a real transfer, enter the console IP, review the plan and type YES to
write. Any other answer cancels. Maps are processed first. Models-only mode
leaves the song index alone. Wait for completion before opening the game.

Recovery
--------

Keep the game and manager closed. Save the error and check the FTP connection.
Do not delete library.bin or the songs folder. Files already sent can remain
on the console after a disconnect.

Models are stored under /data/orbeats/models by category. After a successful
retry, remove only a leftover orb-... .part file you can identify from the
failed attempt. Leave unrelated files alone.

For maps, BeatPort stages files under /data/orbeats/songs in an orb-import-
folder and publishes library.bin last. Some FTP servers reject replacement
by rename. Each new map import saves index snapshots and added.txt under
backups on the PC. These snapshots exclude audio. Make a separate full copy
of the songs folder in binary mode before changing anything.

Download the console index and compare it with the latest attempt's snapshots.

- If it matches library.after.bin, verify the files listed in added.txt
  are present before starting the game.
- If it matches library.before.bin or remains absent as recorded before the
  import, the original list is intact. Move only confirmed new files listed
  in added.txt and the matching staging folder to a backup outside songs.
- If neither matches, preserve the complete folder and investigate before
  replacing any index. Game logs are in /data/orbeats/logs/game.txt.

For build instructions see desktop/README.md. BeatPort uses GPL-3.0-only.
See src/LICENSE and src/SOURCE_ORIGIN.md for converter code and credits.
