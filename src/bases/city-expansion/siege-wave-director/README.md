# Siege waves (EB OV-77)

Paces the defence of a base: four to six waves that grow, a short break between them, a warning of what comes next with a
"Start now" button, and a Siege Champion at the end. Import from `index.ts`.

![Break and champion, on phones and a computer](preview.jpg)

**Not in the game yet:** nothing outside this folder was changed. `src/bases/siege/` has the siege code (there is no `src/siege/`);
the Stage 3 siege is still one assault with a clock.

| Wave | Comes with | Roads |
| --- | --- | --- |
| The Vanguard | foot soldiers, some shields | 1 |
| Elementalists | mostly throwers | 2 |
| Rams at the Gate | battering ram (two from base level 6), breachers, shields | 2 |
| Catapults (level 3+) | catapult on a flank (two from level 6), elementalists | 3 |
| The Whole Host (level 7+) | ram, catapult, everybody | 3 |
| The Siege Champion | the faction's rival captain (`src/game/rival.ts`) with an escort | 3 |

## Pace

- **Every wave is bigger** than the last (24% as planned, never less than 8%), measured in threat (`WAVE_UNITS`).
- **Break:** 20 s with whole walls, up to 40 s with ruined ones, 5 s more before the champion; 15 s before the first wave.
  "Start now" (or Enter) ends it. It pays nothing; `report.early` says it was pressed.
- **What the banner announces is exactly what comes.** The next wave is settled when the break begins.
- **Fair:** a wave that cost much makes the next one smaller, an easy one larger (`PACE.ease`). Hard-pressed defenders get
  longer gaps between squads. Health and damage never change.
- **No dead air:** with nobody on the field the next squad comes within 1.5 s. Two stragglers hold up nothing for more than 18 s, a
  stuck wave nothing for more than 75 s; whoever is left stays in the fight.
- **Champion:** comes when about half of the escort is out, calls four more soldiers at 60% and 30% health. Their fall ends the siege.
- At most 24 attackers at once on a phone, 32 on a computer. The champion always finds room.

## Wiring

```ts
const director = new WaveDirector({ seed, attacker, level, trophies, phone })
const banner = createWaveBanner({ callNow: () => director.callNow(), repairs, keysFree, reduceMotion })
banner.show(true)

// each tick (not while paused)
const events = director.step(dt, { walls, gate, defenders })   // shares 0-1
banner.tell(events)
for (const e of events) {
  const cue = waveCue(e)
  if (cue) audio.event(cue)
  if (e.type === 'spawn') putUp(e.order)          // id, unit, role, tier, count, lane, shape
  if (e.type === 'breather') city.endWave()       // repair crews out
  if (e.type === 'wave') city.beginWave()         // and in again
  if (e.type === 'rout') everybodyRuns()
  if (e.type === 'over') finish(e.won)
}
// whenever they happen
director.fell(order.id)                           // one soldier of that squad, the engine, or the champion
director.championHealth(share)
director.lose()                                   // the Citadel fell
// each frame
banner.update(director, dt)
```

Every spawned soldier must be told of once with `fell`, also one who runs off the field.

For the Stage 3 siege (`integration/stage3/match.ts`):

- A `spawn` of soldiers is one of its companies: `{ id, order: 'hold', men: Array(count).fill({ role, tier, levy: false }) }`,
  through `join` at the camp's end of `lane` (lane names are the siege field's). The champion is `makeChampion('attacker', ..)`.
- Its first stage ends after `SIEGE.stage1Limit` (240 s) and must not in a siege by waves.
- **It has no rams or catapults.** They need health, a pace and blows there. Pull request 187 has their models.
- `city` above is the wall repairs of pull request 196. A hard break takes its crews over a minute, longer than any break
  here: raise its `crews.pace`, or let the walls stay partly broken.

## Files

`waveTemplates.ts` (pure: units, waves, sizes; `WAVES`), `waveDirector.ts` (pure: the clock and the events; `PACE`),
`waveBannerHud.ts` (`ebwv-` CSS, z-index 6 as the siege HUD). The banner sits in the free space between the siege HUD's road buttons
and its status box; on the smallest phones only the countdown and the button fit there, and the wave is announced in large instead.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/siege-wave-director/siege-wave-director.test.ts
```

(to be added to the `test` script in `package.json`; `VERBOSE=1` prints whole battles). With `npm run dev`:
`/src/bases/city-expansion/siege-wave-director/lab/?side=defend&speed=4` (`&level=8&faction=tide`), and
`node src/bases/city-expansion/siege-wave-director/lab/check.cjs` (about 20 s): ten phone screens over the real controls and siege HUD,
real touches, keys. The battles in the test and the lab are made up: the numbers have not been played in a real siege.
