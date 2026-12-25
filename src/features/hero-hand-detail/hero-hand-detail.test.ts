// The hero's hands: what the fingers do, the skin's layer, the wraps, and that nothing is left behind. Run with
//   node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-hand-detail/hero-hand-detail.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import { FINGERS, copyCurls, type HandCurls } from '../../game/hand-pose.ts'
import type { P3 } from '../../game/gear-shape.ts'
import type { FeatureContext } from '../types.ts'
import { CASTS, FIST, HAND, HandMind, POSES, moveHand, pickHand, type HandMoment } from './poses.ts'
import { WRAP_NAME } from './hands.ts'
import plugin, { createHeroHands } from './register.ts'
import { HandSkin, mapHand } from './skin.ts'
import { SPAN, WRAPS, covered, wrapGeometry, wristPoints, type SkinPoint } from './wraps.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`)
const curl = (h: HandCurls): number => FINGERS.reduce((n, f) => n + h.fingers[f].c1 + h.fingers[f].c2 + h.fingers[f].c3, 0) / 4
const at = (more: Partial<HandMoment> = {}): HandMoment => {
  return { alive: true, speed: 0, blocking: false, striking: false, charging: false, move: '', carried: false, foe: Infinity, ...more }
}

// --- what the hands do -------------------------------------------------------------------------------------------------
{
  assert.equal(pickHand(at()), 'rest')
  assert.equal(pickHand(at({ speed: 1.4 })), 'walk')
  assert.equal(pickHand(at({ speed: 6 })), 'run')
  assert.equal(pickHand(at({ foe: 4 })), 'ready')
  assert.equal(pickHand(at({ blocking: true, speed: 2 })), 'fist')
  assert.equal(pickHand(at({ striking: true, charging: true })), 'fist')
  assert.equal(pickHand(at({ charging: true })), 'cast')
  assert.equal(pickHand(at({ move: 'Fire_Wall', carried: true })), 'cast')
  assert.equal(pickHand(at({ carried: true })), 'game')
  assert.equal(pickHand(at({ alive: false, blocking: true })), 'game')
  for (const c of ['Rock_Gauntlets', 'Stone_Aerial_Kick', 'Fire_Jab']) assert.equal(moveHand(c), 'fist', c)
  for (const c of ['Water_Whip', 'Lightning', 'Kata_WaterWall']) assert.equal(moveHand(c), 'cast', c)
  assert.equal(moveHand('Stone_Ride'), 'ready')
}

// --- the shapes: open, at ease, closed; the little finger always further in -------------------------------------------------
{
  assert.ok(curl(POSES.rest) < curl(POSES.walk) && curl(POSES.walk) < curl(POSES.ready) && curl(POSES.ready) < curl(POSES.run) && curl(POSES.run) < curl(FIST), 'each a little more closed than the last')
  for (const h of Object.values(POSES)) for (let i = 1; i < 4; i++) assert.ok(h.fingers[FINGERS[i]].c1 > h.fingers[FINGERS[i - 1]].c1, 'a cascade')
  for (const id of FACTION_IDS) {
    assert.ok(curl(CASTS[id]) < curl(POSES.rest), `${id} opens the hand`)
    assert.ok(CASTS[id].fingers.index.spread - CASTS[id].fingers.pinky.spread > 0.2, `${id} spreads the fingers`)
  }
  assert.equal(new Set(FACTION_IDS.map((id) => JSON.stringify(CASTS[id]))).size, 4, 'each faction its own')
}

