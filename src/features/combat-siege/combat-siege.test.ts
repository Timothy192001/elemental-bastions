// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-siege/combat-siege.test.ts
// Every adapter goes on, does its work and leaves nothing behind, through `register.ts` as the host drives it.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { RAID } from '../../bases/integration/city-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { ACT_KEYS } from './controls.ts'
import { ChampionAdapter, CHAMPION } from './adapters/champion.ts'
import { ComboAdapter } from './adapters/combo.ts'
import { FeelAdapter } from './adapters/feel.ts'
import { FlipsAdapter } from './adapters/flips.ts'
import { GuardAdapter } from './adapters/guard.ts'
import { SurgeAdapter } from './adapters/surge.ts'
import { TRAP_SPOTS, TrapsAdapter } from './adapters/traps.ts'
import { WavesAdapter, muster } from './adapters/waves.ts'
import plugin, { load, running } from './register.ts'
import type { FightStage } from './runtime.ts'
import { fakeCity, fakeGame, fakePage, FakeElement, type City, type FakeGame } from './testing.ts'
import type { Act, Adapter } from './types.ts'

const { window } = fakePage()
const DT = 1 / 60
const own = BaseHero.prototype.update
const names = (s: FightStage): string => s.adapters.map((a) => a.id).sort().join(' ')
const get = <T extends Adapter>(s: FightStage, of: new (...a: never[]) => T): T => {
  const a = s.adapters.find((o) => o instanceof of)
  assert.ok(a, `${of.name} is on`)
  return a as T
}
const key = (act: Act, type: 'keydown' | 'keyup' = 'keydown'): void => window.send(type, { code: ACT_KEYS[act].code, repeat: false })
const tap = (act: Act): void => {
  key(act)
  key(act, 'keyup')
}

assert.equal(plugin.id, 'combat-siege')
assert.equal(typeof plugin.label, 'string')

/** Mounted and loaded, with the fight on and everybody arrived. */
async function start(ctx: object, step: () => void = () => undefined): Promise<{ stage: FightStage; stop: () => void }> {
  const stop = plugin.mount!(ctx) as () => void
  assert.equal(running(), null, 'nothing runs before there is a fight')
  plugin.update!(ctx, DT)
  await load()
  for (let i = 0; i < 12; i++) {
    step()
    plugin.update!(ctx, DT)
  }
  const stage = running()!.stage!
  assert.ok(stage.complete)
  assert.deepEqual(stage.failed, [])
  return { stage, stop }
}

// ---- not a fight of ours: nothing is touched ----
{
  const game = fakeGame('siege')
  plugin.update!({ game }, DT)
  assert.equal(running(), null, 'not before it is mounted')
  const stop = plugin.mount!({ game }) as () => void
  for (let i = 0; i < 5; i++) plugin.update!({ game }, DT)
  assert.equal(running(), null, 'a siege of the game is not even loaded for')
  await load()
  for (const ctx of [{ game }, {}, null, { game: { phase: 'play' } }]) plugin.update!(ctx, DT)
  game.mode.id = 'trial2'
  game.phase = 'menu'
  plugin.update!({ game }, DT)
  for (const bad of [0, -1, Number.NaN]) plugin.update!({ game }, bad)
  assert.equal(game.scene.children.length, 0)
  assert.equal(window.listening, 0)
  stop()
}

