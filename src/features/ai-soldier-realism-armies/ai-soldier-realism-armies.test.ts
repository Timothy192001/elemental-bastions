// AI soldiers on the hero's stride: how wide 20 to 60 of them stand, how their steps compare with the hero's, whether their
// boots hold the ground, what a picture of them costs. Real skeletons, clips, sieges and crowd; no browser.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/ai-soldier-realism-armies/ai-soldier-realism-armies.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { Stage3, type Figure } from '../../bases/integration/stage3/index.ts'
import { SIEGE_LIMITS } from '../../bases/perf/tiers.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { ARMY, CROWD_CLIPS, CROWD_GAIT, crowdPose, frameAt, gaitClip, gaitCycles, type ClipSpan, type CrowdClip, type CrowdLook } from '../../game/army.ts'
import { Crowd, GRIPS } from '../../game/crowd.ts'
import { MotionBody } from '../../game/motion-body.ts'
import type { FullLibrary } from '../../game/motion-library.ts'
import { REACT } from '../../game/react.ts'
import { runningStride } from '../astra-sprint-biomechanics/stride.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import { LargeArmy } from '../large-attack-armies/army.ts'
import type { FeatureContext } from '../types.ts'
import { SoldierLook, factionOfCrowd, kindOf, shade, KIND } from './look.ts'
import { March } from './march.ts'
import { leftStands } from './model.ts'
import plugin from './register.ts'
import { bakedOf, gaitsOf, refit, release, type Baked, type Model } from './refit.ts'
import { BLEND, GAITS, LOD, MOST, SHOW, STRIDE, blendFor, gaitFor } from './rules.ts'
import { takeStride } from './stride.ts'