// --- over time: snaps shut, holds, opens; never jumps, the same at any frame rate ---------------------------------------------
{
  const fists: [HandCurls, HandCurls] = [copyCurls(FIST), copyCurls(FIST)]
  const run = (mind: HandMind, m: HandMoment, seconds: number, hz = 60): void => {
    for (let i = 0; i < Math.round(seconds * hz); i++) mind.step(1 / hz, m, 'tide', fists)
  }
  const mind = new HandMind()
  run(mind, at(), 1.5)
  near(mind.weight, 1, 0.001, 'at ease the hands are ours')
  near(curl(mind.cur[0]), curl(POSES.rest), 0.1, 'at rest')
  assert.notEqual(JSON.stringify(mind.cur[0]), JSON.stringify(mind.cur[1]), 'the two are not alike')
  run(mind, at({ blocking: true }), 0.15)
  assert.ok(mind.clench > 0.95 && curl(mind.cur[1]) > curl(FIST) * 0.93, 'closed within 0.15 s')
  run(mind, at(), HAND.hold.fist - 0.05)
  assert.equal(mind.state, 'fist', 'it stays a moment')
  run(mind, at(), 0.15)
  assert.equal(mind.state, 'rest')
  run(mind, at({ charging: true }), 0.5)
  near(curl(mind.cur[0]), curl(CASTS.tide), 0.25, 'open')
  assert.ok(mind.clench < 0.01)
  run(mind, at({ carried: true }), 1)
  assert.ok(mind.weight < 0.001, 'and the game has them back')
  const was = JSON.stringify(mind.cur)
  mind.step(0, at({ blocking: true }), 'tide', fists)
  assert.equal(JSON.stringify(mind.cur), was, 'nothing moves while time stands')

  const [slow, fast] = [new HandMind(), new HandMind()]
  for (const [m, hz] of [[slow, 30], [fast, 120]] as const) for (const w of [at(), at({ striking: true }), at({ speed: 2 })]) run(m, w, 0.2, hz)
  near(curl(slow.cur[0]), curl(fast.cur[0]), 0.05, '30 and 120 frames a second')
  assert.deepEqual(POSES.rest.fingers.index.c1, 0.2, 'the shapes themselves are never written to')
}

// --- a hand to work on: arms out, palms down ----------------------------------------------------------------------------------
const joints = new Map<string, P3>([['lowerarm_l', [0.45, 1.455, -0.069]], ['hand_l', [0.706, 1.455, -0.069]]])
FINGERS.forEach((f, i) => {
  for (let k = 0; k < 4; k++) joints.set(k < 3 ? `${f}_0${k + 1}_l` : `${f}_04_leaf_l`, [0.8 + k * 0.03, 1.455 - k * 0.002, -0.04 - i * 0.02])
})
for (let k = 0; k < 4; k++) joints.set(k < 3 ? `thumb_0${k + 1}_l` : 'thumb_04_leaf_l', [0.73 + k * 0.025, 1.445 - k * 0.006, -0.04 + k * 0.012])
{
  const map = mapHand(joints)!
  assert.equal(map.joints.length, 20)
  assert.ok(map.palm[1] < -0.9, 'the palm looks down')
  assert.ok(map.across[2] > 0.9, 'from the little finger to the first')
  const bare = new Map(joints)
  bare.delete('index_04_leaf_l')
  near(mapHand(bare)!.joints[3][0], 0.8855, 0.0001, 'a tip is guessed where there is no bone')
  bare.delete('ring_02_l')
  assert.equal(mapHand(bare), null, 'no whole hand, no layer')
}

// --- the layer on the skin --------------------------------------------------------------------------------------------------------
type Shader = Parameters<THREE.Material['onBeforeCompile']>[0]
const compiled = (mat: THREE.Material): Shader => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader } as unknown as Shader
  mat.onBeforeCompile(sh, null as unknown as THREE.WebGLRenderer)
  return sh
}
{
  const map = mapHand(joints)!
  const mat = new THREE.MeshPhysicalMaterial({ name: 'skin' })
  let theirs = 0
  const before = (mat.onBeforeCompile = () => void theirs++)
  const key = (mat.customProgramCacheKey = () => 'body')
  const one = new HandSkin(mat, map)
  assert.equal(mat.customProgramCacheKey(), 'body|hero-hands')
  const sh = compiled(mat)
  assert.equal(theirs, 1, 'what was there still runs')
  for (const s of ['ebHandSkin(diffuseColor.rgb)', 'roughnessFactor + ebHandRough', 'normal = ebHandBump(normal)']) assert.ok(sh.fragmentShader.includes(s), s)
  assert.ok(sh.vertexShader.includes('vHandP = position'))
  assert.equal(sh.uniforms.uHandK.value, one.k)
  one.dispose()
  assert.equal(mat.onBeforeCompile, before)
  assert.equal(mat.customProgramCacheKey, key)
  assert.equal(one.k.x, 0)
  // three.js finds the first program again by its key, with the first uniforms
  const two = new HandSkin(mat, map)
  assert.equal(two.k, one.k, 'the same ones a second time')
  assert.equal(two.k.x, 1)
  // somebody else's layer over ours stays
  const over = (mat.onBeforeCompile = () => {})
  two.dispose()
  assert.equal(mat.onBeforeCompile, over)
  assert.equal(two.k.x, 0, 'ours shows nothing any more')

  const plain = new THREE.MeshStandardMaterial()
  new HandSkin(plain, map).dispose()
  assert.ok(!Object.hasOwn(plain, 'onBeforeCompile') && !Object.hasOwn(plain, 'customProgramCacheKey'), 'nothing left on a plain one')
}

