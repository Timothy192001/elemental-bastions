# Siege debrief (EB OV-44)

The card after a base siege, attack or defense: what it paid, how it was fought, and one tap onward. Import from
`index.ts`. **Nothing in the game calls it yet.** `wiring.patch` is the wiring that was tried, against the commit this was
made on: `git apply src/bases/city-expansion/siege-debrief/wiring.patch`.

| File | What |
| --- | --- |
| `siegeStatsTracker.ts` | `SiegeStatsTracker`: keeps score while a `SiegeMatch` runs, `finish(match)` gives `SiegeStats`. Pure |
| `debrief.ts` | `siegeRewards(before, after, lines)`: what `endSiege` really changed. `buildDebrief`: the words, the rows, which button is lit. Pure |
| `siegeDebriefModal.ts`, `styles.ts` | `createSiegeDebrief({ onChoose, reduceMotion })`, prefix `ebsd-`, z-index 40 |
| `lab/` | The card by itself: `npm run dev`, then `/src/bases/city-expansion/siege-debrief/lab/?show=held` (`lost`, `taken`, `beaten`; `el=`) |

## What the numbers mean

- **Gold, Skill Points, Trophies**: the profile after the siege less the one before, so a full vault or the trophy floor is
  already in them.
- **Wall left**: the attacked base's three outer sections, averaged; a bar for each.
- **Cannon kills**: attackers felled by the base's cannons. For an attacker the row reads "Lost to cannons". The siege does
  not say who felled a soldier, so this is worked out: a shot took health from the squad in the same tick. Against the
  match's own insides, outside the walls: 60 counted, 58 real, over eight sieges. A Flame cannon's afterburn is not counted.
  Inside the walls it is the same rule, not measured.
- **Element move kills**: exact, from `strike(felled, ability)`. Fists and feet are told beside it.
- **Soldier orders**: of the player's orders that came to an end, one for each squad, how many were carried out: the squad
  got to where it was sent, or finished. Falling on the way, or no way through, is a failure. An order changed on the way
  counts as neither, nor does one given inside the walls, where the siege does not say what became of it.

## The buttons

`onChoose` gets `'base'`, `'upgrade'` or `'attack'`, once, with the card already closed. The lit one: Upgrade Defenses after
a lost city or one with less than half its wall, Attack Next Base after a win, else Return to Walkable Base. Presses in the
first 0.45 s are taken for the end of the fight. Escape is Return.

- Give `blocked: { attack: 'Train fighters first' }` when the War Gate would refuse: the queue itself does not ask.
- There is no walkable base in the game yet: the patch goes back to the "Your Base" screen. Whoever puts the walkable hub in
  changes `onward('base')`.
- `match.events` must reach `update` after each step and before it is emptied; `strike` is called before that `update`.

## Test

Not in `npm test` (`package.json` was off limits); add it to the `test` script when wiring:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/siege-debrief/siege-debrief.test.ts
```
