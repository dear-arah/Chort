#!/usr/bin/env bash
# Generates synthetic test media with known properties (no real photos):
#   chort_fx_a.png 640x480, chort_fx_b.png 800x600, chort_fx_c.jpg 1024x768,
#   chort_fx_clip.mp4 320x240, 3.0 s
# Output: test-artifacts/fixtures/ (git-ignored). Also writes sha256 hashes.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/test-artifacts/fixtures"
rm -rf "$out" && mkdir -p "$out"
ffmpeg -loglevel error -f lavfi -i "color=c=0x3366cc:s=640x480" -frames:v 1 "$out/chort_fx_a.png"
ffmpeg -loglevel error -f lavfi -i "color=c=0xcc6633:s=800x600" -frames:v 1 "$out/chort_fx_b.png"
ffmpeg -loglevel error -f lavfi -i "testsrc=s=1024x768" -frames:v 1 "$out/chort_fx_c.jpg"
ffmpeg -loglevel error -f lavfi -i "testsrc=s=320x240:r=30" -t 3 -c:v libx264 -pix_fmt yuv420p -movflags +faststart "$out/chort_fx_clip.mp4"
(cd "$out" && shasum -a 256 chort_fx_* > hashes.sha256)
ls -l "$out"
