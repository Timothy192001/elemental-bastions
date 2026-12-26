# Siege champions

In the War Gate's sieges, Attack and Defend, the enemy's champion comes with the third wave.

| Faction | Champion | Health (level 1) | How it fights |
| --- | --- | --- | --- |
| Tide | Tide Warden | 1900 | wears one down with marked frost and water |
| Stone | Stone Colossus | 2200 | the largest, slowest and hardest |
| Flame | Flame Warlord | 1800 | presses |
| Gale | Gale Tempest | 1550 | the smallest and quickest |

- **Strikes** are told first: the ground they will hit is marked and fills up. Two from the start, a third once it is enraged.
- **Aura**: a faint halo and twelve small pieces of its element, two draw calls, slower with Reduce motion.
- **Health** stands in the bar the match already has (`#ebw-bar`). `phone-hud.ts` hides that bar on phones, so it is shown
  there while a champion stands, and only then (`register.ts` `CSS`). No button is added.

## The third wave

A siege counts no waves of its own, so `rules.ts` `waveOf` does. The second begins after 35 s of fighting or once 15% of the
attackers have fallen, the third after 70 s or 34%. A breach is the third in any case, so no siege goes by without a champion.

The walkable city's Defend raid is left alone: `integration/city-defense` already has champions of its own.

## Files

| File | What |
| --- | --- |
| `rules.ts` | pure: every number, the waves, the strikes (those of `faction-siege-bosses`, in a champion's size) |
| `encounter.ts` | one siege's champion: when it comes, who it strikes, who strikes it. No page, no Three |
| `body.ts`, `aura.ts` | what is drawn; loaded as a siege starts and compiled before it comes |
| `register.ts` | the plugin |
| `lab/play.ts`, `lab/balance.ts` | whole sieges without a picture: `balance.ts <attacker> [seeds] [trophies]` |
| `lab/check.cjs` | the built game: `SIDE=defender OWN=stone FOE=flame SIZE=390x844 OUT=<folder> node .../lab/check.cjs` |

## How it joins the game

`joinSieges` steps it on the siege's own clock. The champion is not one of the match's soldiers: for the one match it lays
itself over `heroTargets` and `strikeAt`, and gives both back when it goes. `Stage3.prototype.foe`, which fills the bar, is
wrapped while the plugin is mounted and given back after.

## Balance

24 sieges, computer against computer. The attackers' wins: 15 without a champion; 13 (left alone) and 14 (fought) when the
player attacks; 21 (left alone) and 16 (fought) when the player defends. So it can be ignored, at a price.

## Limits

- The motion graph is not touched. The champion's own rules keep about 3 KB a tick; the test fails at 6,000 bytes.
- Frame rates on a real phone have not been measured.
- `tests/siege-champions.vitest.ts` runs `siege-champions.test.ts`, so `package.json` needs no change.