/** Bytes a picture of a whole siege may leave behind (AGENTS.md: under 6,000), and what it is meant to stay under. */
const BUDGET = 6000
const MEANT = 2500
const heap = (): number => (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process.memoryUsage().heapUsed
const TICK = 1 / 60
// #444's running stride, as the game has it on
MotionBody.strideLayer = runningStride

/** A fighter's body that can be walked, as model.ts makes one in the game. */
function walker(lib: FullLibrary): Model & { hero: TestHero } {
  const hero = new TestHero(lib, false)
  return {
    hero,
    root: hero.holder,
    holder: hero.holder,
    step(speed, dt) {
      hero.holder.position.z += speed * dt
      hero.holder.updateMatrixWorld(true)
      hero.state.speed = speed
      hero.drive.wish(0, 1, speed >= 4.4)
      hero.drive.follow(hero.holder.matrixWorld.elements, dt)
      hero.drive.update(dt, hero.state)
    },
    stands: () => leftStands(hero.drive.body.graph),
  }
}

// ---- the rules ----
for (let v = 0; v < 9; v += 0.05) {
  const g = gaitFor(v, -1)
  assert.ok(v < GAITS[g].below && (g === 0 || v >= GAITS[g - 1].below))
  assert.equal(gaitFor(v, g), g)
}
{
  // up and down over a border by less than the slack: one gait
  let g = gaitFor(2, -1)
  const first = g
  for (let i = 0; i < 100; i++) assert.equal((g = gaitFor(GAITS[0].below + 0.2 * Math.sin(i), g)), first, 'nobody flickers between two gaits')
  assert.equal(gaitFor(6, 0), 3, 'a charge does not wait')
}
assert.ok(blendFor(SHOW.idle, SHOW.gait) === BLEND.start && blendFor(SHOW.gait + 1, SHOW.gait + 2) === BLEND.gait && blendFor(SHOW.gait, SHOW.death) === BLEND.fall)
assert.ok(MOST >= SIEGE_LIMITS.high.soldiers, 'room for the largest siege')

// ---- stride parity: a baked stride against the hero walking at that pace ----
/** The ground the hero covers with one stride at `v` m/s, measured on the feet of the running game. */
function heroStride(lib: FullLibrary, v: number): number {
  const w = walker(lib)
  const down: number[] = []
  let was = true
  for (let i = 0; i < 60 * 7; i++) {
    w.step(v, TICK)
    const now = w.stands()
    if (now && !was && i > 100) down.push(i)
    was = now
  }
  return (v * TICK * (down[down.length - 1] - down[0])) / (down.length - 1)
}
const NAMES = ['fire', 'water', 'earth', 'air'] as const
const libs = new Map(NAMES.map((n) => [n, fighter(n)] as const))
for (const [name, lib] of libs) {
  const w = walker(lib)
  const ground: number[] = []
  for (const g of GAITS) {
    let last = -1
    const m = await takeStride(w, g.speed, STRIDE.frames, (k) => {
      assert.equal(k, last + 1)
      last = k
    })
    assert.equal(last, STRIDE.frames, 'both ends of the stride')
    const hero = heroStride(lib, g.speed)
    assert.ok(Math.abs(m / hero - 1) < 0.02, `${name} at ${g.speed} m/s: a stride of ${m} m, the hero's ${hero}`)
    ground.push(m)
  }
  assert.ok(ground.every((m, i) => i === 0 || m > ground[i - 1] + 0.2), `${name}: longer steps, not only quicker ones: ${ground}`)
  assert.ok(ground[2] > 2.8 && ground[3] > 3.4, `${name}: a jog and a charge cover the ground (${ground})`)
  // at every pace a soldier has in a siege, not only at those that were baked
  let worst = 0
  for (const v of [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5]) worst = Math.max(worst, Math.abs(ground[gaitFor(v, -1)] / heroStride(lib, v) - 1))
  assert.ok(worst < 0.42, `${name}: strides within reach of the hero's at every pace (${worst})`)
  console.log(`${name}: strides ${ground.map((m) => m.toFixed(2)).join(', ')} m; furthest from the hero's between them ${(worst * 100).toFixed(0)}%`)
}

// ---- the soldier's texture: a stand-in soldier with one corner at each joint, "baked" as crowd.ts keeps it ----
const JOINTS = ['pelvis', 'spine_03', 'Head', 'neck_01', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'calf_l', 'calf_r'] as const
const CAPACITY = 320
function soldier(lib: FullLibrary): { baked: Baked; model: ReturnType<typeof walker> } {
  const model = walker(lib)
  model.holder.updateMatrixWorld(true)
  const bones: THREE.Bone[] = []
  model.root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone)
  })
  const n = JOINTS.length
  const src = new THREE.BufferGeometry()
  const place = new Float32Array(n * 3)
  const facing = new Float32Array(n * 3)
  const bone = new Uint16Array(n * 4)
  const share = new Float32Array(n * 4)
  JOINTS.forEach((j, i) => {
    const k = bones.findIndex((b) => b.name === j)
    assert.ok(k >= 0, j)
    new THREE.Vector3().setFromMatrixPosition(bones[k].matrixWorld).toArray(place, i * 3)
    facing[i * 3 + 1] = 1
    bone[i * 4] = k
    share[i * 4] = 1
  })
  src.setAttribute('position', new THREE.BufferAttribute(place, 3))
  src.setAttribute('normal', new THREE.BufferAttribute(facing, 3))
  src.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => i / 50), 2))
  src.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4))
  src.setAttribute('skinWeight', new THREE.BufferAttribute(share, 4))
  const mesh = new THREE.SkinnedMesh(src, new THREE.MeshStandardMaterial({ name: 'robe_cloth' }))
  model.root.add(mesh)
  model.root.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones))
  // crowd.ts keeps the corners in an order of its own
  const geo = new THREE.BufferGeometry()
  const order = JOINTS.map((_, i) => n - 1 - i)
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    const a = src.getAttribute(name)
    geo.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(order.flatMap((i) => Array.from({ length: size }, (_, k) => a.getComponent(i, k)))), size))
  }
  geo.setAttribute('aVid', new THREE.BufferAttribute(Float32Array.from(order, (_, i) => i), 1))
  const spans = {} as Record<CrowdClip, ClipSpan>
  const dur = {} as Record<CrowdClip, number>
  let frames = 0
  for (const c of CROWD_CLIPS) {
    const loop = ['idle', 'run', 'walk', 'sprint'].includes(c)
    spans[c] = { start: frames, frames: 13, loop }
    dur[c] = loop ? 13 / ARMY.bakeFps : 12 / ARMY.bakeFps
    frames += 13
  }
  const tex = (): THREE.DataTexture => new THREE.DataTexture(Uint16Array.from({ length: 1024 * frames * 4 }, (_, i) => Math.floor(i / 4096)), 1024, frames, THREE.RGBAFormat, THREE.HalfFloatType)
  const vat = { uVatPos: { value: tex() }, uVatNrm: { value: tex() }, uVatRows: { value: 1 } }
  const mat = new THREE.MeshStandardMaterial({ name: 'robe_cloth' })
  mat.userData.vat = vat
  // (and once more, in one piece: what crowd.ts makes of a captain whose far level was ready)
  const again = new THREE.MeshStandardMaterial({ name: 'crowd' })
  geo.setIndex([0, 1, 2])
  const attr = (size: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * size), size)
  const bands = [0, 1].map(() => ({ meshes: [mat, again].map((q) => new THREE.InstancedMesh(geo, q, CAPACITY)), matrix: attr(16), anim: attr(4), glow: attr(3), fade: attr(1), count: 0, tris: 2 }))
  return { baked: { spans, dur, bands, verts: n, vatBytes: 0, grips: new Float32Array(frames * GRIPS * 16).fill(7) }, model }
}
const vatOf = (b: Baked): Uint16Array => ((b.bands[0].meshes[0].material as THREE.Material).userData.vat as { uVatPos: { value: THREE.DataTexture } }).uVatPos.value.image.data as unknown as Uint16Array
/** Where a joint is in a picture of the texture. */
const joint = (b: Baked, frame: number, name: (typeof JOINTS)[number], k: number): number => THREE.DataUtils.fromHalfFloat(vatOf(b)[(frame * 1024 + (JOINTS.length - 1 - JOINTS.indexOf(name))) * 4 + k])

