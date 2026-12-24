# Siege Champions (EB OV-72)

A towering mini-boss for each faction, for the last waves of a siege defense: body, attacks told on the ground,
health bar and reward. **Nothing in the game uses this folder yet**: it only exports.

![The four champions: warning, then blow](preview.jpg)

| Faction | Champion | Shape | First half | Below half health |
| --- | --- | --- | --- | --- |
| Tide | Glacier Warden | tower shield, long ice axe, crown of ice | Glacier Slam (disc), Rime Fissure (running lane) | Winter's Eye (ring; safe at its feet) |
| Stone | Granite Juggernaut | a walking hill, huge fists, no weapon | Hammerfall (disc), Quake Step (disc round it) | Mountain's Echo (three rings, one after another) |
| Flame | Obsidian Warlord | horned, spiked, cracked obsidian, great cleaver | Obsidian Cleaver (disc), Pyre Sweep (cone) | Crown of Cinders (eight discs) |
| Gale | Tempest Master | slim, masked, halo of storm drums, staff | Thunderfall (leap, disc), Razor Gale (narrow cone) | Eye of the Tempest (ring, then its middle) |

- The ground that is marked is the ground that is hit: one `BossZone` is both drawn and tested. Off it, or in the air: safe.
- A light runs out over the marked ground and reaches its rim as the blow lands.
- Fast damage fills the thin bar under its health; when it is full its stance breaks: the attack is lost and it takes more.
- At half health it roars once, then attacks sooner and adds its third attack.

## Use

```ts
import { createSiegeBoss, isBossWave } from 'src/bases/city-expansion/faction-siege-bosses'

if (isBossWave(wave, waves)) {                       // the last wave; `waves` null (endless): every fifth
  boss = createSiegeBoss({
    scene, hud: document.getElementById('hud'),      // no `hud`: no bar
    faction: attacker, level, x, z, yaw, seed,
    goal: gate,                                      // where it walks while nobody is near
    ground: heightAt,                                // height of the ground
    collide: (p, r) => match.collide(p, r, true),    // may move p
    detail: 'medium',                                // low / medium / high
    onDefeat: (r) => pay(r.loot),                    // once: gold, essence, skillPoints, soldiers; r.flawless
  })
  await boss.warm(renderer, camera, scene, post.sceneTarget()) // before it walks in, so that it does not stall
}
// every tick; `targets` are { id, kind: 'hero' | 'guard' | 'wall', x, z, r, airborne? }
for (const e of boss.update(dt, targets)) {
  if (e.type === 'hit') deal(e.target.id, e.damage, e.knock, e.effect, e.effectTime, e.fromX, e.fromZ)
}
boss.hurt(damage)                                    // a blow on it; returns what it took
if (boss.gone) boss.dispose()
```

Other events for sound, shake and calls: `enter`, `footfall`, `telegraph`, `cancelled`, `impact`, `enraged`, `broken`,
`defeated`, `gone`. This folder makes no sound itself.

For the base siege (`src/bases/integration/stage3/`): targets come from the defenders' hero, squads and walls, `hit`s go to the
match, and the boss has to be added to what a hero can strike (`SiegeMatch.heroTargets` / `strikeAt`). A match there has no
numbered waves today, so whoever joins it also decides when the champion comes.

Damage is on the siege's scale (a soldier has about 100 health): change `BOSS` and `BOSS_ATTACKS` there. The bar stands where
the warlord's boss bar does; set `--ebsb-top` to move it, and do not show both.

## Files

| File | |
| --- | --- |
| `bossConfig.ts` | pure: names, sizes, health, reward, `isBossWave` |
| `bossAttackPatterns.ts` | pure, seeded: zones, the twelve attacks, `SiegeBossFight` |
| `bossRig.ts` | skeleton and movement, posed in code |
| `bossSmithy.ts`, `bossMaterials.ts`, `siegeBossMeshes.ts` | shapes, surfaces, the four bodies |
| `bossGroundFx.ts` | warnings, bursts and scars on the ground |
| `bossHealthHud.ts` | the bar (`ebsb-` CSS) |
| `index.ts` | `createSiegeBoss`, and everything above |
| `lab/` | dev only: `npm run dev`, then `/src/bases/city-expansion/faction-siege-bosses/lab/` (`lab.fight('tide'); lab.play()`) |

## Cost

One champion with its effects: about 15 draw calls with its shadow, under 0.1 ms of script a tick on a desktop processor.
Triangles: 21-27k (low), 37-44k (medium), 58-77k (high). No lights of its own. Fire and smoke come from the game's `plumes()`.

## Test

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/faction-siege-bosses/faction-siege-bosses.test.ts
```

It is not in `npm test` yet (this work was not to touch `package.json`): add that line to the `test` script when it is joined.