// ---- Trial 2 ----
const land = (g: FakeGame, who: 'me' | 'foe', step: number): void => {
  const f = g[who]
  if (who === 'me') f.combo = { step, t: 1 }
  else [f.swing, f.swingStep] = [1, step]
  g.land(g[who === 'me' ? 'foe' : 'me'])
}
{
  const hud = new FakeElement('hud')
  const game = fakeGame('trial2', hud)
  const ctx = { game }
  const body = JSON.stringify([game.me.mv, game.foe.mv])
  const { stage, stop } = await start(ctx)
  assert.equal(names(stage), 'combo-chains counter-guard flips-and-cloth surge-ultimates trails-and-sparks')
  assert.equal(game.scene.children.length, 1, 'all of it hangs from one group')
  assert.equal(BaseHero.prototype.update, own, 'no body is reached into in a match')
  assert.equal(game.scene.onBeforeRender, new THREE.Scene().onBeforeRender, 'nor its picture')

  // the last blow of a chain, the player's and the foe's; the four before it bring nothing
  const combo = get(stage, ComboAdapter)
  land(game, 'me', 3)
  plugin.update!(ctx, DT)
  assert.equal(combo.finishers.live, 0)
  land(game, 'me', 4)
  plugin.update!(ctx, DT)
  assert.equal(combo.finishers.live, 1)
  plugin.update!(ctx, DT)
  assert.equal(combo.finishers.live, 1, 'once a finisher')
  land(game, 'foe', 4)
  plugin.update!(ctx, DT)
  assert.equal(combo.finishers.live, 2)
  assert.equal(game.blows.length, 0, 'it is only looked at: the blow was the game’s')

  // a parry
  const guard = get(stage, GuardAdapter)
  assert.equal(guard.vfx.idle, true)
  game.me.parries++
  plugin.update!(ctx, DT)
  assert.equal(guard.vfx.idle, false)

  // a flip, up and down again
  const dust = get(stage, FlipsAdapter).dust.object
  assert.equal(dust.geometry.drawRange.count, 0)
  game.foe.mv.flipT = 0.1
  game.foe.mv.flipDir = 'left'
  game.foe.mv.grounded = false
  plugin.update!(ctx, DT)
  assert.equal(get(stage, FeelAdapter).juice!.trails.info().fighters, 1, 'a foe’s flip has a ribbon (the player’s is the game’s)')
  game.foe.mv.flipT = -1
  plugin.update!(ctx, DT)
  assert.equal(dust.geometry.drawRange.count, 0, 'not yet down')
  game.foe.mv.grounded = true
  plugin.update!(ctx, DT)
  assert.ok(dust.geometry.drawRange.count > 0)

  // the gauge fills with blows, stands still in a pause, and pays for one ultimate
  const { surge } = get(stage, SurgeAdapter)
  const was = surge.meter.share
  assert.ok(was > 0)
  game.paused = true
  game.foe.hitsN++
  tap('surge')
  plugin.update!(ctx, DT)
  assert.equal(surge.meter.share, was)
  game.paused = false
  for (let i = 0; i < 40 && !surge.meter.ready; i++) {
    land(game, 'me', i % 4)
    for (let k = 0; k < 10; k++) plugin.update!(ctx, DT)
  }
  assert.ok(surge.meter.ready, 'some twenty blows fill it')
  assert.equal(surge.busy, false)
  tap('surge')
  for (let i = 0; i < 150; i++) plugin.update!(ctx, DT)
  assert.equal(game.blows.length, 1, 'it strikes once')
  const [blow] = game.blows
  assert.equal(blow.victim, game.foe.id)
  assert.ok(blow.damage > 15 && blow.damage < 60, `${blow.damage} of 220`)
  assert.ok(blow.knock <= 12, 'never hard enough to floor anybody')
  assert.ok(!surge.meter.ready)

  // upright and on their feet: nothing of a match's bodies has been written
  Object.assign(game.foe.mv, JSON.parse(body)[1])
  assert.equal(JSON.stringify([game.me.mv, game.foe.mv]), body)
  assert.deepEqual([game.me.x, game.me.z, game.me.yaw], [0, 0, 0])

  // another round's fighters are another fight; another mode is none
  game.fighters = fakeGame().fighters
  plugin.update!(ctx, DT)
  assert.notEqual(running()!.stage, stage)
  assert.equal(game.scene.children.length, 1)
  plugin.onModeChange!(ctx, 'siege')
  game.mode.id = 'siege'
  plugin.update!(ctx, DT)
  assert.equal(running()!.stage, null)
  assert.deepEqual([game.scene.children.length, hud.children.length, window.listening], [0, 0, 0])
  game.mode.id = 'trial2'
  plugin.update!(ctx, DT)
  assert.ok(running()!.stage)
  stop()
  assert.equal(running(), null)
  assert.deepEqual([game.scene.children.length, hud.children.length, window.listening], [0, 0, 0])
  plugin.update!(ctx, DT)
  assert.equal(game.scene.children.length, 0, 'gone is gone')
  stop() // twice does no harm
}

// ---- the modes with a Surge of their own ----
for (const mode of ['duel', 'trial']) {
  const hud = new FakeElement('hud')
  const game = fakeGame(mode, hud)
  const { stage, stop } = await start({ game })
  assert.equal(names(stage), 'combo-chains counter-guard flips-and-cloth trails-and-sparks')
  // (there the game tells a tight parry from any other)
  const { vfx } = get(stage, GuardAdapter)
  game.me.parries++
  plugin.update!({ game }, DT)
  assert.equal(vfx.idle, true)
  game.me.parries++
  game.me.grd = { perfect: true }
  plugin.update!({ game }, DT)
  assert.equal(vfx.idle, false)
  // a second mount replaces the first, whose clean-up is spent
  const again = plugin.mount!({ game }) as () => void
  assert.equal(game.scene.children.length, 0)
  stop()
  await load()
  plugin.update!({ game }, DT)
  assert.equal(game.scene.children.length, 1)
  again()
  assert.deepEqual([game.scene.children.length, hud.children.length, window.listening], [0, 0, 0])
}

