// Faction trails: when they show, where they lie, that nothing is allocated or left behind. Run with
//   node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/faction-weapon-trails/faction-weapon-trails.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { CaptainAnimator, makeCaptainState, type CaptainState } from '../../game/captain.ts'
import type { FeatureContext } from '../types.ts'
import plugin, { createFactionTrails } from './register.ts'
import { LONGEST_LIFE, SMOOTH, STYLES, StrikeWatch, TRACKS, WATCH, factionOf, gate } from './rules.ts'
import { EVERY, SAMPLES, Trails, makeStrips, maxRows } from './trails.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`)
const state = (more: Partial<CaptainState> = {}): CaptainState => ({ ...makeCaptainState(), ...more })

// ---- when ----
{
  const w = new StrikeWatch()
  const shows = (more: Partial<CaptainState>): [number, number] => {
    w.reset()
    w.update(1 / 60, state(more))
    return [w.strike, w.evade]
  }
  assert.deepEqual(shows({ speed: 6 }), [0, 0], 'running is no blow')
  assert.deepEqual(shows({ blocking: true }), [0, 0])
  assert.deepEqual(shows({ comboStep: 0 }), [1, 0])
  assert.deepEqual(shows({ pounding: true }), [1, 0])
  assert.deepEqual(shows({ bend: { clip: 'x', t: 0, serial: 1, lift: 0 } }), [1, 0])
  for (const m of [{ dodging: true }, { dashT: 0 }, { sliding: true }]) assert.deepEqual(shows(m), [0, WATCH.evade])
  for (const m of [{ alive: false }, { stunned: true }, { staggered: true }, { downT: 0 }]) assert.deepEqual(shows({ comboStep: 1, dodging: true, ...m }), [0, 0])

  // a throw is told for one tick only
  w.reset()
  w.update(1 / 60, state({ cast: 'Kata_Palm', castLead: 0.3 }))
  let shown = 0
  while (w.strike > 0 && shown < 5) {
    w.update(1 / 60, state())
    shown += 1 / 60
  }
  near(shown, 0.3 + WATCH.after, 0.04, 'until a while after it goes off')

  // charged: the blow that lets it go has more, to its end; the next one no longer
  w.reset()
  for (let i = 0; i < 60; i++) w.update(1 / 60, state({ charging: true }))
  assert.equal(w.charge, 1)
  assert.equal(w.strike, WATCH.gather)
  for (let i = 0; i < 90; i++) w.update(1 / 60, state({ comboStep: 0 }))
  near(w.strike, 1 + WATCH.more, 1e-9, 'a charged blow')
  for (let i = 0; i < 30; i++) w.update(1 / 60, state())
  w.update(1 / 60, state({ comboStep: 0 }))
  assert.equal(w.strike, 1, 'and a plain one after it')

  // a held move's button: gathered as far as it says, then with the throw and its blow, whatever the body's state knows
  w.reset()
  const held = { on: false, level: 0, throws: 3, thrown: 1, blows: 2 }
  w.update(1 / 60, state(), held)
  assert.equal(w.strike, 0, 'throws from before are not new ones')
  w.update(1 / 60, state(), { ...held, on: true, level: 0.6 })
  assert.deepEqual([w.charge, w.strike], [0.6, WATCH.gather])
  Object.assign(held, { throws: 4, thrown: 0.6 })
  w.update(1 / 60, state(), held)
  near(w.strike, 1 + WATCH.more * 0.6, 1e-9, 'let go')
  for (let i = 0; i < 60; i++) w.update(1 / 60, state(), held)
  assert.equal(w.strike, 0, 'and over')

  assert.equal(gate(1, [2, 4]), 0)
  assert.equal(gate(9, [2, 4]), 1)
  assert.equal(factionOf('fire', undefined), 'flame')
  assert.equal(factionOf('fire', 'air'), 'gale')
  assert.equal(new Set(FACTION_IDS.map((f) => STYLES[f].look)).size, 4, 'each faction its own look')
  for (const f of FACTION_IDS) assert.ok(STYLES[f].life <= LONGEST_LIFE)
}