const field = new THREE.Scene()
const crowd = new Crowd(field)
const els = (crowd as unknown as { els: Map<string, Baked> }).els
for (const [name, lib] of libs) {
  const { baked: b, model } = soldier(lib)
  const wasPunch = { ...b.spans.punch }
  const mark = vatOf(b)[wasPunch.start * 4096]
  assert.ok(await refit(b, model), `${name}: refitted`)
  els.set(name, b)
  assert.deepEqual(b.bands.map((q) => [q.meshes.length, q.tris]), [[1, 1], [1, 1]], 'nobody is drawn twice over')
  const g = gaitsOf(b)!
  assert.equal(vatOf(b)[b.spans.punch.start * 4096], mark, 'what is not a gait is as it was')
  assert.equal(b.spans.punch.frames, wasPunch.frames)
  assert.equal(b.grips[b.spans.idle.start * GRIPS * 16], 7)
  // the boots hold the ground: the body goes on by its stride, a standing toe goes back by as much
  for (let k = 0; k < GAITS.length; k++) {
    const step = g.ground[k] / STRIDE.frames
    let held = 0
    let slid = 0
    let reach = 0
    for (const side of ['ball_l', 'ball_r'] as const) {
      const low = Math.min(...Array.from({ length: STRIDE.frames }, (_, i) => joint(b, g.start[k] + i, side, 1)))
      for (let i = 0; i < STRIDE.frames; i++) {
        const a = g.start[k] + i
        const c = g.start[k] + ((i + 1) % STRIDE.frames)
        reach = Math.max(reach, joint(b, a, side, 2))
        if (joint(b, a, side, 1) > low + 0.012 || joint(b, c, side, 1) > low + 0.012) continue
        held++
        slid += Math.abs(joint(b, c, side, 2) - joint(b, a, side, 2) + step)
      }
    }
    assert.ok(held >= (k < 2 ? 6 : 3), `${name} at ${GAITS[k].speed} m/s: stands on the ground (${held})`)
    assert.ok(slid / held < 0.03 + 0.06 * step, `${name} at ${GAITS[k].speed} m/s: ${((slid / held) * 100).toFixed(1)} cm of slide where the body goes ${(step * 100).toFixed(1)}`)
    // no jump where the stride comes round
    let most = 0
    let seam = 0
    for (const j of JOINTS) for (let i = 0; i < STRIDE.frames; i++) {
      const [p, q] = [g.start[k] + i, g.start[k] + ((i + 1) % STRIDE.frames)]
      const d = Math.hypot(...[0, 1, 2].map((x) => joint(b, p, j, x) - joint(b, q, j, x)))
      if (i === STRIDE.frames - 1) seam = Math.max(seam, d)
      else most = Math.max(most, d)
    }
    assert.ok(seam <= most * 1.05, `${name} at ${GAITS[k].speed} m/s: ${seam} at the seam, ${most} within`)
  }
  // both fists and the head: where the horde's weapons and hats go
  const at = (b.spans.run.start + 3) * GRIPS * 16
  for (const w of [0, 1, 2]) {
    const m = new THREE.Matrix4().fromArray(b.grips, at + w * 16)
    assert.ok(Math.abs(m.determinant() - 1) < 1e-3 && b.grips[at + w * 16 + 13] > 0.5, `${name}: grip ${w}`)
  }
}
{
  // another body's soldier is left alone
  const { baked: b } = soldier(libs.get('fire')!)
  const before = vatOf(b)
  const other = walker(libs.get('fire')!)
  assert.equal(await refit(b, other), false)
  assert.ok(vatOf(b) === before && b.dur.run === 13 / ARMY.bakeFps && !gaitsOf(b))
}