// ---- one that breaks goes alone ----
{
  const game = fakeGame()
  const { stage, stop } = await start({ game })
  const warn = console.warn
  console.warn = () => undefined
  get(stage, ComboAdapter).update = () => {
    throw new Error('broken')
  }
  plugin.update!({ game }, DT)
  console.warn = warn
  assert.deepEqual(stage.failed, ['combo-chains'])
  assert.equal(names(stage), 'counter-guard flips-and-cloth surge-ultimates trails-and-sparks')
  plugin.update!({ game }, DT)
  // and a slow phone gets less of everything, never an error
  for (let i = 0; i < 400; i++) plugin.update!({ game }, 1 / 22)
  assert.equal(stage.tier, 'low')
  assert.equal(stage.lean, true)
  stop()
  assert.equal(game.scene.children.length, 0)
}

// ---- the raid ----
async function defend(faction: FactionId, test: (c: City, stage: FightStage, run: (seconds: number, each?: () => void) => void) => void): Promise<void> {
  const hud = new FakeElement('hud')
  const city = fakeCity(faction, hud)
  const { defense: d, scene, hero } = city
  const parts = scene.children.length
  const { onBeforeRender, onAfterRender } = scene
  const world = globalThis as { __bastions?: unknown }
  // (without a `raid` in what it is handed, it finds it where the game shows it)
  world.__bastions = { cityRaid: () => d }
  const ctx = {}
  const { stage, stop } = await start(ctx, () => city.frame(DT))
  assert.equal(names(stage), 'combo-chains counter-guard defense-traps flips-and-cloth siege-champion surge-ultimates trails-and-sparks wave-director')
  assert.notEqual(BaseHero.prototype.update, own)
  // a picture is drawn: it learns of the camera
  const camera = new THREE.PerspectiveCamera()
  const renderer = { getRenderTarget: () => null, setRenderTarget: () => undefined, compileAsync: () => Promise.resolve() }
  const draw = (): void => {
    const args = [renderer, scene, camera, null, null, null] as unknown as Parameters<THREE.Scene['onBeforeRender']>
    scene.onBeforeRender(...args)
    scene.onAfterRender(...args)
  }
  draw()
  test(city, stage, (seconds, each) => {
    for (let t = 0; t < seconds; t += DT) {
      each?.()
      city.frame(DT)
      plugin.update!(ctx, DT)
      draw()
    }
  })
  assert.deepEqual(stage.failed, [])
  assert.ok(camera.quaternion.angleTo(new THREE.Quaternion()) < 1e-6, 'the camera is as it was between two pictures')
  stop()
  delete world.__bastions
  assert.deepEqual([scene.children.length, hud.children.length, window.listening], [parts, 0, 0])
  assert.equal(BaseHero.prototype.update, own)
  assert.equal(scene.onBeforeRender, onBeforeRender)
  assert.equal(scene.onAfterRender, onAfterRender)
  assert.deepEqual([Object.hasOwn(d, 'manStruck'), Object.hasOwn((d as unknown as { looks: object }).looks, 'update')], [false, false])
  assert.ok(!d.raid.raiders.some((r) => r.id === CHAMPION.id))
  assert.equal(hero.state.bend, null)
  assert.equal(!!hero.state.blocking, false)
  for (let i = 0; i < 5; i++) city.frame(DT) // the raid goes on without it
  d.dispose()
}

/** One blade two metres before the hero, and nobody else. */
function facing(c: City, z = c.walker.z + 1.6): (typeof c.defense.raid.raiders)[number] {
  const { raid } = c.defense
  raid.sound()
  c.frame(DT)
  const [r, ...rest] = raid.raiders
  for (const o of rest) o.hp = 0
  ;(raid as unknown as { owed: unknown[] }).owed.length = 0
  Object.assign(r, { x: c.walker.x, z, hp: 5000, wait: 99 })
  return r
}

