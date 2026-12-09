# Effects cookbook (fire, water, earth, air, signature moves)

The bar the owner set: effects that look physical, not cartoon, and "just as good or better" than the last ones. What got there:

## Contents
1. Shared building blocks
2. Fire
3. Water and ice
4. Earth
5. Air
6. Hit reactions and finishers
7. Signature moves (the swap button pattern)
8. Budgets per tier

## 1. Shared building blocks

- **Two particle buses**: an additive bus for light (flames, sparks, embers, droplets catching the sun, spray) and a normal-blend bus for matter (smoke, dust, leaves, grit). One bus cannot do both well.
- **Particle sizes are in the bus's own units**: here flames were 8-30, sparks 4-8, smoke 30+. A new effect drawn at size 0.5 is invisible. Copy sizes from an existing effect of the same kind before tuning.
- **Drag is per step**: a flame with `v *= 0.9` each step only travels about 2.5 m whatever its start speed. For anything that must reach (a flamethrower), add a low-drag variant (0.985) and check that what you see reaches as far as the damage does.
- **Ground decals**: instanced quads laid on the drawn ground triangles (not the smooth height function), tilted to the slope, faded on the CPU, darkening blend (or additive glow for embers). Scorch, wet ground, cracks, craters, footprints all used this. Give every custom-shader material its own `customProgramCacheKey`, or three.js reuses one program for two looks.
- **Light pool**: a fixed set of point lights always in the scene at zero brightness; effects borrow one (`flash`, `carry`). No shader rebuilds.
- **Screen-space ripples / heat haze**: one post pass with a few slots (strongest 4 sources), Medium / High only.
- **Camera shake by distance**, a minimum shake so only big hits shake, hit-stop of 0.06 s on parries.
- Every effect: anticipation (gather, wind-up, warning ring) → strike → follow-through → lingering trace (scorch, wet ground, crack, flattened grass).

## 2. Fire

Layered flame: a white-yellow core at the source, an orange body, dark-red tips breaking into grey smoke (a colour ramp over life, starting part-way along for flames far from the source). Heat shimmer in the post pass, embers with gravity and drift, sparks that bounce, a flickering light on armour and ground, scorch marks fading by 8 s, grass catching small flames, armour glowing hot on the target and a flinch.

## 3. Water and ice

One water material family: fresnel edge from screen-space derivatives, sun glint, foam along the fastest edge, vertex alpha. Ribbons behind blades, curling wave sheets placed on the CPU over the ground, spheres that wobble, wet decals fading by 10 s, drips and darker / glossier cloth on soaked targets with a short slow. Ice: translucent with white frost rims, shards in an instanced mesh that tumble, bounce and glint. Gather water out of the ground before a throw.

## 4. Earth

Real rock: the scanned rock texture on lumpy shapes, never smooth balls. Rocks torn from the ground leave a crater; chunks tumble and bounce; brown-grey dust rolls and settles on the normal-blend bus; cracks as decals along a path; walls rise in segments, middle first, then crumble. Heavy camera shake scaled by distance; a short stagger on the target with dust bursting off them and drag marks from the knockback.

## 5. Air

Mostly invisible: show it through what it moves. Faint white streaks on the fastest moves only, bent-air ripples in the post pass, grass flattened in a wave that rolls out and springs back (a few wave slots in the grass shader), leaves and dust swept along, cloth and hair whipped on the target, light hits lift slightly.

## 6. Hit reactions and finishers

Flinch away from the side the hit came from (front, back, left, right) with a spring back; knockdown on heavy hits (fall, lie, get up, then a short guard window before another); a blocked sword cut bounces the attacker back. Only real melee should cause that recoil: a blocked flame once stunned the player and cut the flamethrower off. The match-winning blow in slow motion with a camera close-in, off with Reduce Motion.

## 7. Signature moves (the swap button pattern)

What the owner asked for: one special move per element, cycled with a button, flamethrower that runs until an energy bar empties.
- **Swap** key and touch button toggle the ability button between the old ability and the signature move. The HUD ability row shows "<move> · Energy" with its own bar.
- **Energy**: 100, refills after a short rest; costs per move; a held move drains per second.
- **Flamethrower** (held): low-drag flame particles in a cone, white core at the hands, smoke and embers at the end, carried light, heat shimmer, scorch, damage ticks in the cone; blockable from the front.
- **Water whip**: a tube mesh (about 30 segments × 8 sides) using the water material, swept along an angle curve from right to left, drops and spray off it, wet ground, pull and slow on hit.
- **Fissure**: stomp crater, a crack front that runs at a set speed and **steers toward its target each frame** (bots charge in, so aiming at where they stood misses), cracks / dust / chips along the path, then a rock spike that rises fast, holds and sinks, launching the target. Unblockable.
- **Tornado**: a lathe-built funnel with a spinning streaked shader in two layers plus an instanced ring of debris; chases the nearest foe with a turn limit; pulls in, swirls, lifts and ticks damage. Unblockable. Damage runs every frame; only the looks are skipped far from the camera.
- Bots do not need to use these at first; say so.

## 8. Budgets per tier

`count(n)` on each visuals class returns `n` scaled by tier (Low half). Lights per tier (none on Low). Screen passes Medium / High only. Keep each effect under 400 live particles; a held flamethrower here was about 160 at Medium.
