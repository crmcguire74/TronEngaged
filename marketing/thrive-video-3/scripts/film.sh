#!/bin/bash
# 🎬 Frames + mix -> finished MP4. Usage: scripts/film.sh [frameDir]
set -e; cd "$(dirname "$0")/.."; F=${1:-out/frames}
scripts/render-all.sh "$F" 1
[ "$(ls "$F" | grep -c 'png$')" = 900 ] || { echo "frames missing"; exit 1; }
python3 scripts/audio.py out/mix.wav
ffmpeg -y -v error -framerate 30 -i "$F/%04d.png" -i out/mix.wav -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -b:v 14M -maxrate 24M -bufsize 28M -profile:v high -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv -c:a aac -b:a 256k -movflags +faststart -t 30 thrive-financial-see-the-whole-picture.mp4