// ---- in the game: the plugin on the real prototypes ----
const was = { prepare: Crowd.prototype.prepare, add: Crowd.prototype.add, gripAt: Crowd.prototype.gripAt, end: Crowd.prototype.end, draw: Stage3.prototype.draw, dispose: Stage3.prototype.dispose, figure: (Stage3.prototype as unknown as { figure: unknown }).figure }
const gait = { ...CROWD_GAIT }
const now = (): typeof was => ({ prepare: Crowd.prototype.prepare, add: Crowd.prototype.add, gripAt: Crowd.prototype.gripAt, end: Crowd.prototype.end, draw: Stage3.prototype.draw, dispose: Stage3.prototype.dispose, figure: (Stage3.prototype as unknown as { figure: unknown }).figure })
assert.equal(typeof was.figure, 'function', 'Stage3 still draws one soldier at a time')
const off = plugin.mount!({ scene: field } as unknown as FeatureContext)!
{
  // everybody else who draws with the crowd: `gaitCycles` and `crowdPose` now play the hero's stride
  const b = bakedOf(crowd, 'fire')!
  const g = gaitsOf(b)!
  for (const v of [1.5, 2.6, 4, 5.6, 7]) {
    const cycles = gaitCycles(v, 1, b.dur)
    const clip = gaitClip(v)
    const metres = g.ground[GAITS.findIndex((q) => q.clip === clip)]
    assert.ok(Math.abs(cycles * metres - v) < 1e-6, `${v} m/s: boots cover ${cycles * metres}`)
    // and a share of a stride shows that share of its pictures
    for (const share of [0, 0.3, 0.99]) {
      const f = frameAt(b.spans[clip], share * b.dur[clip] * g.scale[clip]!)
      assert.ok(Math.abs(f.a - b.spans[clip].start + f.k - share * STRIDE.frames) < 1e-6)
    }
  }
  const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 500)
  camera.position.set(0, 3, -10)
  camera.lookAt(0, 1, 0)
  camera.updateMatrixWorld()
  crowd.begin(camera)
  assert.ok(crowd.add('fire', 0, 0, 0, 0, 1, 'run', 0.5 * b.dur.run, 0, 0, 0))
  assert.equal(b.bands[0].anim.array[0], b.spans.run.start + STRIDE.frames / 2)
  // what is sent to the card is what crowd.ts itself sends
  const sent = (): unknown => b.bands.map((q) => [q.meshes.map((x) => [x.count, x.visible]), ...[q.matrix, q.anim, q.glow, q.fade].map((x) => x.updateRanges.map((r) => ({ ...r })))])
  crowd.end()
  crowd.end()
  const [mine, version] = [sent(), b.bands[0].anim.version]
  was.end.call(crowd)
  assert.deepEqual(mine, sent())
  assert.equal(b.bands[0].anim.version, version + 1)
  assert.equal(crowd.gripAt('fire', 'run', 0.5 * b.dur.run, 0), (b.spans.run.start + STRIDE.frames / 2) * GRIPS * 16)
}

// ---- 20 to 60 soldiers: spread out, in step with the ground, and what they cost ----
const men = (n: number) => (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: n }] })
const siege = (army: number, level: number): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: Array.from({ length: army / 6 }, (_, i) => `a${i}`).map(men(6)), defenders: ['e', 'f', 'g'].map(men(5)),
  wallLevel: level, turretLevel: level, player: 'attacker', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
const span = (v: readonly number[]): number => Math.max(...v) - Math.min(...v)
const hills = (x: number, z: number): number => 0.4 * Math.sin(x * 0.1) + 0.3 * Math.cos(z * 0.07)
const camera = new THREE.PerspectiveCamera(60, 844 / 390, 0.1, 600)
const flash = [1, 0.45, 0.2]

