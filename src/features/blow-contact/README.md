# Blow contact

What is seen where a blow lands, in every match. The game's own hit (`FxBus.hit`) threw nine fat glowing bars in an even ring from
the middle of the body: neon petals round the hero whenever a soldier touched them. Now dust is beaten out of the cloth, and
a few thin slivers and some grit fly on the way the blow went.

![Before (left) and now](preview.jpg)

| | Slivers | Grit | Dust |
| --- | --- | --- | --- |
| **Flame** | white-hot to orange, the only ones that shine | embers that go out | sooty |
| **Tide** | water, pale at the head | drops | spray |
| **Stone** | chips of sandstone | grit | earthy |
| **Gale** | pale threads of air | grit | light |

- **Whose blow.** In a base siege the soldiers are no fighters, so the game drew their blows on the hero in the hero's *own* colour.
  They have the enemy's element now.
- **Which way.** A blow of the player's goes away from them. One on the player goes the way the game knocks the picture
  (`GameFeel.kick`, in the same tick). Where nobody says (bots among themselves) it goes to all sides, never evenly.
- **Not twice.** Where another feature has sparks for the same blow there are only two slivers (`quiet` in `rules.ts`): one on one
  (`combat-impact-polish`), and the hero's blows in a siege (`combat-vfx-polish`).
- A hard landing, which uses the same call, keeps its pieces low.
- **Looks only.** Damage, hold, shake and sound are not touched. No button, nothing on the page.
- Reduce motion: half the pieces and no flash. Fewer slivers and grit while frames run late (`LOAD_SHED`).

## Cost

One draw call while something flies, none otherwise. One program, made behind the loading screen (the mesh is always in the scene,
empty). No light, no texture of its own. 148 places in one buffer; the card moves them, from the match's clock, so they hold in a
hit-stop and in a pause. Memory is held by the test.

## Files

`register.ts` the plugin · `rules.ts` every number · `pool.ts` the pieces (pure) · `mesh.ts` the draw · `lab/` the blow by itself
(dev server: `/src/features/blow-contact/lab/`, `?old=1`, `?struck=1`, `?light=night`; pictures: `lab/sheet.cjs`)

It stands before `FxBus.hit`, `FxBus.update` and `GameFeel.kick` while it is mounted. If anything in here throws, the old hits are back.

## Checks

```bash
npx vitest run tests/blow-contact.vitest.ts   # in `npm test`
```

## Limits

- The raid on the walkable city does not use the game's hit and is as it was. So are parries (`FxBus.parry`).
- Frame rates on a real phone have not been measured.
