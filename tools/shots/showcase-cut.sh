#!/usr/bin/env bash
# Cut the shots of tools/shots/showcase.cjs into the loading screen's film and stills (public/loading/): hard cuts,
# 30 fps, H.264 without sound, moov atom first (it starts while it loads): showcase.mp4 1280x720 and, for phones,
# showcase-small.mp4 854x480; <shot>.webp is the shot's best moment (STILL, seconds in). The order and lengths are
# load-plan.ts SHOWCASE's (its test compares them with the page).
# usage: tools/shots/showcase-cut.sh <dir of the shots>
set -euo pipefail
dir=$1
out=$(cd "$(dirname "$0")/../.." && pwd)/public/loading
shots=(slam fire ice air lightning earth flip water wall)
declare -A STILL=([slam]=0.1 [fire]=0.9 [ice]=1.4 [air]=0.9 [lightning]=0.9 [earth]=1.0 [flip]=0.9 [water]=1.0 [wall]=1.4)
args=(); chain=""
for i in "${!shots[@]}"; do
  s=${shots[$i]}
  args+=(-framerate 30 -i "$dir/$s/%04d.jpg")
  chain+="[$i:v]"
  n=$(printf '%04d' "$(echo "(${STILL[$s]} * 30 + 0.5) / 1" | bc)")
  ffmpeg -y -loglevel error -i "$dir/$s/$n.jpg" -vf scale=1280:720:flags=lanczos -c:v libwebp -quality 74 "$out/$s.webp"
done
chain+="concat=n=${#shots[@]}:v=1[c]"
cut() { # name, size, crf
  ffmpeg -y -loglevel error "${args[@]}" -filter_complex "$chain;[c]scale=$2:flags=lanczos,format=yuv420p[v]" -map "[v]" -an \
    -c:v libx264 -preset veryslow -tune film -crf "$3" -profile:v high -movflags +faststart "$out/$1"
}
cut showcase.mp4 1280:720 "${CRF:-31}" &
cut showcase-small.mp4 854:480 "${CRF_SMALL:-30}" &
wait
ls -l "$out"
