# Upgrade transitions

What the player sees and hears when a building, the city walls or the whole city goes up a level: timber scaffolding,
the element's dust, courses of stone flying into place while the new building rises, drums and horn, and a banner
("City Expanded to Level 2 — Outer Market District & +15 Soldiers Unlocked"). Not wired into the game.

![A building, all four factions](preview.jpg)

```ts
const upgrades = new CityUpgradeSequence({          // with the scene, before the shader warm-up
  scene, faction, ground: heightAt, tier: 'high',
  audio: this.audio,                                // the game's AudioBus: mute, sliders and voice budget hold
  reduceMotion: () => getSettings().reduceMotion,
})
// buy and save the upgrade first, then show it
upgrades.play({
  news: { kind: 'building', id: 'blacksmith', from: 1, to: 2 },
  sites: [siteOf(newForge, { before: oldForge, after: newForge })],
})
upgrades.update(dt)                                 // each frame
```

- **News**: `building` (its gains come from `economy/upgrades`), `walls` (`tier`, `unlocked`), `city` (`level`, `unlocked`,
  `soldiers`). For walls and cities the host says what is unlocked: nothing is made up here.
- **Sites**: `before` sinks and is left hidden, `after` rises to where it stands; both optional. `siteOf` measures one.
  Three / five / eight sites are worked on at once (low / medium / high), any others change over at once.
  Without sites, or without a `scene`, there is only the banner and the sound.
- **Hosts that grow their own city** leave out `before` and `after` and change it in `onSwap(seconds)`, under the thickest
  dust. For the city of `growth-tiers`:

  ```ts
  const delta = computeUnlockDelta(1, 2)
  upgrades.play({
    news: cityNews(delta), sites,
    onSwap: (seconds) => shell.upgradeTo(2, { seconds }),
    onDone: () => shell.finishUpgrade(),
  })
  ```

  For the walls of `fortification-tiers`: `onSwap: () => ring.setTier(tier)`.
- **Your own fanfare**: `onFanfare(faction, kind, sounds)` is called in place of the drums and horn.

## Never in the way

- Nothing waits for it. It takes no key, and the banner lets touches through; only Skip can be pressed.
- Skip, or `skip()`, ends it in that very call: the building stands, the banner is up, `onSwap` and `onDone` have run.
- The next upgrade ends the one before it. One bought within 12 s of another plays in 45% of the time, and the drums and
  horn sound at most every 5 s.
- `pace: () => 'full' | 'quick' | 'instant'` for a setting. Reduce Motion is `instant`.
- Full length: building 2.8 s, walls 3.4 s, city 4.4 s (`SECONDS`).

## Good to know

- **Dust** comes from the game's one pool of soft cards (`plumes()`), which is in the game's scene and stepped by the
  game. A city with a scene of its own makes its own `Plumes`, steps it and hands it in as `cards`; with none, everything
  but the dust shows.
- Three instanced meshes whatever is built, no lights, no files to load. No shadows on low.
- The level-up flight (`city-showcase`) and this can share a moment: start `play` from its `onGrow`.
- The banner stands under the progress bar; move it with the CSS variable `--ebup-top`. CSS prefix `ebup-`, z-index 42.

| File | What |
| --- | --- |
| `cityUpgradeSequence.ts` | The whole of one upgrade: order, pace, skipping, sounds |
| `scaffoldingEffect.ts` | Draws scaffolding and blocks, moves the buildings |
| `upgradeBannerToast.ts` | The banner and the Skip button |
| `plan.ts`, `news.ts`, `fanfare.ts` | Pure: the timing and every part's place, the words, the sounds |
| `dust.ts` | Each element's dust |

Look at it: `npm run dev`, then `/src/bases/city-expansion/upgrade-transitions/lab/`; pictures with `lab/shots.cjs`.

Test (not in `npm test` yet):
`node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/upgrade-transitions/upgrade-transitions.test.ts`