// --- the wraps -----------------------------------------------------------------------------------------------------------------------
const BONES = ['lowerarm_l', 'hand_l', 'lowerarm_r', 'hand_r', 'thumb_01_l']
const wrist: SkinPoint[] = []
for (let x = 0.64; x < 0.75; x += 0.006) for (let a = 0; a < 24; a++) {
  const r = (a / 24) * Math.PI * 2
  wrist.push({ p: [x, 1.455 + 0.019 * Math.cos(r), -0.069 + 0.028 * Math.sin(r)], material: 'skin', bones: [['hand_l', 1]] })
}
{
  const sleeve: SkinPoint = { p: [0.69, 1.5, -0.069], material: 'robe', bones: [['lowerarm_l', 1]] }
  const bracer: SkinPoint = { p: [0.69, 1.455 + 0.04, -0.069], material: 'leather', bones: [['lowerarm_l', 1]] }
  const thumb: SkinPoint = { p: [0.71, 1.455, -0.04], material: 'skin', bones: [['thumb_01_l', 0.9], ['hand_l', 0.1]] }
  const kept = wristPoints([...wrist, sleeve, bracer, thumb])
  assert.ok(kept.length > 100 && ![sleeve, bracer, thumb].some((p) => kept.includes(p)), 'the wrist and nothing else')
  assert.equal(wrapGeometry([], BONES, 'flame'), null)
  for (const id of FACTION_IDS) {
    const g = wrapGeometry(kept, BONES, id)!
    const [pos, si, sw] = ['position', 'skinIndex', 'skinWeight'].map((n) => g.getAttribute(n))
    assert.ok(g.index!.count / 3 < 4500, `${id}: ${g.index!.count / 3} triangles`)
    let left = 0
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const r = Math.hypot(pos.getY(i) - 1.455, pos.getZ(i) + 0.069)
      assert.ok(Math.abs(x) > SPAN.from - 0.02 && Math.abs(x) < SPAN.to + 0.03 && r > 0.012 && r < 0.05, `${id}: a point astray at ${x}, ${r}`)
      if (x > 0) left++
      let sum = 0
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k)
        sum += w
        if (w > 0) assert.ok(BONES[si.getComponent(i, k)].endsWith(x > 0 ? '_l' : '_r'), `${id}: each wrist follows its own arm`)
      }
      near(sum, 1, 0.01, `${id}: shares`)
    }
    assert.equal(left * 2, pos.count, `${id}: both wrists alike`)
    assert.ok(covered([g]), 'something lies on the wrists now')
  }
  assert.equal(new Set(FACTION_IDS.map((id) => WRAPS[id].cloth.join())).size, 4)
  assert.ok(!covered([new THREE.BoxGeometry(0.3, 0.3, 0.3).translate(0, 1.4, 0)]), 'a sash is no bracer')
}

