# Effects audit (look plan Step 56)

`tools/shots/effects-audit.cjs <element>` casts each element's sword combo and the kit's nine moves (`kit.ts`
`KIT_LISTS`: attack `shot`, `jab`, `sig`, `tech1`, `tech2`; skill `wall`, `control`, `utility`, `art`) at a foe stood
still 8 m away on the Four Bastions, Medium, 960x600, and keeps for each the most live particles over 1.2 s, the draw
calls and triangles at that moment, the frame's render and visuals ms, and one picture. Picked by name through the
hook `kitInfo` (`ONLY=` runs some moves). Build of 11 Dec (fx), software WebGL: compare moves with each other, never
with a phone. Run in five short jobs (one job for all 40 hit the 2 h background limit).

"Particles before" is what was still alive from the move before; Air tech1 was run again on its own because the
Air signature's 235 particles were still in the air the first time.

All moves: `effects/all-moves.jpg` (one frame each, in the order of the table).

| Element | Move | Particles before | Peak particles | Calls | Triangles | Render ms | Visuals ms |
|---|---|---|---|---|---|---|---|
| fire | combo | 0 | 221 | 248 | 1.355 M | 5.25 | 1.5 |
| fire | shot | 15 | 42 | 248 | 1.357 M | 11.5 | 1 |
| fire | jab | 0 | 34 | 248 | 1.358 M | 9 | 0.75 |
| fire | sig | 0 | 242 | 250 | 1.360 M | 3.75 | 1 |
| fire | tech1 | 5 | 44 | 248 | 1.358 M | 3.75 | 0.75 |
| fire | tech2 | 0 | 268 | 253 | 1.356 M | 4.25 | 1 |
| fire | wall | 13 | 187 | 250 | 1.357 M | 5 | 1.25 |
| fire | control | 18 | 30 | 250 | 1.357 M | 3.5 | 1 |
| fire | utility | 0 | 51 | 250 | 1.359 M | 4.25 | 1 |
| fire | art | 0 | 137 | 253 | 1.359 M | 3.25 | 0.5 |
| water | combo | 0 | 182 | 251 | 1.356 M | 7.75 | 1.25 |
| water | shot | 5 | 91 | 248 | 1.355 M | 5 | 1.25 |
| water | jab | 1 | 65 | 248 | 1.357 M | 3.5 | 0.5 |
| water | sig | 0 | 174 | 249 | 1.353 M | 3.75 | 0.25 |
| water | tech1 | 0 | 61 | 248 | 1.353 M | 5.5 | 0.75 |
| water | tech2 | 3 | 76 | 249 | 1.354 M | 3.5 | 0.75 |
| water | wall | 0 | 95 | 249 | 1.355 M | 4.75 | 0.75 |
| water | control | 0 | 96 | 257 | 1.355 M | 3.25 | 1 |
| water | utility | 1 | 33 | 248 | 1.357 M | 4.75 | 0.75 |
| water | art | 0 | 218 | 251 | 1.354 M | 3.5 | 0.75 |
| earth | combo | 0 | 136 | 250 | 1.355 M | 4 | 1 |
| earth | shot | 6 | 24 | 262 | 1.358 M | 4 | 0.5 |
| earth | jab | 0 | 29 | 260 | 1.358 M | 4.5 | 0.75 |
| earth | sig | 0 | 83 | 261 | 1.360 M | 3.5 | 0.75 |
| earth | tech1 | 0 | 25 | 260 | 1.360 M | 3.75 | 0.25 |
| earth | tech2 | 0 | 29 | 262 | 1.360 M | 5 | 0.75 |
| earth | wall | 0 | 14 | 270 | 1.360 M | 4.75 | 0.5 |
| earth | control | 0 | 22 | 262 | 1.360 M | 4.5 | 0.75 |
| earth | utility | 0 | 48 | 248 | 1.357 M | 4.25 | 1.5 |
| earth | art | 0 | 36 | 274 | 1.360 M | 5 | 1 |
| air | combo | 0 | 63 | 258 | 1.357 M | 6 | 0.75 |
| air | shot | 1 | 24 | 258 | 1.357 M | 4.5 | 0.75 |
| air | jab | 0 | 22 | 257 | 1.357 M | 5.25 | 0.75 |
| air | sig | 0 | 269 | 261 | 1.365 M | 6.75 | 2.25 |
| air | tech1 | 0 | 55 | 260 | 1.357 M | 6.25 | 0.5 |
| air | tech2 | 0 | 81 | 260 | 1.357 M | 4.25 | 1 |
| air | wall | 31 | 95 | 260 | 1.357 M | 7.5 | 0.75 |
| air | control | 71 | 123 | 259 | 1.359 M | 5.25 | 0.75 |
| air | utility | 2 | 40 | 260 | 1.359 M | 4 | 1 |
| air | art | 22 | 71 | 259 | 1.359 M | 4.25 | 0.5 |

The scene alone draws 248 calls and 1.353-1.360 M triangles; no move adds more than 26 calls (Earth's Art) or
about 12,000 triangles (the Air tornado). Particles stay far under the 640 cap of each bus. Render ms moves with the
machine (the Fire shot's 11.5 is a slow frame, its calls and particles are ordinary).

## The five most expensive

1. **Air signature, the tornado** (`sig`): 269 particles, 261 calls, +12k triangles, the most visuals time (2.25 ms):
   two funnel layers and an instanced ring of rocks. Picture `effects/air-sig.jpg`.
2. **Fire tech2, the volley** (`tech2`): 268 particles. Picture `effects/fire-tech2.jpg`.
3. **Fire signature, the flamethrower** (`sig`): 242 particles for as long as it is held.
4. **Fire combo**: 221 particles over four cuts (ember trail, edge sparks, flame ring).
5. **Water Art, the tide** (`art`): 218 particles. Close behind: Fire wall 187, Water combo 182, Water signature 174.
   On calls alone the dearest is **Earth's Art** (274, +26: the bulwark's rock pieces) then **Earth wall** (270).

None is over budget. On Low the fire and water rules already halve their share (`fire-fx.ts` / `water-fx.ts`
`share`), so the busiest Fire move stays near 130 there.

## The five weakest-looking

Read from the pictures: a move that does a lot but shows little at the moment the audit takes its frame.

1. **Fire control, Lightning** (`effects/fire-control.jpg`): 30 particles, almost nothing on screen; a lightning
   strike should be the brightest thing in the frame. Wants a bright bolt mesh and a flash.
2. **Fire tech1, the Fire Wheel** (`effects/fire-tech1.jpg`): 44 particles and the wheel itself hard to find at 8 m.
3. **Water tech1, ice daggers** (`effects/water-tech1.jpg`): the daggers are thin and pale against the golden field.
4. **Earth Art** (`effects/earth-art.jpg`): the most calls of any move but only 36 particles and the frame shows dust
   at best; the bulwark should read as a wall of rock rising.
5. **Air wall** (`effects/air-wall.jpg`): 95 particles that read as a faint haze. Air is meant to be nearly invisible
   (`LOOK.md`), but a wall must show where it stands so the player knows what blocks.

Also faint: Water utility (Healing Water, 33), Air tech2 (the cannon), Air shot and jab (by design). Strong and
clear: the Fire signature ring, the Water wall and the Ice Prison, the Earth wall and pillar, the Air tornado.

These five are for the effects phase check (Step 64): each needs a clearer shape at the moment it lands, not more
particles.