await defend('stone', (c, stage, run) => {
  const { walker, defense } = c
  const combo = get(stage, ComboAdapter)

  // ---- strike, strike, finisher ----
  const foe = facing(c)
  const strikes: number[] = []
  let hp = foe.hp
  for (let i = 0; i < 3; i++) {
    tap('strike')
    run(i < 2 ? 0.42 : 1.2, () => {
      Object.assign(foe, { x: walker.x, z: walker.z + 1.6, stun: 1 })
      if (foe.hp < hp) strikes.push(hp - foe.hp)
      hp = foe.hp
    })
  }
  assert.equal(strikes.length, 3, `three blows land: ${strikes}`)
  assert.ok(strikes[2] > strikes[0], 'the finisher is the hardest')
  assert.ok(combo.finishers.made >= 1)
  const { surge } = get(stage, SurgeAdapter)
  assert.ok(surge.meter.share > 0.1, 'and all of it fills the gauge')

  // ---- guard: a blocked blow, a parried one, and the counter ----
  const health = (): number => defense.health
  const strike = (): void => (defense as unknown as { manStruck: (id: number, d: number) => void }).manStruck(0, 20)
  run(0.4)
  Object.assign(foe, { x: walker.x, z: walker.z + 1.6, since: 0, stun: 0 })
  defense.health = 60
  strike()
  assert.equal(health(), 40, 'open: all of it')
  key('guard')
  run(0.6, () => Object.assign(foe, { x: walker.x, z: walker.z + 1.6, stun: 1 }))
  assert.equal(c.hero.state.blocking, true)
  defense.health = 60
  foe.since = 0
  strike()
  assert.ok(health() > 40 && health() < 60, `a held guard takes most of it: ${health()}`)
  key('guard', 'keyup')
  run(1)
  assert.equal(c.hero.state.blocking, false)
  Object.assign(foe, { x: walker.x, z: walker.z + 1.6, stun: 0 })
  walker.yaw = 0
  key('guard')
  run(0.04)
  Object.assign(foe, { x: walker.x, z: walker.z + 1.6, since: 0, stun: 0 })
  defense.health = 60
  strike()
  assert.equal(health(), 60, 'just in time: none of it')
  assert.ok(foe.stun > 0.3, 'and the raider reels')
  const guard = get(stage, GuardAdapter)
  assert.equal(guard.guard.countering, true)
  assert.equal(guard.vfx.idle, false)
  key('guard', 'keyup')

  // ---- a flip: up, over, and down at the height it left from ----
  run(1)
  foe.hp = 0
  const at = { x: walker.x, y: walker.y, z: walker.z }
  tap('flip')
  let turned = 0
  let least = 1
  const pelvis = c.hero.root.getObjectByName('pelvis')!
  run(1.9, () => {
    turned = Math.max(turned, stage.links.flip?.()?.turned ?? 0)
    least = Math.min(least, new THREE.Vector3(0, 1, 0).applyQuaternion(pelvis.getWorldQuaternion(new THREE.Quaternion())).y)
  })
  assert.ok(turned > 0.9 && least < -0.8, `all the way round: ${turned}, ${least}`)
  const way = Math.hypot(walker.x - at.x, walker.z - at.z)
  assert.ok(way > 0.9 && way < 1.9, `carried ${way} m`)
  assert.equal(walker.y, at.y)
  assert.equal(walker.mv.grounded, true)
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(pelvis.getWorldQuaternion(new THREE.Quaternion()))
  assert.ok(up.y > 0.99, 'and stands upright again')

  // ---- up on the wall there are no fists, and the hands at the raid's own keys are left alone ----
  const { plan } = defense.walls.space
  Object.assign(walker, { x: 9.6, y: plan.height, z: 40.4, yaw: 0 })
  run(0.1)
  assert.equal(stage.hero!.afield, false)
  tap('strike')
  run(0.1)
  assert.equal(combo.chain.striking, false)

  // ---- the leap ----
  surge.meter.reset()
  for (let i = 0; i < 40; i++) surge.did('finisher', { combo: 5, foes: 3 })
  assert.ok(surge.meter.ready)
  walker.yaw = Math.PI
  tap('surge')
  run(0.05)
  assert.ok(surge.meter.ready, 'with the yard ahead it is not spent')
  walker.yaw = 0
  tap('surge')
  run(0.05)
  assert.ok(surge.descent, 'off the battlements')
  run(3)
  assert.equal(surge.busy, false)
  assert.ok(walker.z > plan.gate.maxZ && walker.y === 0 && walker.mv.grounded, `down on the road: ${walker.z}, ${walker.y}`)
})

