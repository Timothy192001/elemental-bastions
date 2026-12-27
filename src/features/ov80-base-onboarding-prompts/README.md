# First steps in the base (OV-80)

A small list for whoever is new in the walkable base: **build something, train a soldier, launch a siege**. It ticks itself
off, says where to go for the next one, and is gone for good once all three are done or its cross is pressed. A plugin
(`register.ts`); no button is added to the HUD, and no other file of the game is changed.

The guide that was there already (`src/bases/onboarding`) shows the places; this is what to do in them. So the guide has the
first word, and the list comes when it is through or skipped.

| | |
| --- | --- |
| Where | under the city's name, at most 320 px wide; under the compass once the minimap is turned on. Every touch but one on the cross (44 px) goes through it |
| When | in the base, half a second after nothing else is up. Aside for the curtain, the guide, the Build sheet, a raid, the tour, decorating, the emote wheel, photo mode, the report on a fight and the notes of won titles and quests |
| Its end | "Your base is under way" for 6 s, counted only while it can be seen |
| Who | nobody who had fought a siege before there was a list |

## What counts

| Step | Done when |
| --- | --- |
| Build something | a plot of any outpost is built on, or one of the base's five structures was raised |
| Train a soldier | one is in the queue or in the ranks (recruits who join after a siege do not count) |
| Launch a siege | an attack or a defense from the War Gate has started, however it ends; so has a raid on the base's own walls. The main menu's older Bastion Siege does not count |

A step stays done, also when the building is taken down again.

## Files

`rules.ts` is pure (words, numbers, what the save says, storage format), `banner.ts` the page and its CSS (`ebop-`),
`register.ts` when. Kept in `localStorage` `eb_base_steps_v1`.

**In a frame** it looks at the page four times a second and writes only on a change: the worst tick leaves well under 1,000 bytes on Node 22, measured
without the browser's own search. The player's save is never read in a frame, but on a timer after arriving or after a press.

## Checks

```bash
npx vitest run tests/ov80-base-onboarding-prompts.vitest.ts
npm run build && node src/features/ov80-base-onboarding-prompts/lab/check.cjs   # PART=steps,attack,defend,cross SIZE=390x844 OUT=<folder>
```

## Limits

- There is no way to bring the list back once it is put away.
- It speaks in the walkable base only, not on the "Your Base" screens; what is done there counts all the same.
- Chromium with a software renderer: not tried on a real phone.