for (const [army, level, n] of [[30, 1, 20], [60, 5, 48], [108, 10, 60]] as const) {
  const m = siege(army, level)
  const a = new LargeArmy(m)
  assert.ok(Math.abs(a.alive - n) <= 6, `${n}: ${a.alive}`)
  const march = new March()
  m.begin()
  m.command({ command: 'attack-wall' })
  const last = new Map<number, { x: number; z: number; strides: number; pace: number }>()
  let widest = 0
  const off: number[] = []
  let posed = 0
  let drawn = 0
  let pictures = 0
  const spread: number[] = []
  for (let i = 0; i < 60 * 24; i++) {
    m.step(TICK)
    m.events.length = 0
    a.step(TICK)
    // behind the middle of the army, as the hero's camera is
    const up = a.figures.filter((f) => f.alive)
    const front = up.reduce((s, f) => s + f.z, 0) / up.length
    camera.position.set(0, 5, front - 22)
    camera.lookAt(0, 1, front + 20)
    camera.updateMatrixWorld()
    march.begin(TICK)
    crowd.begin(camera)
    for (const f of m.figures()) march.draw(crowd, f.side === 'attacker' ? 'fire' : 'earth', f, hills, flash)
    for (const f of a.figures) assert.ok(march.draw(crowd, 'fire', f, hills, flash))
    crowd.end()
    posed += march.posed
    drawn += march.drawn
    pictures++
    assert.ok(march.drawn <= SIEGE_LIMITS.low.soldiers, 'within the lowest tier')
    if (i % 20) continue
    if (i > 600) {
      const xs = up.map((f) => f.x)
      widest = Math.max(widest, span(xs))
      spread.push(span(xs))
      let gap = Infinity
      up.forEach((p, k) => up.forEach((q, j) => j > k && (gap = Math.min(gap, Math.hypot(p.x - q.x, p.z - q.z)))))
      assert.ok(gap > 0.6, `${n}: nobody stands in another (${gap})`)
      const third = [up.filter((f) => f.x < -12).length, up.filter((f) => Math.abs(f.x) <= 12).length, up.filter((f) => f.x > 12).length]
      assert.ok(Math.min(...third) >= 3, `${n}: left, middle and right ${third}`)
    }
    // whole strides made against the way really gone
    for (const f of up) {
      const s = march.strides(f.key)
      const p = last.get(f.key)
      if (p && p.pace > 2.4 && f.pace > 2.4 && Math.abs(p.pace - f.pace) < 0.2 && gaitFor(f.pace, -1) === gaitFor(p.pace, -1)) {
        const g = gaitsOf(bakedOf(crowd, 'fire')!)!
        const gone = Math.hypot(f.x - p.x, f.z - p.z)
        const near = [gaitFor(f.pace, -1) - 1, gaitFor(f.pace, -1), gaitFor(f.pace, -1) + 1].filter((k) => k >= 0 && k < GAITS.length)
        if (gone > 0.5) off.push(Math.min(...near.map((k) => Math.abs(((s - p.strides) * g.ground[k] * f.scale) / gone - 1))))
      }
      last.set(f.key, { x: f.x, z: f.z, strides: s, pace: f.pace })
    }
  }
  assert.ok(Math.min(...spread) > 60, `${n}: from flank to flank all the way (${Math.min(...spread)} m)`)
  off.sort((p, q) => p - q)
  const worst = off[Math.floor(off.length * 0.98)]
  assert.ok(worst < 0.1, `${n}: the boots cover the way that is gone (${worst})`)
  assert.ok(posed < drawn * 0.8, `${n}: far soldiers take fewer poses (${posed} of ${drawn})`)
  // garbage: everybody drawn again and again, on the move
  // (bodies of their own: what the siege's rules leave behind is not what is looked at)
  const list: Figure[] = [...m.figures(), ...a.figures].map((f) => ({ key: f.key, side: f.side, squad: f.squad, role: f.role, tier: f.tier, x: f.x + 1e-3, z: f.z + 1e-3, lift: f.lift, yaw: f.yaw + 1e-3, scale: f.scale, pace: 0.5, swing: f.swing, hitT: f.hitT, alive: f.alive, deadT: f.deadT, soldier: f.soldier }))
  const picture = (i: number): void => {
    for (let k = 0; k < list.length; k++) {
      const f = list[k]
      f.x += 0.01 * Math.sin(i / 30 + k)
      f.pace = 2.7 + 2.4 * Math.sin(i / 50 + k)
      f.yaw += 0.002
    }
    march.begin(TICK)
    crowd.begin(camera)
    for (let k = 0; k < list.length; k++) march.draw(crowd, list[k].side === 'attacker' ? 'fire' : 'earth', list[k], hills, flash)
    crowd.end()
  }
  for (let i = 0; i < 6000; i++) picture(i)
  const t0 = performance.now()
  for (let i = 0; i < 2000; i++) picture(i)
  const ms = (performance.now() - t0) / 2000
  const runs = Array.from({ length: 41 }, () => {
    const h = heap()
    for (let i = 0; i < 100; i++) picture(i)
    return (heap() - h) / 100
  }).filter((b) => b >= 0).sort((p, q) => p - q)
  const bytes = runs[runs.length >> 1]
  console.log(`${a.alive} in the army, ${list.length} bodies: ${Math.min(...spread).toFixed(0)}-${widest.toFixed(0)} m wide, boots off by ${(worst * 100).toFixed(1)}% at most, ${((100 * posed) / drawn).toFixed(0)}% of the poses new; ${ms.toFixed(3)} ms and ${bytes.toFixed(0)} bytes a picture`)
  assert.ok(bytes < BUDGET && bytes < MEANT, `${bytes} bytes a picture for ${list.length}`)
  assert.ok(ms < 1, `${ms} ms a picture`)
}

