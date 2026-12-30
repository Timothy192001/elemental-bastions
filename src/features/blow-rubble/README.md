# Broken rock off a blow

Every blow of Stone's throws chips of rock (`src/features/combat-hit-sparks-debris/`). Each was the same twenty-sided die in one
flat grey, at sizes up to a head's. Now they are broken stone, no two alike.

![Before (left) and now: one blow's pieces up close, and in a duel](preview.jpg)

- **Split faces.** Each stone is a ball with eight flat faces taken off, by its own chance: lumps, flakes and splinters.
- **Skin and split.** The old outside is stained and a little rounded, a fresh split paler and sharp. Blotches and grain fade out
  before they are finer than a pixel, so nothing glitters.
- **Mostly crumbs,** and now and then a stone: 0.5 to 1.2 times the piece's size. A crumb is laid lower, so it does not hang
  over the ground.

Where: Duel, Trial, Trial 2 and the raid on the walkable city, also what is scraped up by somebody Stone drives back. Looks only: how many
pieces fly, where to and how long is not touched. The other elements' pieces keep their shapes. No button, nothing on the page.

## How

`DebrisMesh.draw` is wrapped; before a mesh is first drawn `breakUp` puts the text of `shape.ts` into its shader and gives it the
same die with each side in four. Corners carry both ends of their edge (`aMate`), so rock can be a ball and everything else stays on the
die's own flat sides. Still one draw call and one shader, made behind the loading screen. 80 triangles a piece instead of 20: at
most 7,680 / 15,360 / 25,600 on Low / Medium / High. Nothing runs per frame but one look into a `WeakSet`.

If the shader it changes is ever rewritten, `changed` finds its places gone, the stones stay as they were, and
`tests/blow-rubble.vitest.ts` fails.

## Checks

- `npx vitest run tests/blow-rubble.vitest.ts`
- `node src/features/blow-rubble/lab/check.cjs`: the built game (`SIZE`, `ROOT` for an older build, `OUT` for pictures)
- `lab/index.html` under `npx vite`: the same pieces before and now, side by side (`?by=stone&t=0.2&far=1.6`)
