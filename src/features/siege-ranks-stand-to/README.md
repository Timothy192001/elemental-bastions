# Ranks standing to

In a base siege (Attack and Defend at the War Gate) a soldier kept a boxer's crouch, fists before the face, for as long as an
enemy was within 24 m. In an attack the enemy's outer guard stands that near to your camp, so your whole army waited in one and
the same crouch. Now they stand up straight with their weapon in hand and keep an eye on the enemy. No button and nothing on the
page.

![Above: before (left) and now. Below: now, from close by](preview.jpg)

| When | What a soldier does |
| --- | --- |
| an enemy in sight, nobody coming | stands to, one after the other within about two seconds |
| an enemy within 8.5 m, or one on the move within 16 m | the guard is up (and comes down again once nobody is within 11 m) |
| a blow taken or struck | the guard, and for 4 s after |
| nobody in sight, a win, a loss | at ease, a cheer, a hanging head: `siege-ranks-at-ease`, as before |
| a raised shield (Shield March) | as before |

- **Two ways to stand:** the weapon at the side and the other arm loose, or both hands on the shaft (spears and mauls only).
- **Nobody in step:** each breathes, shifts their weight and looks to a neighbour at their own pace.
- **The line beside your hero too:** `siege-bf-player-in-line` braces them while the hero stands still; they stand to until
  somebody comes.
- **Both armies.** Looks only: reach, damage, health, orders and who wins are the siege's own and are only read. Champions and
  heroes stand as before.

## How

As `siege-ranks-at-ease`, whose tools it uses: as a siege begins, a fighter of each of the two elements stands in the figures,
made from the game's own guard and calm stance, and their pictures go into the crowd's texture behind those that are there. While
one soldier is drawn, the crowd's `punch` is the figure they stand in.

`rules.ts` pure: who stands to, and when · `poses.ts` pure: the figures · `bake.ts` into the texture · `register.ts` the plugin:
`Stage3`'s `init`, `draw`, `figure` and `dispose` and `Bearing.step` of `siege-ranks-at-ease` are wrapped, and given back ·
`lab/` all figures on a sheet, and the check in the built game

`siege-ranks-at-ease` only gained `export`s and a split of `sitterFor` into `modelFor`; it does what it did.

## What it costs

- No mesh, light, shader or draw call; about 1.7 KB of garbage a picture for 120 soldiers.
- Memory: 48 pictures, some 2.3 MB of texture for each of the two armies, taken with an element's first siege and kept.

## Limits

- **Defend hardly changes.** A squad of your outer guard still crouches there for a while with nobody within 29 m, with this feature
  and without it. Why is not known yet; `SIDE=defender` of the check fails on it, in both builds.
- Until the figures are there (a moment after the first siege of an element begins) soldiers keep the old guard.
- Only base sieges, and only the soldiers the siege draws through its crowd: the distant scenery ranks are not touched.
- Who stood to goes on so when the last enemy in sight has gone, until their next step.
- It reads `Crowd`'s and `Stage3`'s own fields, as `siege-ranks-at-ease` does; the test fails if they change.

## Checks

```bash
npx vitest run tests/siege-ranks-stand-to.vitest.ts     # in `npm test`
npm run build && OUT=shots/stand-to node src/features/siege-ranks-stand-to/lab/check.cjs   # SIZE=390x844, OWN=tide FOE=gale
```

`npm run dev`, then `/src/features/siege-ranks-stand-to/lab/?el=water&yaw=35&hand=0` draws every figure of an element.