// ---- one soldier: nothing jumps, near and far ----
{
  const f: Figure = { key: 11, side: 'attacker', squad: 's', role: 'vanguard', tier: 1, x: 0, z: 0, lift: 0, yaw: 0, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null }
  const b = bakedOf(crowd, 'fire')!
  const eye = new THREE.PerspectiveCamera(60, 2, 0.1, 500)
  for (const away of [6, 25, 60]) {
    const march = new March()
    Object.assign(f, { x: 0, z: 0, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0 })
    let foot: number[] | null = null
    let most = 0
    let held = 0
    let changed = 0
    let lastPose = ''
    for (let i = 0; i < 420; i++) {
      // stands, walks, charges, strikes, is struck, stops
      const t = i * TICK
      const want = t < 1 ? 0 : t < 2.5 ? 1.8 : t < 5 ? 5.4 : 0
      f.pace += Math.max(-9 * TICK, Math.min(9 * TICK, want - f.pace))
      f.z += f.pace * TICK
      f.swing = t > 5.7 && t < 6.3 ? t - 5.7 : -1
      f.hitT = t > 6.5 ? t - 6.5 : 9
      eye.position.set(0, 2, f.z - away)
      eye.lookAt(0, 1, f.z)
      eye.updateMatrixWorld()
      march.begin(TICK)
      crowd.begin(eye)
      assert.ok(march.draw(crowd, 'fire', f, () => 0, flash))
      const [p, q, k] = march.shown(11)!
      const pose = `${p} ${q} ${k}`
      if (pose === lastPose) held++
      else changed++
      lastPose = pose
      const hand = [0, 1, 2].map((x) => joint(b, p, 'ball_l', x) * (1 - k) + joint(b, q, 'ball_l', x) * k)
      // (the stand-in's clips but the gaits are one point: the way there and back is what is looked at)
      if (foot && t > 1.4 && t < 5) most = Math.max(most, Math.hypot(...hand.map((v, x) => v - foot![x])))
      foot = hand
    }
    if (away === 6) assert.ok(most < 0.3 && held < 90, `a boot moves ${most} m from one picture to the next at most`)
    else assert.ok(changed < (away === 25 ? 260 : 190), `${away} m off: ${changed} poses in 420 pictures`)
  }
}

