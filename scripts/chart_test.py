import json
import os
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
converter = root / "build" / ("orzip.exe" if os.name == "nt" else "orzip")
with ZipFile(root / "scripts/silent.zip") as sample:
    files = {name: sample.read(name) for name in sample.namelist()}


def check(chart, error=None, **extra):
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        (base / "data/orbeats/songs").mkdir(parents=True)
        with ZipFile(base / "map.zip", "w") as archive:
            for name, value in (files | {"Easy.dat": chart} | extra).items():
                archive.writestr(name, value if isinstance(value, bytes) else json.dumps(value))
        result = subprocess.run([converter, "map.zip", "0"], cwd=base, env=dict(os.environ, ORBEATS_ROOT="."),
                                capture_output=True, text=True, timeout=30)
        if error:
            assert result.returncode and error in result.stderr, result
        else:
            assert result.returncode == 0, result


legacy = json.loads(files["Easy.dat"])
legacy.update(_version="2.0.0", _BPMChanges=[{"_time": 0, "_BPM": 0}, {"_time": 1, "_BPM": 90}],
              _customData={"_bpmChanges": [{"_time": 1, "_bpm": 120}]})
check(legacy)
check(legacy | {"_BPMChanges": [{"_time": 1, "_BPM": -1}]}, "marker values")
check(legacy | {"_events": [{"_time": 1, "_type": 100, "_floatValue": 0}]}, "BPM event value")

info = dict(version="4.0.0", song=dict(title="Silence", author="Test"),
            audio=dict(songFilename="song.ogg", audioDataFilename="AudioData.dat", bpm=120, songDuration=4),
            songPreviewFilename="song.ogg", coverImageFilename="cover.png", environmentNames=["DefaultEnvironment"],
            difficultyBeatmaps=[dict(characteristic="Standard", difficulty="Easy", beatmapAuthors=dict(mappers=["Test"]),
                                     noteJumpMovementSpeed=10, noteJumpStartBeatOffset=0,
                                     beatmapDataFilename="Easy.dat", lightshowDataFilename="Light.dat")])
audio = dict(version="4.0.0", songFrequency=44100, songSampleCount=176400,
             bpmData=[dict(si=0, ei=88197, sb=0, eb=4), dict(si=88200, ei=176400, sb=4, eb=8)])
extra = {"Info.dat": info, "AudioData.dat": audio, "Light.dat": dict(version="4.0.0")}
chart = dict(version="4.0.0", colorNotes=[dict(b=2, i=0)], colorNotesData=[dict(x=1, y=y, c=0, d=1) for y in (1, 0)],
             arcs=[dict(hb=2, tb=2, hi=0, ti=1, ai=0)], arcsData=[dict(m=1, tm=1, a=0)])
check(chart, **extra)
check(chart | {"arcs": [dict(hb=2, tb=1, hi=0, ti=1, ai=0)]}, "tail precedes head", **extra)
audio["bpmData"][0]["ei"] = 88000
check(chart, "contiguous samples", **extra)

lights = dict(version="3.3.0", colorNotes=[dict(b=2, x=1, y=1, c=0, d=1, a=0)],
              burstSliders=[dict(b=2, tb=3, c=0, x=1, y=1, d=1, tx=1, ty=0, sc=3, s=1)],
              basicBeatmapEvents=[dict(b=1, et=40, i=1, f=1)],
              basicEventTypesWithKeywords=dict(d=[dict(k="Queen", e=[40])]))
check(lights)
lights["basicEventTypesWithKeywords"]["d"][0]["k"] = "Unknown"
check(lights, "light keywords")
