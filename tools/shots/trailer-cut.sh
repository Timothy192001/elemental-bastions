#!/usr/bin/env bash
# Cut the trailer's shots (folders of 0000.jpg ... from tools/shots/trailer.cjs) into public/loading/trailer.mp4:
# 30 fps, 0.5 s crossfades, 960x540 H.264 (plays on every phone), no sound, moov atom first (starts while loading).
# usage: tools/shots/trailer-cut.sh <out.mp4> <shot dir> <shot dir> ...
set -euo pipefail
out=$1; shift
fade=0.5
args=(); lens=()
for d in "$@"; do
  n=$(ls "$d"/*.jpg | wc -l)
  lens+=("$(echo "$n / 30" | bc -l)")
  args+=(-framerate 30 -i "$d/%04d.jpg")
done
filter=""; prev="[0:v]"; off=0
for ((i = 1; i < $#; i++)); do
  off=$(echo "$off + ${lens[$((i - 1))]} - $fade" | bc -l)
  filter+="${prev}[$i:v]xfade=transition=fade:duration=$fade:offset=$(printf '%.3f' "$off")[x$i];"
  prev="[x$i]"
done
filter+="${prev}scale=960:540:flags=lanczos,format=yuv420p[v]"
ffmpeg -y -loglevel error "${args[@]}" -filter_complex "$filter" -map "[v]" -an -c:v libx264 -preset slow -crf 33 -profile:v high -movflags +faststart "$out"
ls -l "$out"
