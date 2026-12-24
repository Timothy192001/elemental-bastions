// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-siege/match-view.test.ts
// The feature as the game really runs it: found by `FeatureRegistry`, with nothing but its context and the game's hooks.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import type { ElementId } from '../../game/elements.ts'
import { FeatureRegistry } from '../registry.ts'
import type { FeatureContext } from '../types.ts'
import { ComboAdapter } from './adapters/combo.ts'
import { GuardAdapter } from './adapters/guard.ts'
import { SurgeAdapter } from './adapters/surge.ts'
import { ACT_KEYS } from './controls.ts'
import { LOOK, matchView } from './match-view.ts'
import plugin, { load, running } from './register.ts'
import { fakePage, FakeElement } from './testing.ts'

const { window } = fakePage()
const DT = 1 / 60

/** What the hooks answer from, in the shapes game.ts gives them. */
function match(mode: string, el: ElementId = 'earth') {
  const hud = new FakeElement('hud')
  const s = {
    mode, phase: 'play', paused: false, active: true,
    me: { id: 4, x: -2, y: 0, z: 0, yaw: Math.PI / 2, hp: 220, maxHp: 220, step: -1, stunT: 0 },
    foe: { id: 9, x: 0, y: 0, z: 0, hp: 220, step: -1, stunT: 0 },
    flip: { going: false, dir: 'left' }, struck: 0, parried: 0, guard: false, events: [] as { t: number; kind: string; by: number }[], tier: 'medium',
  }
  const calls: Record<string, number> = {}
  const blows: { id: number; el: string; damage: number }[] = []
  const pulls: number[][] = []
  const hooks: Record<string, (...a: never[]) => unknown> = {
    duelInfo: () => (s.active ? { active: true, player: { id: s.me.id, alive: true }, foe: { ...s.foe, alive: true } } : { active: false }),
    fighterSpots: () => [{ id: s.foe.id, f: 'water' }],
    punchInfo: () => ({ step: s.me.step, foes: s.foe.step < 0 ? [] : [{ id: s.foe.id, step: s.foe.step }] }),
    unit: (id: number) => {
      const f = id === s.me.id ? s.me : s.foe
      return { y: f.y, stunT: f.stunT, grounded: f.y === 0 }
    },
    flipInfo: () => s.flip,
    fightInfo: () => ({ last: s.events }),
    guardInfo: () => ({ made: { struck: s.struck } }),
    mixInfo: () => ({ sounds: { 'hit:clean/me': 9, 'hit:parried/me': s.parried } }),
    trial2Info: () => ({ me: { guard: s.guard } }),
    perfInfo: () => ({ tier: s.tier }),
    cityRaid: () => null,
    labStrike: (id: number, of: string, _ice: boolean, damage: number) => void blows.push({ id, el: of, damage }),
    knockFoe: (x: number, z: number) => void pulls.push([x, z]),
  }
  const scene = new THREE.Scene()
  const ctx: FeatureContext = {
    scene, camera: new THREE.PerspectiveCamera(), hud: hud as unknown as HTMLElement, element: el,
    renderer: { getRenderTarget: () => null, setRenderTarget: () => undefined, compileAsync: () => Promise.resolve() } as unknown as THREE.WebGLRenderer,
    get phase() { return s.phase },
    get mode() { return s.mode },
    get paused() { return s.paused },
    player: () => (s.active ? s.me : null),
    hook<T>(name: string, ...args: unknown[]): T {
      calls[name] = (calls[name] ?? 0) + 1
      assert.ok(hooks[name], `a hook the game has: ${name}`)
      return (hooks[name] as (...a: unknown[]) => T)(...args)
    },
  }
  return { s, ctx, hud, scene, calls, blows, pulls }
}

/** A body in the field, as the captains' are: a pelvis, and limbs with hands and feet. */
function body(scene: THREE.Scene, x: number): THREE.Group {
  const rig = new THREE.Group()
  const bone = (n: string, y: number, z = 0): THREE.Object3D => {
    const b = new THREE.Bone()
    b.name = n
    b.position.set(0, y, z)
    rig.add(b)
    return b
  }
  bone('pelvis', 1)
  for (const k of ['l', 'r']) for (const [n, y, z] of [['foot', 0.1, 0], ['calf', 0.5, 0], ['hand', 1.4, 0.6], ['lowerarm', 1.4, 0.3]] as const) bone(`${n}_${k}`, y, z)
  rig.position.x = x
  scene.add(rig)
  scene.updateMatrixWorld(true)
  return rig
}

