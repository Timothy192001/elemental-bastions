#!/bin/sh
# Rebuild the Fire Samurai from the untouched original, applying each approved round in order.
#   Round 1 (hands.py): hands, nails, gauntlets.   Round 2 (arms.py): arms, shoulders, bracers.
set -e
cd "$(dirname "$0")"
python3 hands.py . base/Fire.base.glb /tmp/fire_r1.glb
python3 arms.py . /tmp/fire_r1.glb ../../public/models/rigged/Fire.glb
