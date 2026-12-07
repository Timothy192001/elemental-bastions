#!/bin/sh
# Rebuild the Fire Samurai from the untouched original, applying each approved round in order.
#   Round 1 (hands.py): hands, nails, gauntlets.   Round 2 (arms.py): arms, shoulders, bracers.
#   Round 3 (torso.py): breastplate, back plate, belt, waist guards, cloth panels.
#   Round 3 (head.py): helmet removed; face, eyes, brows and long dark-brown hair.
#   Round 4 (legs.py): legs, thigh plates, knee guards, shin guards, boots (+ removes old seam triangles).
set -e
cd "$(dirname "$0")"
python3 hands.py . base/Fire.base.glb /tmp/fire_r1.glb
python3 arms.py . /tmp/fire_r1.glb /tmp/fire_r2.glb
python3 torso.py . /tmp/fire_r2.glb /tmp/fire_r3.glb
# Face and hair from Quaternius Universal Base Characters (CC0); set UBC to the unzipped folder.
UBC="${UBC:-$HOME/Downloads/Universal Base Characters[Standard]}"
python3 head.py . /tmp/fire_r3.glb /tmp/fire_r3h0.glb "$UBC" Hair_Buzzed 0 light
# Round 5 (face.py): expression, skin detail, black tied-back topknot hair with loose face strands.
python3 face.py . /tmp/fire_r3h0.glb /tmp/fire_r3h.glb
python3 legs.py . /tmp/fire_r3h.glb /tmp/fire_r4.glb
# Muscular build (big limbs, slim waist), thicker neck, collar guard over the back of the neck (physique.py).
python3 physique.py . /tmp/fire_r4.glb /tmp/fire_r6.glb
python3 merge.py . /tmp/fire_r6.glb /tmp/fire_merged.glb
python3 compact.py . /tmp/fire_merged.glb ../../public/models/rigged/Fire.glb
