# Elemental terrain reactions

Where two elements meet on the ground, the ground answers. `registry.ts` finds it by `register.ts`; nothing outside this
folder knows it. No page elements, no buttons, no CSS prefix, nothing stored: the fight's own moves set it off.

| Meet | What comes | What it does |
| --- | --- | --- |
| Tide + Flame | a cloud of steam that rises for 3 s | to look at |
| Stone + Gale | a squall of dust and grit, winding for 3 s | to look at |
| Flame + Gale | the fire fans out, 66 degrees to either side, 4 to 6 m far | one light lick of fire on the foes in it, once |
| Tide + Stone | a patch of mud, 4 s, dry again at the end | whoever wades in it is slowed, friend and foe |

Stone with Flame and Tide with Gale only pass each other.

## When two meet

An element lies where a move, a blow's burst, a turret's shot, a throw, a trap or a shell came down (1.3 s) and wherever a
wall, wave or stream stands or runs. In a siege and a raid
soldiers are of their side's element too: whoever stands in a strong one of the other side's has met it. Two of a pair that overlap make one zone. The same reaction rests for 2.4 s, any two are
0.3 s apart, and at most six lie there at once; none is cut short. The harder the two were, the larger it is.

| Fight | Elements | The slow | The lick |
| --- | --- | --- | --- |
| Duel (all team sizes, the Dojo) | both sides' moves and bursts | the game's own slow | 5 damage, through guards and parries like any blow |
| Attack, Defend (the War Gate's siege) | the hero's moves, champions, throws, turrets, traps | 42% off a soldier's or champion's way; the hero as in a duel | 12 on a soldier, 5 on the hero |
| Defend on the walkable city | cannon shells and throws, against the raiders' own element, their torches and their fire pots | the raid's own slow | 20 on a raider (of 180), and a moment of burning |

## Cost

- **At most two draw calls while something lies there, none otherwise**: one instanced mesh for all that flies, one for mud.
- 10 / 18 / 28 particles a zone on Low / Medium / High, fewer while frames run late (`LOAD_SHED`) and half with Reduce motion
  (which also stops the whirling). All of it is moved on the graphics card; only a new zone uploads anything.
- Marks, zones and particles are pools made with the fight. No lights and no textures of its own. Both programs are made
  behind the loading screen, or in the raid's first two pictures.
- Memory: the motion graph with the plugin at work in every tick stays under 6,000 bytes a tick (the test measures it).
- An error in here switches the feature off, not the fight.

Files: `register.ts` the plugin · `rules.ts` pairs, marks, zones (pure) · `moves.ts` the player's moves as marks · `fights.ts`
the three fights · `looks.ts` the two meshes · `shaders.ts` how each kind looks.

## Limits

- Trial, Trial 2 and the other modes are left as they are: Duel, Attack and Defend only.
- Which reactions can come is decided by who fights: Tide against Flame gives steam
  (in a siege a trap may bring a third element into it). Stone's walkable city is raided by
  Flame, so nothing comes of its shells there.
- In the siege's last stage, inside the walls, mud slows only the player's hero. In the walkable city's raid it does not slow the player.
- The Harmonist fights with all four elements: a burst in the foe's own element is taken for the foe's.
- The computer's fighters do not plan with it. An attacking army waits for its first order, and until then nothing meets.
- Not tried on a real phone.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/elemental-terrain-reactions/elemental-terrain-reactions.test.ts
```

`npm test` runs it through `tests/elemental-terrain-reactions.vitest.ts`. In the built game, `npm run build` first:

```bash
PART=duel EL=tide FOE=flame WANT=steam OUT=/tmp/reactions node src/features/elemental-terrain-reactions/lab/check.cjs
```

`PART=attack` / `defend` / `raid`, `WANT=squall` / `wildfire` / `mud`, `SIZE=390x844`, `QUALITY`, `CALM=1`.
