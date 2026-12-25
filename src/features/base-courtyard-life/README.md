# Life in the starter base's corners

Something goes on in each of the four corners of the starter base's yard, and the middle stays open for walking. Nothing
is added to the page: no button, no note, no storage key, no CSS prefix.

| Corner | What goes on |
| --- | --- |
| Training yard | Recruits spar: a bow, circling, a bout one leads and the other answers (jab and parry, cross and block, front kick and step back, swing and duck, jab and counter), the same with the parts swapped, and a breath. Every blow stops at the guard. |
| Small market | A carter pulls a two-wheeled handcart round between the stalls and the store by the gate wall, sets it down at each and sees to the load. A trader looks after the goods by the stalls. |
| Watchtower | A scout keeps a lookout on the deck: at the rail, a hand over the eyes, pointing, and a wave to the scout below, who walks between two posts, looks up and waves back. |
| Forge | A supplier counts the coal and iron that wait to be fetched in. |

- **Only in the starter base** (the outpost). The Giant City has crowds of its own, and while the walls are held nobody
  is about.
- **Out of the way.** Everybody keeps at least 13.4 m from the avenue, off the building plots and away from doors. The
  player steps round them as round all townsfolk; a pair or a trader greets who comes near, for five seconds, and then
  goes on, so one can stand and watch. The cart waits for whoever is before it.
- **The look** is the townsfolk's own system (`living-citizens`), so `hero-grade-npcs` dresses these people and
  `npc-citizen-natural-gait` walks them without either being named here. The cart and the goods are built with the street
  props' kit and drawn with their one material: no new texture, shader or light.
- **Whatever else is built.** Places are looked for among what is solid, and again when that changes: a pair moves to
  another of five places, the cart takes a smaller round, and what has no room is left out. The chosen places go into
  the plan's list of waypoints (`courtyard-life-…`), so the crowd and the other features keep clear of them.

## Cost

| Quality | People | Draw calls (their own; the sun's shadow adds as many) |
| --- | --- | --- |
| low (phones) | 5: a pair, a lookout, the carter, the supplier | at most 7, no shadows |
| medium | 7: also the scout below and the trader | at most 7 |
| high | 9: also a second pair | at most 7 |

Rules and poses take about 0.1 ms a frame on a computer. Figures far off are posed every third frame and drawn in their
light version, as all townsfolk are.

## Files

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: meets the city and its walker as they take their steps, as `city-npc-crowds` does |
| `rules.ts` | Pure: who and how many, places, the cart's round |
| `spar.ts` | Pure: the sparring round, as body shapes over time |
| `poses.ts` | Pure: sparring, lookout and cart poses for the townsfolk's skeleton |
| `cast.ts` | The bodies: the townsfolk's system with our mind and poses in it |
| `goods.ts` | The cart, its wheels and the heaps |
| `life.ts` | One yard's whole: who does what now, what is solid |

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-courtyard-life/base-courtyard-life.test.ts
```

In the running game (`npm run dev` first; start it again after an edit, or the check and the page hold two copies of the
module): `FACTION=tide node src/features/base-courtyard-life/lab/check.cjs`, with `PHONE=1`, `PHONE=up`, `QUALITY=high`, or
`OUT=<folder>` for pictures.

`package.json` is not touched here. To have the test run with `npm test`, add the command above to `test:construction`.
