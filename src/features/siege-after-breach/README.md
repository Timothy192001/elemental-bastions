# Orders behind the wall

Three more orders for an **Attack** at the War Gate, for the fight inside the enemy's base. Until now every order in there sent
the squads to the Plaza, the Citadel, the hero or back to the gate. Nobody could be sent to the Workshop, which feeds the inner
guns, or to the Training Ground, where the defenders' help comes from, though both can be taken and both matter.

| Order | Key (tray open) | Taken before the Plaza | What it does |
| --- | --- | --- | --- |
| **Quiet Guns** | 7 | the Workshop | the inner guns fire half as fast |
| **Cut Off Help** | 8 | the Training Ground | no more help comes out of it |
| **Split Up** | 9 | both, half the squads each; who is done helps the others | both |

- **No button is added.** They are in the Orders tray behind More, in the place of the plans before the wall
  (`siege-battle-plans`), which cannot be given in here; the tray is no taller than it was. A tap gives one and shuts the tray.
- Once the place is ours everybody storms on by themselves. The announcer says one line at each turn.
- On a phone the champion's bar is out of sight while the tray is open in here: held upright it ran across the tiles.
- **The player's own word always wins**: an order to everybody ends it, one to a single squad takes that squad out.
- With under 70 s left a detour is given up, and none can be begun. The tray says why when one cannot be had: the place is ours
  already, no gun stands any more, too late, one squad only.
- A squad that comes up from the reserve goes along. The hero counts in a place as ever, so standing in it helps.
- Only for the player's own attack. Nobody's health, blows or pace change; without one of the three a siege is fought as it was.

## Is it worth it?

`lab/balance.ts`: 24 whole sieges each, every faction against every other, the field army and the War Gate's waves included,
a stand-in for the hero beside a squad. "Stronger" is a base of 2400 trophies attacked by an army of 1200.

| | Won (800 / 2000 trophies / stronger) | Seconds inside | Own soldiers left |
| --- | --- | --- | --- |
| Charge, straight on | 23 / 22 / 16 | 86 / 81 / 76 | 62 / 63 / 48% |
| Quiet Guns | 24 / 21 / 18 | 92 / 98 / 100 | 72 / 67 / 56% |
| Cut Off Help | 24 / 19 / 18 | 90 / 91 / 86 | 67 / 61 / 55% |
| Split Up | 24 / 22 / 18 | 91 / 98 / 91 | 70 / 61 / 58% |

They cost 4 to 24 s; soldiers are saved in easy sieges and against a stronger base, none to speak of at 2000 trophies. With 24 sieges a
number, two or three wins more or less mean nothing. Tried and left out: gathering all at the gate or on the Plaza before going
on (slower, nobody saved), half of them on the core and half in the Citadel (no difference). A stand-in is no player: how it
feels has to be tried.

## Files

`register.ts` the plugin · `rules.ts` pure: every number and word (`STREETS`, `DETOURS`) · `siege.ts` pure: one siege's detours,
by `joinSieges` · `tiles.ts` the tiles (`ebib-` CSS), laid into `orders-drawer`'s tray

The folder's name matters: features are mounted by name, and this one has to hear the keys 7 to 9 before `siege-battle-plans`.
The test holds that.

## Checks

```bash
npx vitest run tests/siege-after-breach.vitest.ts   # in `npm test`
npm run build && SIZE=390x844 OUT=<folder> node src/features/siege-after-breach/lab/check.cjs   # SIZE=844x390
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-after-breach/lab/balance.ts guns 2 800   # charge, help, split
```

About 0.2 KB of garbage a tick. Nothing is drawn; frame rates on a real phone have not been measured.