await defend('tide', (c, stage, run) => {
  const { defense: d } = c
  const { raid } = d
  Object.assign(c.walker, { x: 0, y: 0, z: 20 })

  // ---- traps: two at once, more while it is quiet, no more than there are places for ----
  const traps = get(stage, TrapsAdapter)
  assert.equal(traps.yard.traps.length, 2)
  for (let i = 0; i < 6; i++) {
    tap('trap')
    run(0.05)
  }
  assert.equal(traps.yard.traps.length, TRAP_SPOTS.length)
  assert.equal(traps.system.live, false)

  // ---- the director: its waves are the raid's, and its clock ----
  const waves = get(stage, WavesAdapter)
  raid.sound()
  run(0.1)
  assert.equal(raid.phase, 'wave')
  assert.deepEqual([waves.director.phase, waves.director.plan.number], ['assault', 1])
  assert.equal(traps.system.live, true)
  const man = raid.living[0]
  Object.assign(man, { x: 0, z: 62, y: 0 })
  const hp = man.hp
  run(1.5, () => Object.assign(man, { x: 0, z: 62 }))
  assert.ok(man.hp < hp && man.slow > 0, 'a trap bites and holds')

  const seen: number[] = []
  for (let wave = 1; wave < RAID.waves; wave++) {
    assert.equal(raid.wave, wave)
    seen.push(raid.remaining)
    for (let i = 0; i < 4000 && raid.phase === 'wave'; i++) run(DT, () => raid.living.forEach((r) => raid.hurt(r.id, { damage: 1e4 })))
    assert.equal(raid.phase, 'rest')
    run(0.05)
    assert.equal(waves.director.phase, 'breather')
    assert.equal(waves.director.plan.number, wave + 1)
    assert.ok(Math.abs(raid.left - waves.director.breakLeft) < 0.2, `${raid.left} is ${waves.director.breakLeft}`)
    raid.sound()
    run(0.1)
  }
  assert.ok(seen[2] > seen[0], `they grow: ${seen}`)

  // ---- the champion leads the last one ----
  const champion = get(stage, ChampionAdapter)
  assert.equal(raid.wave, RAID.waves)
  assert.ok(champion.boss && raid.living.some((r) => r.id === CHAMPION.id))
  const { fight } = champion.boss!
  const men = (d as unknown as { looks: { men: { body: THREE.InstancedMesh }; body: THREE.InstancedMesh } }).looks
  const rams = raid.raiders.filter((r) => r.kind === 'ram' && r.id !== CHAMPION.id).length
  assert.equal(men.body.count, rams, 'it is not drawn as a ram as well')
  run(4)
  const from = fight.z
  run(3)
  assert.ok(fight.z < from - 2, 'it walks')
  const was = fight.hp
  raid.hurt(CHAMPION.id, { damage: 100 })
  assert.ok(fight.hp < was && fight.hp >= was - 200, 'what strikes the stand-in hurts it')
  for (const r of raid.living) if (r.id !== CHAMPION.id) raid.hurt(r.id, { damage: 1e4 })
  // on to the gate, which it breaks into
  const gate = d.report().gate
  let worst = 1
  run(25, () => {
    for (const r of raid.living) if (r.id !== CHAMPION.id) raid.hurt(r.id, { damage: 1e4 })
    worst = Math.min(worst, d.report().gate)
  })
  assert.ok(worst < gate, `the gate feels it: ${worst}`)
  assert.equal(raid.phase, 'wave', 'the wave is not over while it stands')
  for (let i = 0; i < 200 && fight.alive; i++) run(0.05, () => raid.hurt(CHAMPION.id, { damage: 100 }))
  assert.equal(fight.alive, false)
  run(0.2)
  assert.equal(raid.phase, 'held')
  run(6)
  assert.equal(champion.boss, null, 'and it crumbles away')
})

{
  // in the middle of everything: a flip, a strike, a champion on the field, and it is all taken down at once
  await defend('flame', (c, stage, run) => {
    const { raid } = c.defense
    facing(c)
    raid.wave = RAID.waves
    run(0.2)
    assert.ok(get(stage, ChampionAdapter).boss)
    tap('strike')
    run(0.1)
    tap('flip')
    key('guard')
    run(0.1)
  })
  await defend('gale', (_, stage, run) => {
    tap('flip')
    run(0.5)
    assert.ok(stage.links.flipping!())
    // a halt: the city's frames stop, and nothing here goes on
    const { arena } = stage
    for (let i = 0; i < 30; i++) plugin.update!({}, DT)
    assert.equal(arena.held(), true)
  })
}

{
  // what is sent for a wave
  assert.equal(muster(1, { kind: 'vanguard' }, 1).length, 14)
  assert.ok(muster(2, { kind: 'elementalists' }, 1).filter((k) => k === 'torch').length > muster(2, { kind: 'rams' }, 1).filter((k) => k === 'torch').length)
  assert.ok(muster(5, { kind: 'champion' }, 1).length < muster(4, { kind: 'catapults' }, 1).length, 'the champion brings an escort, not a host')
  assert.equal(muster(4, { kind: 'catapults' }, 1).filter((k) => k === 'ram').length, 2)
}

console.log('combat-siege: every adapter goes on, works and leaves nothing behind')
