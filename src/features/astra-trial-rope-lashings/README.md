# Trial rope lashings

On the Drowned Field (Trial), each of the 20 places where the straw rope meets a timber post is bound with straw cord.
It is not built on Trial 2's Tide Meadow, which has no ring, and it is removed when the match is left (`rules.ts` `wanted`).

## What a junction looks like

The post's top is only 10 cm above the rope, so the binding wraps the junction itself and the turns sit below it:

- **Two crossed loops** (`rules.ts` `crossLoop`). Each loop passes over the rope on one span and under it on the other.
  Together they cross in an X on the post's outer face and again on its inner face, so the rope is held between them on
  both sides. They run as a tight cord on a post does: straight lines in the unrolled surface (helices) from each
  crossing to a tangent point on the rope, then an arc over it (`tent`). At each crossing one loop lies over the other
  (woven): the outer face for one, the inner face for the other.
- **Two tight turns** (`turn`) side by side round the post, just under the loops. They lean a little, high on the outer
  face and low on the inner.
- **A short tucked tail** (`tailPath`). It starts under the upper turn, pressed flat against the wood, runs under both
  turns and hangs out below them, lying on the wood. It thins to a slightly splayed, paler cut end. Each junction has its
  own position, lean, curl and length, drawn from a fixed seed (`tailLooks`, `TAIL.seed`).

The cord is 3.2 cm thick, three-ply straw, a little paler and more golden than the rope. It bites 2.2 mm into the wood
and 1.9 mm into the rope, so it looks pulled tight and leaves no gap.

## How it is placed (`junctions.ts`)

There is one `THREE.InstancedMesh` with one draw call. Each instance sits on its post from `ropePosts()`, at
`heightAt() + ropeDrop(0)`, and faces out of the ring along the post's angle. The rope is rebuilt exactly as
`trial-visuals.ts` builds it (the same points, CatmullRom curve and five-sided `TubeGeometry`). It is measured where the
cords bear on it on both spans. Each instance then gets a small lift (a few mm) and a vertical shear (the slope of the
ground and the rope's sag between its two spans), so its loops sit on that post's rope. A shear is used rather than a
tilt so that every cord stays at its built distance from the post's axis.

## How it is drawn (`cord.ts`, `material.ts`)

- **Geometry.** One geometry, shared by all 20 instances and rebuilt only when the quality tier changes. Each cord is a
  round tube swept along its centre line. Its rings are framed by the post's radius, so a loop closes with no twist
  left over. The strand lay is set so a whole number of turns fits round each loop, leaving no seam.
- **Vertex colour.** Baked shading: darker where the cord presses on the wood and where the other loop passes under it
  at a crossing, a little paler on top, and slow weathered patches along the cord.
- **Vertex shader.** Each ring moves onto its post's seven flats (`flatShare`). The posts are never rotated, so the same
  cord lies on a flat on one post and over a corner on the next. Only the junction's own tail is kept; the other 19
  collapse to a single point and are not drawn.
- **Fragment shader.** Three twisted strands from the cord's uv, each a slightly different straw shade with fibres
  along it. The lay between strands is darker, the crowns are a little glossier, and the relief is a bump made the way
  three.js makes one. Where a strand is smaller than a pixel, the pattern fades to its average. Far away the cord
  darkens slightly, so a sub-pixel cord against dark wood does not sparkle.
- **Material.** A plain `MeshStandardMaterial` (lit, fogged and shadowed like the rope) with its own program key
  (`eb-atl-straw-lashing`). It is compiled for the game's render target before it is first shown. It casts no shadow
  (the sun's map could not resolve it) and is left out of the AO pass (`userData.noAO`, since that pass would draw every
  tail). Nothing can hit it with a raycast.

## Tiers

| tier | round a cord | ring step | triangles per junction (incl. the 19 folded tails) |
| --- | --- | --- | --- |
| low | 6 | 22 mm | ~3.3k |
| medium | 8 | 14 mm | ~6.1k |
| high | 10 | 9.5 mm | ~10.8k |

## What it leaves alone

It never edits the rope, the paper strips, the posts, the torii or anything else of the field's. It adds no light, no
DOM and nothing that blocks movement. The ring's radius and the playable area are unchanged. Per frame it does a few
comparisons plus a tier check every 2 s (about 26 bytes a tick in the test).

Test: `tests/astra-trial-rope-lashings.vitest.ts`.
