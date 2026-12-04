#!/usr/bin/env bash
# The generated background (generate.mjs → .raw/generated.mp4) as the page's seamless loop: its last second crossfaded
# into its first, no audio, 1280px wide, as WebM (VP9) and MP4 (H.264), plus a poster from the loop's first frame.
#   bash tools/engineering-media/loop.sh
set -euo pipefail
cd "$(dirname "$0")"
SRC=.raw/generated.mp4
DEST=../../public/media/engineering
FILTER="[0:v]trim=1:5,setpts=PTS-STARTPTS,fps=30[a];[0:v]trim=0:1,setpts=PTS-STARTPTS,fps=30[b];[a][b]xfade=transition=fade:duration=1:offset=3,scale=1280:-2,format=yuv420p[v]"
ffmpeg -v error -y -i "$SRC" -filter_complex "$FILTER" -map "[v]" -an -c:v libx264 -preset slow -crf 27 -movflags +faststart "$DEST/deep-loop.mp4"
ffmpeg -v error -y -i "$SRC" -filter_complex "$FILTER" -map "[v]" -an -c:v libvpx-vp9 -b:v 0 -crf 40 -row-mt 1 "$DEST/deep-loop.webm"
ffmpeg -v error -y -i "$DEST/deep-loop.mp4" -frames:v 1 -q:v 3 .raw/poster.png
python3 -c "from PIL import Image; Image.open('.raw/poster.png').convert('RGB').save('$DEST/deep-loop-poster.webp', 'WEBP', quality=80)"
ls -la "$DEST"/deep-loop*
