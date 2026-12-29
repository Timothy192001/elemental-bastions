# Shots you can see in a siege

In a base siege (Attack and Defend at the War Gate) the ranged soldiers throw their element at whoever is within 15 m. A shot at
a soldier was shown, most of the time, as a small glowing dot. **A shot at your hero, at a champion, at the wall or at a turret
was not shown at all**: health went down with nothing in the air and nobody to blame. Now every one of those flies. Looks only:
no button, nothing on the page, and not a number of the siege is changed.

![The same moment before (top) and now: Defend, a Flame soldier's shot at a Tide hero](preview.jpg)

## How many were hidden

`lab/count.ts`: whole sieges up to the breach, twelve a row, every faction against every other, a stand-in for the hero.

| | Hidden shots at your hero, a siege | Hidden, of all shots |
| --- | --- | --- |
| Defend, 800 / 2000 trophies | 133 / 60 | 46 / 29% |
| Attack, 800 / 2000 trophies | 23 / 27 | 10 / 7% |

(The stand-in defends standing still before the gate. Somebody who keeps moving is shot at less.)

## How they look

- A bright head with a dim tail, drawn out along its way, in the thrower's colour: Stone short and thick, Tide and Flame darts,
  Gale a long thin cut. The dots of shots at soldiers get the same.
- A shot at your hero is a third larger, leaves a trail, and is never left out when many are in the air.
- Where one lands it bursts: sparks, drops, grit or streaks of wind.

## How it works

`watch.ts` notes the shots down as `SiegeMatch.blows` deals them. It does not send the siege's `thrown` event for them, because
other features fight with that (`elemental-terrain-reactions` wets and scorches the ground by it). `show.ts` hands them to
`SiegeWorld`, which flies them in the mesh it has for its dots, and draws all of them out. No mesh, material, shader, light or draw
call is added; about 0.8 KB of garbage a picture with 30 shots in the air.

`rules.ts` pure: every number (`SHOTS`, `LOOKS`) · `register.ts` the plugin · test: `tests/siege-visible-shots.vitest.ts`

- It wraps private methods of `SiegeMatch` and `SiegeWorld`; the test fails if one of them goes.
- The blow is still dealt as the shot is thrown, so it lands up to 0.2 s after the health went down. Dealing it as it lands (and
  letting it be dodged) would change the siege's rules.

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-visible-shots/lab/count.ts defender 800
npm run build && OUT=/tmp/shots node src/features/siege-visible-shots/lab/check.cjs   # SIZE=390x844, SIDE=attacker
```
