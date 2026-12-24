# Walk-up army cutscene (EB 3.2)

The hero and their army walk up to the enemy gate: 8 seconds (6-10 with `seconds`), Skip after 1 second, and then the
player has the hero. Import from `index.ts`.

| Shot | At (of 8 s) | What |
| --- | --- | --- |
| `march` | 0 | low in front of the hero, the ranks and banners behind |
| `banners` | 2.5 | along the ranks from the side |
| `walls` | 4.1 | rising in front of the enemy gate, from one turret to the other; "Siege of \<base name\>" |
| `stance` | 5.8 | the hero's ready stance with its element (`src/character/stances`), the army at rest behind |
| `behind` | 7.3 | down to the game's own camera |

The army is the game's crowd and squad banners, the drums and horn its battle events, the music its soundtrack with
every drum in (`WAR_DRUMS`), the bars the frame of `cinematic.ts`. With Reduce motion the shots are cuts between still
pictures. Skip, Escape, Enter, Space, and A on a controller all skip; nothing else reaches the game while it plays.

## Wiring (tried in `game.ts` as written here)

```ts
// at the start of a siege, behind the loading screen, with this.phase = 'intro' (also with Reduce motion)
this.siegeCut = new SiegeCutscene({
  scene: this.scene, camera: this.camera, crowd: this.crowd, hero: player, faction, baseName,
  stage: { hero: { x, z }, gate: { x, z }, wallHeight, turrets }, // turrets: { x, y (over the ground), z }
  ground: surfaceAt, audio: this.audio, music: this.music, reduceMotion: this.reduceMotion,
  gameCamera: (eye, look) => { this.camYaw = player.yaw; this.fillCircles(); eye.copy(this.desiredCamera().pos); look.copy(this.lookTarget) },
  onEnd: () => { this.siegeCut = null; this.introT = 100; this.finishIntro(player) }, // 100: no 3-2-1 after it
})
await this.siegeCut.ready // the army's figures: wait for them under the loading screen
```

1. `updateIntro`, after the `player` check: `if (this.siegeCut) return this.siegeCut.update(dt)`
2. `updateVisuals`, before `this.crowd.end()`: `this.siegeCut?.draw()`
3. `this.flair.frame(...)`: `count: this.siegeCut ? this.siegeCut.count : <as it is>` (this strikes the ready stance)
4. Leaving the match while it plays: `this.siegeCut?.dispose()`

- **The siege's own clock (EB 3.1)** has an opening of 6 s. Do not step it while this plays; send `{ type: 'skip-scene' }`
  from `onEnd`.
- **The army is only drawn while it plays.** Put the real squads where it stood: `armySpots(stage, 30)`, or give their
  spots as `army` and they halt there. Keep the real squads out of sight until `onEnd`.
- **The field (EB 3.3):** hero `(0, -58)`, gate `(0, 50)`, its `wall.height` as `wallHeight`; its turrets' `height` is `y`.
  The hero comes from about 7 m further back, the last rank from about 18 m.

## Tests

`cutscene.test.ts` (to be added to `npm test`):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/siege/cutscene/cutscene.test.ts
```