// --- the plugin on stand-in bodies ----------------------------------------------------------------------------------------------------
{
  assert.equal(plugin.id, 'hero-hand-detail')
  const proto = CaptainAnimator.prototype
  const first = proto.update
  let posed = 0
  const theirs = (proto.update = function () {
    posed++
  })

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(wrist.flatMap((s) => s.p), 3))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(wrist.flatMap(() => [1, 0, 0, 0]), 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wrist.flatMap(() => [1, 0, 0, 0]), 4))
  /** figure > turning part > the body's own root, as in the game */
  const body = (name: string, x: number) => {
    const [fig, twist, root] = [new THREE.Group(), new THREE.Group(), new THREE.Group()]
    fig.name = name
    fig.position.x = x
    fig.add(twist.add(root))
    const names = ['lowerarm_l', 'hand_l', 'lowerarm_r', 'hand_r', ...[...joints.keys()].slice(2)]
    const bones = names.map((n) => {
      const b = new THREE.Bone()
      b.name = n
      const p = joints.get(n) ?? joints.get(n.replace('_r', '_l'))!
      b.position.set(n.endsWith('_r') ? -p[0] : p[0], p[1], p[2])
      root.add(b)
      return b
    })
    root.updateMatrixWorld(true)
    const mat = new THREE.MeshPhysicalMaterial({ name: 'skin' })
    const mesh = new THREE.SkinnedMesh(geo, mat)
    root.add(mesh)
    mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4())
    const applied: HandCurls[] = []
    const hands = ['l', 'r'].map((side) => ({ side, fist: copyCurls(FIST), fingers: new Map(), apply: (c: HandCurls) => applied.push(c) }))
    const animator = Object.assign(Object.create(proto) as object, { root, hands }) as unknown as CaptainAnimator
    return { fig, root, mat, animator, applied, wraps: () => root.getObjectByName(WRAP_NAME) as THREE.SkinnedMesh | undefined }
  }
  const scene = new THREE.Scene()
  const [me, foe] = [body('', 1), body('', 5)]
  scene.add(me.fig, foe.fig)
  const player = { x: 1, y: 0, z: 0 }
  const ctx = { phase: 'playing', mode: 'duel', element: 'water', player: () => player } as unknown as FeatureContext & { mode: string; phase: string }
  const state = { alive: true, speed: 0, blocking: true, comboStep: -1, charging: false, cast: '', castLead: 0, bend: null, foeDist: 4, downT: -1, flying: null } as unknown as CaptainState
  const f = createHeroHands()
  const end = f.mount?.(ctx) as () => void
  const frame = (...who: (typeof me)[]): void => {
    f.update?.(ctx, 1 / 60)
    for (const b of who) b.animator.update(1 / 60, state)
  }
  for (let i = 0; i < 30; i++) frame(me, foe)
  assert.equal(posed, 60, 'the game still poses everybody')
  assert.equal(f.worn.size, 1)
  assert.equal(f.worn.get(me.animator)?.hands.faction, 'tide')
  assert.equal(f.worn.get(me.animator)?.hands.mind.state, 'fist')
  assert.ok(me.wraps() && !foe.wraps() && !foe.applied.length, 'the player, and nobody else')
  assert.equal(me.applied.length, 60, 'both hands, each frame')
  assert.ok(me.mat.customProgramCacheKey().endsWith('|hero-hands'))

  // the body is lent to somebody else
  player.x = 5
  frame(me, foe)
  frame(me, foe)
  assert.ok(!me.wraps() && foe.wraps(), 'they go with the player, not with the body')
  // armour from the character designer takes the wraps' place
  const plate = new THREE.SkinnedMesh(wrapGeometry(wristPoints(wrist), BONES, 'stone')!, new THREE.MeshStandardMaterial())
  plate.name = 'gear_plate'
  foe.root.add(plate)
  foe.root.userData.gear = [plate]
  frame(foe)
  assert.ok(!foe.wraps() && f.worn.size === 1, 'no wrap under a bracer')
  plate.removeFromParent()
  foe.root.userData.gear = []
  frame(foe)
  assert.ok(foe.wraps(), 'and back when it is off')
  // a match that is over takes its bodies along
  scene.remove(foe.fig)
  ctx.mode = 'menu'
  f.onModeChange?.(ctx, 'menu')
  assert.equal(f.worn.size, 0)

  // the walkable city's hero is known by name
  const town = body('base-hero-gale', 0)
  scene.add(town.fig)
  ctx.mode = 'city'
  frame(town)
  const wraps = town.wraps()!
  assert.equal(f.worn.get(town.animator)?.hands.faction, 'gale')
  let freed = 0
  wraps.geometry.addEventListener('dispose', () => freed++)
  ;(wraps.material as THREE.Material).addEventListener('dispose', () => freed++)
  end()
  assert.equal(freed, 2, 'shape and material are given back')
  assert.ok(!town.wraps() && f.worn.size === 0)
  assert.ok(!Object.hasOwn(town.mat, 'customProgramCacheKey') || !town.mat.customProgramCacheKey().includes('hero-hands'))
  assert.equal(proto.update, theirs, 'the game poses its bodies alone again')
  town.applied.length = 0
  town.animator.update(1 / 60, state)
  assert.equal(town.applied.length, 0)

  // a wrapper put on after ours is left alone, and ours only passes on
  const again = f.mount?.(ctx) as () => void
  const ours = proto.update
  const later = (proto.update = function (this: CaptainAnimator, dt: number, s: CaptainState) {
    ours.call(this, dt, s)
  })
  again()
  assert.equal(proto.update, later)
  town.animator.update(1 / 60, state)
  assert.equal(f.worn.size, 0)
  proto.update = first
}

console.log('hero-hand-detail tests passed')
