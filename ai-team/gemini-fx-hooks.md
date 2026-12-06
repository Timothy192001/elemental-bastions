Gemini hook list (from t380u), comments trimmed:
1. import { FxBus } from './fx.ts'; field `private fx = new FxBus(this.scene)` after `private scene = new THREE.Scene()`.
2. In updateSim near `this.expireArt(dt)` / `this.updatePulses(dt)` / `this.tickSpawns(dt)`: add `this.fx.update(dt)` (it may run during 'ending' too).
3. castBulwark after spawnPulse(x, z, ...): `this.fx.cast('earth', x, z, player.yaw)`
   castBurst after spawnPulse: `this.fx.cast('fire', player.x, player.z, player.yaw)`
   castGale after spawnPulse: `this.fx.cast('air', player.x, player.z, player.yaw)`
   castTide after spawnPulse: `this.fx.cast('water', player.x, player.z, player.yaw)`
4. hurtFighter, after `this.popup(victim.x, 1.8, victim.z, strike.damage, attacker?.faction ?? victim.faction)` / `this.audio.hit()`: `this.fx.hit(victim.x, 1.2, victim.z, ELEMENTS[attacker?.faction ?? victim.faction].accent)`
5. hurtCore, after `this.popup(LAYOUTS[id].x, 2.6, LAYOUTS[id].z, amount, attacker.faction)` / `this.audio.core()`: `this.fx.coreHit(LAYOUTS[id].x, LAYOUTS[id].z, ELEMENTS[id].accent)`
   shatter, after `nodes.rubble.visible = true` / `this.audio.shatter()`: `this.fx.coreShatter(LAYOUTS[id].x, LAYOUTS[id].z, ELEMENTS[id].accent)`
Cost: 1 draw call, 400 points, one 400-iteration loop per frame.
