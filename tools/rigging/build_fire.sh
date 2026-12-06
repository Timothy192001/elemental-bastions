#!/bin/sh
# Rebuild the Fire Samurai from the untouched original, applying each approved round in order.
#   Round 1 (hands.py): hands, nails, gauntlets.   Round 2 (arms.py): arms, shoulders, bracers.
#   Round 3 (torso.py): breastplate, back plate, belt, waist guards, cloth panels.
set -e
cd "$(dirname "$0")"
python3 hands.py . base/Fire.base.glb /tmp/fire_r1.glb
python3 arms.py . /tmp/fire_r1.glb /tmp/fire_r2.glb
python3 torso.py . /tmp/fire_r2.glb ../../public/models/rigged/Fire.glb
