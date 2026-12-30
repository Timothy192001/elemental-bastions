# Enemy elemental fighters among the defenders

In the player's own attack on a base (War Gate, Attack) the defenders are no longer soldiers alone. Elemental fighters of
the base's element stand among them: on the wall walk, over the gate, with the squads before the wall and, where
`siege-bf-trench-lines` has dug them, in the trench bays. They cast at the player's army and at the player. From the
third wave an elite fighter leads them. Every one of them is a person of a soldier's height: no giant comes into this
siege. Defend, the walkable city's raids, Last Stand, 1v1, Fortress and every other mode are as they were.

| Element | Far (from 4-7 m out) | Near | The elite's third, below half its health |
| --- | --- | --- | --- |
| Flame | Ember Lance: a dart of fire on a marked disc | Flame Fan: a cone before them | Pyre Burst: a wide disc |
| Tide | Frost Shard: ice on a marked disc, a short stun | Tide Lash: a lane from their hands | Breaker: a long lane |
| Stone | Stone Spike: the ground breaks under the foe | Quake Step: a disc about their feet | Rift Line: a long lane |
| Gale | Wind Blade: a long, narrow lane | Gale Gust: a cone that throws | Squall: a wide cone |

- **Told first.** Every art marks the ground it will hit, and the mark fills up until it lands: 0.75-1.6 s, plus the
  flight. Whoever stands outside the mark when it fills, or is in the air, is not touched. The marks are the siege
  bosses' own (`BossGroundFx`), so they read like the champion's did.
- **The player's army** is struck as the match strikes it (`strikeAt`), a few soldiers each time at most. Soldiers beside a
  fighter strike back, and the army's bowmen shoot at those in reach (`FIGHTER.melee`, `FIGHTER.volley`).
- **The player** can strike them with fists and moves like any soldier. A heavy blow breaks a wind-up. No more than two
  fighters aim at the player at once; the elite always may.
- **The elite** comes with the third wave (35 s, 70 s or a breach, counted as `siege-champions` counts them), steps out
  before the gate and goes after the player or the foremost squad. Its health stands in the bar the match already has
  (`Stage3.foe`) while it is within 24 m of the player; on phones that bar is shown only then, with the classes
  `siege-champions` and `siege-champion-clearance` use, so it keeps its place in the compact HUD. No button is added;
  the announcer says when the fighters are seen, when the elite comes and when it falls.
- **No giants.** The third wave's champion of `siege-champions` (about 3.3-3.8 m) is held back in this siege: its
  `Encounter.step` does nothing for a match that has fighters. The enemy hero, drawn 18% larger until now, is drawn at a
  soldier's height (its figure's `scale`). The fighters and the elite are all at scale 1.
- **Inside the walls**, after a breach, whoever still stands holds the Plaza, the Gate Court, the Citadel, the Barracks
  and the Forge, and falls back to the Plaza or the Citadel as each is taken.

## How they look

Told apart from soldiers by stance, robe and element, not by size:

- **Stance:** the guard, fists up and breathing, where a soldier stands easy with what he carries; they carry no arms. A
  wind-up draws the blow back as long as the mark fills; it is let go as the art leaves.
- **Robe:** the stole of their order over the robe: a mantle on the shoulders, two ends down the front, a short cape,
  in a deep shade of their side's colour with a bright hem (`shapes.ts`).
- **Element:** in both hands (it swells through a wind-up), bits of it drifting about them (not on Low), a sigil under
  their feet, a faint glow of it on their armour; and what they throw flies with a trail from the game's own pools. In a
  wind-up the game's water, stone and air bits leave the hands toward the art, few of them: many, rising, wrapped the
  whole figure and made a person look like a spirit of the element.
- **Close up**, the nearest one, two or three of them on plain ground (Low, Medium, High) have the body the enemy hero
  has (`siege-enemy-hero`'s `HeroBody`): face, hands, a robe that swings, the motion library's blows of their element.
  On the wall walk and in a trench they stay the crowd's figures, whose feet would otherwise look for the field.

Everything is made and compiled with the siege, behind the loading screen; a fight changes matrices, colours and counts.
Six instanced draws and the ground marks; no light is added.

## Files

| File | What |
| --- | --- |
| `rules.ts` | pure: every number, the arts, the places, the waves |
| `cadre.ts` | one siege's fighters: where they go, whom they cast at, what lands; no page, no Three |
| `looks.ts`, `shapes.ts` | what is seen and heard |
| `bodies.ts` | the close-up bodies, passed from fighter to fighter |
| `siblings.ts` | what `siege-champions`, `siege-enemy-hero` and `siege-bf-trench-lines` lend, by path; any may be missing |
| `register.ts` | the plugin |
| `lab/play.ts`, `lab/balance.ts` | whole sieges without a picture: `balance.ts [attackers] [seeds] [trophies] [kinds]` |
| `lab/check.cjs` | the built game: `SIZE=844x390 OUT=<folder> node .../lab/check.cjs` |

## How it joins the game

`joinSieges` brings a `Cadre` to every siege the player attacks; it is stepped on the siege's own clock. For that match it
lays itself over `heroTargets` and `strikeAt` and gives both back when it goes. `Stage3.prototype` `init`, `ready`, `draw`,
`dispose` and the `foe` getter are wrapped while the plugin is mounted, as are `MotionStage.prototype.ready` and
`CharacterFlair.prototype.body` (to meet the game's own helpers, as `siege-enemy-hero` does). Private parts read by name:
`Stage3`'s `h` and `cut`, `SiegeMatch`'s `figs`, `BossGroundFx`'s `next`, `time` and `when`, and, to tell that nothing is on
the ground (its frame allocates, so it is not run then and is brought up to time before the next mark), its `slots`,
`spikeList`, `chunkList`, `waves` and `boltLeft`; the test fails if they change.

A picture allocates nothing of its own in the hot paths: every matrix is written straight into the instance arrays from
fixed `Float64Array`s (`looks.ts`, `T`), since a number handed to a call that is not inlined is boxed.

## Checks

```bash
npx vitest run tests/siege-bf-enemy-elemental-fighters.vitest.ts
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-bf-enemy-elemental-fighters/lab/balance.ts all 2 2000
npm run build && SIZE=844x390 OUT=shots/ebef node src/features/siege-bf-enemy-elemental-fighters/lab/check.cjs
```
