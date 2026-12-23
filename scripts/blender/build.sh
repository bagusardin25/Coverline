#!/bin/sh
# Rebuilds every 3D asset from scratch. Needs Blender 5.3, the CC0 Human Base Meshes bundle (paths in kit.py) and Python with Pillow.
set -e
B="${BLENDER:-/d/Game/tools/blender/blender-5.3.1-windows-x64/blender.exe}"
run() { echo "-> $*"; f=$1; shift; "$B" -b --factory-startup -P "scripts/blender/$f.py" -- "$@" | grep -E "DONE|OK|Error" || true; }
run body; run skeleton
python scripts/blender/makeup.py
run garments bodice; run garments jacket
for cut in aline column wrap; do run garments $cut; done
for part in scarf shoes curls long bob; do run accessories $part; done
run export
rm -rf studio/frames
run film cast 0 7 96; run film faces 0 0 110; run film curtain 0 47 48
run film wide 0 287 38; run film tall 0 287 30
python scripts/blender/webp.py; run encode wide 1600 900 H264 24 wide.mp4; run encode tall 720 1280 H264 24 tall.mp4
run encode wide 1600 900 AV1 38 wide-av1.mp4; run encode tall 720 1280 AV1 40 tall-av1.mp4
python scripts/blender/faststart.py public/film/wide.mp4 public/film/tall.mp4 public/film/wide-av1.mp4 public/film/tall-av1.mp4