// ---- where: the right hand swings round a quarter circle, everything else stands ----
const swing = (t: Trails, i: number, dt: number, drift = 0): void => {
  t.now.fill(0)
  for (let k = 0; k < TRACKS.length; k++) t.now[k * 6] = drift * i * dt
  const a = i * dt * 9
  t.now[6] += Math.cos(a)
  t.now[7] = 1.2
  t.now[8] = Math.sin(a)
}
{
  const t = new Trails()
  for (let i = 0; i < 12; i++) {
    swing(t, i, 1 / 60)
    t.step(1 / 60, STYLES.gale, 1, 0, 0, 0, 0)
  }
  assert.ok(t.live)
  assert.ok(t.strength(1) > 0.95, 'the hand that swings')
  for (const k of [0, 2, 3, 4, 5]) assert.equal(t.strength(k), 0, `${TRACKS[k].name} stands still`)
  const smooth = SMOOTH.high
  const out = makeStrips(smooth)
  const rows = t.write(out, STYLES.gale, smooth)
  assert.ok(rows > 20 && rows <= maxRows(smooth), `${rows} rows`)
  near(out.place[0], t.now[6], 1e-6, 'it begins at the hand')
  near(out.place[2], t.now[8], 1e-6, 'it begins at the hand')
  for (let r = 0; r < rows; r++) {
    // (what is left behind drifts up a little; seen from above it stays on the circle, also between two frames)
    near(Math.hypot(out.place[r * 6], out.place[r * 6 + 2]), 1, 0.004, `row ${r} on the way the hand went`)
    if (r) assert.ok(out.look[r * 8] >= out.look[r * 8 - 8] - 1e-6, 'older toward its end')
  }
  for (const r of [0, rows - 1]) {
    assert.equal(out.way[r * 8 + 3], 0, 'no width at either end')
    assert.equal(out.look[r * 8 + 2], 0)
  }
  assert.ok(out.look[8 + 2] > 0.9, 'full at the hand')

  // it stops: the ribbon is gone after its life
  let left = 0
  while (t.live && left < 2) {
    t.step(1 / 60, STYLES.gale, 1, 0, 0, 0, 0)
    left += 1 / 60
  }
  assert.ok(left > 0.15 && left < STYLES.gale.life + 0.15, `gone after ${left.toFixed(2)} s`)
  assert.equal(t.write(out, STYLES.gale, smooth), 0)
}
{
  // a body that is carried along in a blow is no swing, in a dodge it is
  const carried = (strike: number, evade: number): number => {
    const t = new Trails()
    for (let i = 0; i < 12; i++) {
      t.now.fill(0)
      for (let k = 0; k < 6; k++) t.now[k * 6] = (i * 8) / 60
      t.step(1 / 60, STYLES.flame, strike, evade, 8 / 60, 0, 0)
    }
    return t.strength(0)
  }
  assert.equal(carried(1, 0), 0)
  near(carried(0, WATCH.evade), WATCH.evade, 0.02, 'a dodge')

  // put somewhere else: no ribbon across the field
  const t = new Trails()
  for (let i = 0; i < 8; i++) {
    swing(t, i, 1 / 60)
    t.step(1 / 60, STYLES.flame, 1, 0, 0, 0, 0)
  }
  t.now.fill(40)
  t.step(1 / 60, STYLES.flame, 1, 1, 0, 0, 0)
  assert.equal(t.live, false)
  t.step(0, STYLES.flame, 1, 1, 0, 0, 0)
  assert.equal(t.live, false, 'nothing happens while time stands')
}
// the same at any frame rate, and never more rows than there is room for, all six at once
for (const hz of [15, 30, 60, 144, 240]) {
  const t = new Trails()
  const out = makeStrips(SMOOTH.high)
  let most = 0
  let oldest = 0
  for (let i = 0; i < hz; i++) {
    for (let k = 0; k < 6; k++) t.now.set([Math.cos((i / hz) * 9) + k, 1, Math.sin((i / hz) * 9), 0.1, 0, 0], k * 6)
    t.step(1 / hz, STYLES.gale, 1.5, 0, 0, 0, 0)
    const rows = t.write(out, STYLES.gale, SMOOTH.high)
    most = Math.max(most, rows)
    for (let r = 0; r < rows * 2; r++) oldest = Math.max(oldest, out.look[r * 4])
  }
  assert.ok(most > 0 && most <= maxRows(SMOOTH.high), `${hz} Hz: ${most} rows`)
  near(oldest, 1, 0.001, `${hz} Hz: as long as its life`)
  assert.ok([...out.place, ...out.way, ...out.look].every(Number.isFinite), 'numbers all of them')
  assert.ok([...out.look].every((v, i) => i % 4 !== 2 || (v >= 0 && v <= 1)), 'alpha 0-1')
}
assert.ok(SAMPLES * EVERY > LONGEST_LIFE)
assert.ok(maxRows(SMOOTH.high) * 2 < 65536, 'a 16-bit index will do')

