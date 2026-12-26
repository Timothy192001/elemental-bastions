# Boss weak points

A siege champion that has just struck stands open for a second or two. That moment can now be seen, and is worth using.
A plugin (`AGENTS.md`): nothing outside this folder was changed but its test in `tests/`. No button, nothing on the page.

| | |
| --- | --- |
| **At its breast** | a core of the champion's element glows: a shard of ice (Tide), a hewn stone (Stone), a flame (Flame), whirling rings (Gale), with a gold clock round it that runs out |
| **On the ground** | the stagger ring. Inner band: how far its stance is worn down; full, it breaks. Gold edge: the time left, closing in. Its rim is about where fists reach it |
| **A blow of yours** | in the window it wears the stance down twice as fast and does 20% more damage; core and ring flash |
| **Its stance breaks** | a wave of gold runs out over the ring, and both stay lit while it is broken. All blows count 40% more then: that is the champion's own rule, and nothing is added to it |

It opens 0.15 s after the slam. In one window at most half a stance is given on top, so a fresh one is not broken by one
opening alone. Every number is in `rules.ts` (`WEAK`).

## Where

Every champion with the body `SiegeBoss`: those of the walkable city's Defend (`siege-champion-bosses`, and the greater one of
the last wave in `combat-siege`) and those of the War Gate's sieges, Attack and Defend (`siege-champions`).

Only the player's own blows are rewarded: moves and fists in a siege, throws from the wall and blows by hand in the raid.
Cannons, traps, garrison and soldiers do what they always did.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin; all that is in the first download |
| `rules.ts` | pure: when it is open, what a blow is worth |
| `watch.ts` | stands beside `SiegeBoss` and `SiegeBossFight`, and knows whose blow it is; all undone when unmounted |
| `looks.ts` | the core and the ring: two meshes, two programs |

## What it costs

Two draw calls while it is open, none otherwise; no light. Its two programs are made as a raid or siege begins. The ring is laid
on the ground once a window. The motion graph with this at work in every tick: about 4,600 bytes a tick (the graph alone 4,500,
limit 6,000). With Reduce motion nothing spins or runs out, and flashes are faint.

## Limits

- `struck` in `CityDefense` and `ground` in `SiegeBoss` are private and reached by name. If they go, throws are not rewarded, or
  the ring lies flat at 0.
- A cannon that the player aims counts as a cannon: a blow does not say who aimed it.
- The War Gate champions' balance (`siege-champions/lab/balance.ts`) was measured without this.
- Not tried on a real phone.

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/boss-weakpoint-telegraphs/boss-weakpoint-telegraphs.test.ts
```

`tests/boss-weakpoint-telegraphs.vitest.ts` runs it in `npm test`. In the built game (`npm run build` first):

```bash
FIGHT=raid SIZE=390x844 OWN=stone OUT=/tmp/weak node src/features/boss-weakpoint-telegraphs/lab/check.cjs
```

`FIGHT=siege` for the War Gate (`FOE` is the enemy's faction).
