# City people (OV-11)

The Blacksmith, Drill Sergeant, Market Master, Wall Scout and citizens of a base: a day of their own, words for the
player, and five small jobs a day. Import from `index.ts` only.

```ts
import { CityNpcLifeController, payBounty, type BountyState } from './bases/city-expansion/npc-life/index.ts'

const life = new CityNpcLifeController({
  faction: 'flame', seed: 1, quality: phone ? 'low' : 'high', parent: screenElement,
  host: {
    read: () => ({ news: { baseLevel, sieges: [{ won: true, at: Date.now() }], wallsMaxed: false }, bounties: save.bounties }),
    commit(bounties, reward) { /* store both or neither; false when nothing was stored */ },
  },
})
scene.add(life.group)            // walker points: life.interactions, onInteract: (id) => life.interactWithNpc(id)
life.update(dt, walker.state)    // each frame, after the walker; life.keepApart(walker.state) stops walking through people
life.record('squad-trained')     // whenever the player did something
life.dispose()
```

- **Events the game reports** with `record(event, amount = 1)`: `squad-trained`, `dummy-struck`, `market-trade`,
  `gear-forged`, `wall-upgraded`, `building-upgraded`. Until the game reports one, its job cannot be finished. Walking the
  districts, standing at the lookout posts and meeting citizens are seen here.
- **One `BountyState` per player**, not per city or faction: keep it once in the save, or every city gives its own five.
  `normalizeBounties` makes a damaged one safe; `read` may hand over anything.
- **A Skill Point** (one of the five jobs a day has one) is paid by `payBounty` as Mastery insight, within Mastery's own
  lifetime limit. Gold and essence stop at the `caps` given.
- **The talk** is a dialog over `parent` (positioned, covering the view). Hold the walker still while `life.talking`.
- **Another city**: `position` and `yaw` place it; a base with other streets passes its `layout`, or a `CitySite`.
- **Bodies** are the faction's own fighters from `public/models/forge`, thinned to size in a worker (`collapse.ts`), in
  everyday poses (`poses.ts`) baked to bone matrices and drawn instanced: 10 people on `low` are 24 to 33 draw calls and
  45,000 to 75,000 triangles, shadows not counted. The people appear when `life.ready` resolves; the rules run at once.
  `dispose()` frees all this module made; the fighters' own textures stay in the game's shared store (`motion-loader.ts`).

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/npc-life/npc-life.test.ts`
Look at them: `npm run dev`, then `/src/bases/city-expansion/npc-life/lab/?faction=tide&seed=2&low=1`; pictures `lab/shots.cjs`.