for (const mode of ['trial2', 'duel', 'trial']) {
  const m = match(mode)
  const { s } = m
  const errors: unknown[] = []
  const say = console.error
  console.error = (...a: unknown[]) => void errors.push(a)
  const registry = new FeatureRegistry({ './combat-siege/register.ts': { default: plugin } })
  s.mode = 'menu'
  registry.mount(m.ctx)
  registry.update(DT)
  assert.equal(running(), null, 'the menu loads nothing')
  s.mode = mode
  registry.update(DT)
  await load()
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) registry.update(DT)
  }
  run(12)
  const stage = running()!.stage!
  assert.ok(stage?.complete)
  assert.equal(stage.adapters.length, mode === 'trial2' ? 5 : 4)
  assert.equal(stage.tier, 'medium')
  assert.equal(stage.arena.faction, 'stone')
  assert.equal(stage.arena.foes[0].faction, 'tide')
  assert.equal(m.scene.children.length, 1)

  // the last blow of a chain
  const combo = stage.adapters.find((a): a is ComboAdapter => a instanceof ComboAdapter)!
  s.me.step = 3
  run(30)
  assert.equal(combo.finishers.live, 0)
  s.me.step = 4
  run(40)
  assert.ok(combo.finishers.live >= 1, `${mode}: a finisher`)
  s.me.step = -1
  s.foe.step = 4
  run(40)
  assert.ok(combo.finishers.live >= 1)
  s.foe.step = -1

  // parries
  const { vfx } = stage.adapters.find((a): a is GuardAdapter => a instanceof GuardAdapter)!
  s.struck++ // (only blocked)
  run(5)
  assert.equal(vfx.idle, true)
  s.struck++
  s.parried++
  s.guard = true
  s.events.push({ t: 12, kind: 'perfect-parry', by: s.me.id })
  run(5)
  assert.equal(vfx.idle, false, `${mode}: a parry shows`)

  // limbs: whoever's body stands there
  const theirs = body(m.scene, s.foe.x)
  const mine = body(m.scene, s.me.x)
  run(31)
  const at = new THREE.Vector3()
  assert.ok(stage.arena.limb(s.me.id, 3, at))
  assert.ok(Math.abs(at.x - s.me.x) < 1e-6 && Math.abs(at.z - 0.69) < 1e-6 && Math.abs(at.y - 1.4) < 1e-6, `${at.toArray()}`)
  assert.ok(stage.arena.limb(s.foe.id, 0, at) && Math.abs(at.x - s.foe.x) < 1e-6)
  mine.removeFromParent()
  assert.equal(stage.arena.limb(s.me.id, 3, at), false, 'a body that has gone is let go of')
  theirs.removeFromParent()

  // the ultimate, where the mode has none of its own
  const surge = stage.adapters.find((a): a is SurgeAdapter => a instanceof SurgeAdapter)?.surge
  if (surge) {
    assert.ok(surge.meter.share > 0)
    s.foe.hp -= 0.4
    run(1)
    const burnt = surge.meter.share
    for (let i = 0; i < 40 && !surge.meter.ready; i++) {
      s.foe.hp -= 5
      run(12)
    }
    assert.ok(surge.meter.ready && burnt < 1)
    window.send('keydown', { code: ACT_KEYS.surge.code, repeat: false })
    run(150)
    assert.equal(m.blows.length, 1)
    assert.equal(m.blows[0].id, s.foe.id)
    assert.equal(m.blows[0].el, 'earth')
    for (const [x, z] of m.pulls) assert.ok(Math.hypot(x, z) <= 12.001, 'never hard enough to floor anybody')
  } else assert.equal(m.blows.length, 0)

  // what costs something is asked for seldom, and the skeletons only in the air
  for (const k of Object.keys(m.calls)) delete m.calls[k]
  run(120)
  assert.ok(m.calls.punchInfo <= 2 / LOOK.every + 1, `${m.calls.punchInfo}`)
  assert.ok((m.calls.perfInfo ?? 0) <= 2)
  assert.equal(m.calls.flipInfo, undefined)
  assert.equal(m.calls.mixInfo, undefined)
  s.me.y = 2
  s.flip.going = true
  run(30)
  assert.ok(m.calls.flipInfo > 0)
  s.me.y = 0
  run(5)

  // another match, the menu, the end
  const { stage: old } = running()!
  s.me.id = 14
  s.foe.id = 19
  run(20)
  assert.notEqual(running()!.stage, old)
  assert.equal(m.scene.children.length, 1)
  s.phase = 'menu'
  s.mode = 'menu'
  s.active = false
  run(2)
  assert.deepEqual([running()!.stage, m.scene.children.length, m.hud.children.length, window.listening], [null, 0, 0, 0])
  s.phase = 'play'
  s.mode = mode
  s.active = true
  run(3)
  assert.ok(running()!.stage)
  registry.dispose()
  assert.deepEqual([running(), m.scene.children.length, m.hud.children.length, window.listening], [null, 0, 0, 0])
  console.error = say
  assert.deepEqual(errors, [], 'the registry had nothing to complain of')
}

// a fire bender's ultimate goes on burning: what is dealt at once is so much less
{
  const m = match('trial2', 'fire')
  const v = matchView(m.ctx)!
  v.hurtFighter(v.fighters[1], v.fighters[0], { damage: 32.8, knock: 0 })
  assert.ok(Math.abs(m.blows[0].damage - 20) < 1e-9)
  v.drop()
  assert.equal(matchView({ ...m.ctx, mode: 'siege' }), null)
  assert.equal(matchView(null), null)
}
console.log('combat-siege: the match through the game’s own hooks ok')