// ---- what a soldier does is what `crowdPose` says ----
{
  const b = bakedOf(crowd, 'fire')!
  const names: readonly CrowdClip[] = ['idle', 'punch', 'hit', 'death', 'stumble']
  const eye = new THREE.PerspectiveCamera(60, 2, 0.1, 500)
  eye.position.set(0, 2, -5)
  eye.lookAt(0, 1, 0)
  eye.updateMatrixWorld()
  let seed = 5
  const roll = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  const down = REACT.down
  for (let i = 0; i < 600; i++) {
    const s = { downT: roll() < 0.3 ? roll() * 1.6 : -1, sinceStagger: roll() < 0.3 ? roll() * 0.8 : 99, staggerLen: 0.6 }
    const f = { key: 7, side: 'attacker', squad: 's', role: 'vanguard', tier: 1, x: 0, z: 0, lift: 0, yaw: 0, scale: 1, pace: roll() < 0.5 ? 0 : 1 + roll() * 6, swing: roll() < 0.3 ? roll() * 0.6 : -1, hitT: roll() < 0.3 ? roll() * 0.4 : 9, alive: roll() < 0.85, deadT: roll() * 3, soldier: roll() < 0.6 ? s : null } as unknown as Figure
    const look: CrowdLook = { alive: f.alive, deadT: f.deadT, downT: f.soldier ? s.downT : -1, fall: down.fall, lie: down.lie, rise: down.rise, sinceStagger: f.soldier ? s.sinceStagger : 99, staggerLen: s.staggerLen, hitT: f.hitT, swing: f.swing >= 0 ? Math.min(1, f.swing / 0.6) : -1, speed: f.pace, stride: 0, idle: (7 % 97) * 0.37 }
    const want = crowdPose(look, b.dur)
    const march = new March()
    march.begin(0)
    crowd.begin(eye)
    assert.ok(march.draw(crowd, 'fire', f, () => 0, flash))
    const [p, , k] = march.shown(7)!
    if (names.includes(want.clip)) {
      const w = frameAt(b.spans[want.clip], want.t)
      assert.ok(Math.abs(p + k - (w.a + w.k)) < 1e-3, `${want.clip} at ${want.t}: ${p + k}, not ${w.a + w.k}`)
    } else assert.ok(p >= gaitsOf(b)!.start[0], want.clip)
  }
}

// ---- the look ----
{
  assert.deepEqual(['Hood_Skin', 'fire_hair', 'robe_cloth', 'boots', 'gold_trim', 'gem'].map((s) => kindOf(s.toLowerCase())), [KIND.skin, KIND.hair, KIND.cloth, KIND.leather, KIND.plate, KIND.plain])
  assert.deepEqual(['crowd-fire-near-skin', 'crowd-earth-far-x', 'eb-skin'].map(factionOfCrowd), ['flame', 'stone', null])
  const lib = THREE.ShaderLib.standard
  const vertex = lib.vertexShader.replace('#include <common>', '#include <common>\nvarying float vEbVar;')
  for (const kind of [KIND.skin, KIND.hair, KIND.cloth, KIND.leather, KIND.plate]) {
    const s = shade(vertex, lib.fragmentShader, kind)
    assert.ok(s.vertex.includes('vSoldier = transformed.y') && s.fragment.includes('asEdge') && s.fragment.includes('uniform vec3 asAccent'), `kind ${kind}`)
    for (const it of ['{', '(']) assert.equal(s.fragment.split(it).length, s.fragment.split(it === '{' ? '}' : ')').length)
    assert.ok(!/undefined|NaN|false/.test(s.fragment.replace(lib.fragmentShader, '')) || !/undefined|NaN/.test(s.fragment))
  }
  assert.equal(shade(lib.vertexShader, lib.fragmentShader, KIND.skin).fragment, lib.fragmentShader, 'only the crowd wears it')
  // one program for one, whatever layer was there; and off again
  const look = new SoldierLook()
  const mat = new THREE.MeshStandardMaterial({ name: 'robe_cloth' })
  mat.customProgramCacheKey = () => 'crowd'
  const mine = mat.onBeforeCompile
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat)
  mesh.name = 'crowd-fire-near-robe_cloth'
  look.dress(mesh)
  look.dress(mesh)
  assert.equal(look.size, 1)
  assert.equal(mat.customProgramCacheKey(), `crowd|ai-soldier-${KIND.cloth}`)
  look.dispose()
  assert.ok(mat.onBeforeCompile === mine && mat.customProgramCacheKey() === 'crowd' && look.size === 0)
}

// ---- gone without a trace ----
off()
assert.deepEqual(now(), was)
assert.deepEqual({ ...CROWD_GAIT }, gait)
for (const name of NAMES) {
  const b = bakedOf(crowd, name)!
  assert.ok(!gaitsOf(b) && b.dur.run * ARMY.bakeFps === b.spans.run.frames, 'the strides go on as clips of the crowd')
}
release()
assert.ok(LOD.near < LOD.far && !(plugin as { update?: unknown }).update, 'nothing of its own runs in a frame')
console.log('ai soldier realism armies: ok')