// ---- the plugin, on bodies of nothing but bones ----
function figure(): { at: THREE.Group; root: THREE.Group; hand: THREE.Object3D } {
  const at = new THREE.Group()
  const root = new THREE.Group()
  at.add(root)
  for (const s of ['l', 'r']) for (const chain of [['lowerarm', 'hand', 'middle_01'], ['foot', 'ball']]) {
    let up: THREE.Object3D = root
    for (const n of chain) {
      const b = new THREE.Object3D()
      b.name = `${n}_${s}`
      b.position.set(0, 0.2, 0.1)
      up.add(b)
      up = b
    }
  }
  return { at, root, hand: root.getObjectByName('lowerarm_r')! }
}
const kept = [CaptainAnimator.prototype.update, BaseHero.prototype.update, BaseHero.prototype.dispose]
CaptainAnimator.prototype.update = () => {}
BaseHero.prototype.update = () => {}
BaseHero.prototype.dispose = () => {}
const bare = [CaptainAnimator.prototype.update, BaseHero.prototype.update, BaseHero.prototype.dispose]
{
  const scene = new THREE.Scene()
  const game = { mode: 'duel', phase: 'play', element: 'fire', spot: { x: 3, z: 4 } }
  const ctx = {
    scene,
    get mode() { return game.mode },
    get phase() { return game.phase },
    get element() { return game.element },
    player: () => ({ ...game.spot, y: 0, yaw: 0, hp: 1, maxHp: 1 }),
    hook: () => ({ tier: 'high', quality: 'low' }),
  } as unknown as FeatureContext
  const mine = createFactionTrails()
  const off = mine.mount!(ctx) as () => void
  mine.onModeChange!(ctx, 'duel')
  const meshes = (): THREE.Object3D[] => scene.children.filter((o) => o.name === 'faction-trails')
  assert.equal(meshes().length, 1, 'in the scene before the first blow, so that it compiles with the rest')

  const [me, foe] = [figure(), figure()]
  me.at.position.set(3, 0, 4)
  foe.at.position.set(5, 0, 4)
  scene.add(me.at, foe.at)
  const pose = (f: typeof me, s: CaptainState): void => CaptainAnimator.prototype.update.call({ root: f.root } as unknown as CaptainAnimator, 1 / 60, s)
  const fight = (f: typeof me, frames: number, s = state({ comboStep: 0 })): void => {
    for (let i = 0; i < frames; i++) {
      mine.update!(ctx, 1 / 60)
      f.hand.rotation.x += 0.6
      pose(f, s)
    }
  }
  fight(foe, 10)
  assert.equal(mine.player!.trails.live, false, "the foe's blows are not the hero's")
  fight(me, 10)
  const { ribbon, trails } = mine.player!
  assert.ok(trails.live && ribbon.mesh.visible && ribbon.mesh.geometry.drawRange.count > 60)
  assert.equal(ribbon.mesh.material.uniforms.uStyle.value, STYLES.flame.look)
  me.root.userData.harmEl = 'water'
  fight(me, 1)
  assert.equal(ribbon.mesh.material.uniforms.uStyle.value, STYLES.tide.look, 'the element in use')

  // not posed any more: taken away; and no draw once it has been drawn
  ribbon.mesh.onAfterRender(null as never, null as never, null as never, null as never, null as never, null as never)
  for (let i = 0; i < 30; i++) mine.update!(ctx, 1 / 60)
  assert.equal(ribbon.mesh.visible, false)
  fight(me, 10)
  assert.equal(ribbon.mesh.visible, true)
  game.phase = 'menu'
  mine.onModeChange!(ctx, 'menu')
  assert.equal(ribbon.mesh.visible, false, 'nothing in the menu')

  // the walkable city: its hero, and townsfolk who never strike
  const city = new THREE.Scene()
  const base = (faction: string): { hero: BaseHero; body: typeof me } => {
    const body = figure()
    city.add(body.at)
    return { body, hero: { root: body.at, captain: { root: body.root }, look: { faction }, state: state() } as unknown as BaseHero }
  }
  game.mode = 'city'
  mine.onModeChange!(ctx, 'city')
  const [baker, hero] = [base('gale'), base('stone')]
  const step = ({ hero: h, body }: typeof hero, n: number): void => {
    for (let i = 0; i < n; i++) {
      body.hand.rotation.x += 0.6
      BaseHero.prototype.update.call(h, 1 / 60)
    }
  }
  step(baker, 5)
  step(hero, 5)
  assert.equal(mine.heroes.size, 1)
  hero.hero.state.comboStep = 0
  step(hero, 10)
  assert.equal(mine.heroes.size, 2)
  const t = mine.heroes.get(hero.hero)!
  assert.ok(t.trails.live && t.ribbon.mesh.parent === city && t.ribbon.mesh.material.uniforms.uStyle.value === STYLES.stone.look)
  assert.equal(mine.heroes.get(baker.hero)!.trails.live, false)
  BaseHero.prototype.dispose.call(hero.hero)
  assert.equal(mine.heroes.size, 1, 'gone with the hero')

  off()
  assert.equal(mine.heroes.size, 0)
  assert.equal(meshes().length, 0)
  assert.equal(city.children.filter((o) => o.name === 'faction-trails').length, 0)
  assert.ok([CaptainAnimator.prototype.update, BaseHero.prototype.update, BaseHero.prototype.dispose].every((f, i) => f === bare[i]), 'both classes as they were')
}
;[CaptainAnimator.prototype.update, BaseHero.prototype.update, BaseHero.prototype.dispose] = kept as [typeof CaptainAnimator.prototype.update, typeof BaseHero.prototype.update, typeof BaseHero.prototype.dispose]

assert.equal(plugin.id, 'faction-weapon-trails')
console.log('faction-weapon-trails: ok')
