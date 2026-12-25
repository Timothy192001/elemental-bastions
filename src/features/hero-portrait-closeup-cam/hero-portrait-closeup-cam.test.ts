// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-portrait-closeup-cam/hero-portrait-closeup-cam.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { BaseWalker } from '../../bases/walker/index.ts'
import { RIM } from '../../game/captain.ts'
import feature, { createHeroCloseupFeature, whereIs } from './register.ts'
import { GAP, Glide, SHOTS, STUDIO, VIEW, between, fitRoom, glance, lensFor, makeOrbit, meets, nearestTurn, orbitOf, pictureHeight, raise, shotOf, type Box } from './rules.ts'
import { HeroCloseup, type Figure } from './session.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`)

// ------------------------------------------------------------------------------------------------------------- the rules
{
  assert.equal(SHOTS.map((s) => s.label).join(), 'Face,Hands,Full Body')
  for (const s of SHOTS) assert.equal(shotOf(s.id), s)

  // All of a shot is in the part the buttons leave, on every page.
  const free = { x: 0, y: 0, w: 1, h: 0.84 }
  for (const s of SHOTS) {
    for (const aspect of [844 / 390, 390 / 844, 16 / 10]) {
      const h = pictureHeight(s, aspect, free)
      assert.ok(h * free.h >= s.tall - 1e-9 && h * aspect * free.w >= s.wide - 1e-9, `${s.id} fits at ${aspect}`)
      // (and the lens it takes from there is a flattering one)
      assert.ok(lensFor(h, s.far) < 0.75, `${s.id} at ${aspect}: no wide lens`)
    }
  }
  near(2 * 3 * Math.tan(lensFor(1, 3) / 2), 1, 1e-9, 'the lens shows what it was asked for')
  assert.equal(lensFor(50, 1), VIEW.lens)

  near(nearestTurn(3, -3), 2 * Math.PI - 3, 1e-9, 'the shorter way round')

  // The game's camera read as an orbit stands where it stood.
  const o = orbitOf({ x: 4, y: 3, z: -2, dx: 0.48, dy: -0.6, dz: 0.64, lens: 0.9, ox: 0.1, oy: -0.2 }, 5, makeOrbit())
  const flat = Math.cos(o.pitch) * Math.exp(o.far)
  near(o.x + Math.sin(o.yaw) * flat, 4, 1e-9, 'x')
  near(o.y + Math.sin(o.pitch) * Math.exp(o.far), 3, 1e-9, 'y')
  near(o.z + Math.cos(o.yaw) * flat, -2, 1e-9, 'z')
  near(lensFor(Math.exp(o.tall), Math.exp(o.far)), 0.9, 1e-9, 'the lens')
  assert.deepEqual([o.ox, o.oy], [0.1, -0.2])

  // A glide is the same at every frame rate, never goes past its goal and gets there.
  const goal = { ...makeOrbit(), yaw: 2, far: 1 }
  const run = (fps: number, seconds: number): Glide => {
    const g = new Glide()
    let last = 0
    for (let i = 0; i < Math.round(fps * seconds); i++) {
      g.step(goal, 1 / fps, false)
      assert.ok(g.at.yaw >= last && g.at.yaw <= 2, 'no way back, not past it')
      last = g.at.yaw
    }
    return g
  }
  near(run(30, 0.5).at.yaw, run(120, 0.5).at.yaw, 1e-9, '30 and 120 frames a second')
  assert.ok(!run(60, 0.3).near(goal) && run(60, 2.5).near(goal))
  const g = new Glide()
  g.step(goal, 1 / 60, true)
  assert.ok(g.at.yaw > run(60, 1 / 60).at.yaw, 'a finger is followed closer')
  const was = g.at.yaw
  g.step(goal, 0, true)
  g.step(goal, NaN, true)
  assert.equal(g.at.yaw, was, 'no time, no way')
  g.jump(goal)
  assert.ok(g.near(goal))

  const a = { ...makeOrbit(), yaw: 3 }
  const b = { ...makeOrbit(), yaw: -3, x: 2 }
  const half = between(a, b, 0.5, makeOrbit())
  near(half.yaw, Math.PI, 1e-9, 'half way, by the back')
  assert.equal(half.x, 1)

  // A wall is kept off at once; away from it the camera goes out slowly.
  assert.equal(fitRoom(5, 5, 2, 0.016), 2 - VIEW.pad)
  near(fitRoom(1.7, 5, 20, 0.1), 1.7 + VIEW.out * 0.1, 1e-9, 'out again')
  assert.equal(fitRoom(5, 5, 0, 0.016), VIEW.least)
  assert.equal(fitRoom(9, 5, 20, 0.016), 5)

  // The head follows, and nobody's neck is wrung.
  assert.equal(glance(0), 0)
  assert.ok(glance(0.5) > 0.2 && glance(-0.5) < -0.2)
  for (let y = -7; y < 7; y += 0.05) {
    assert.ok(Math.abs(glance(y)) <= 0.45)
    assert.ok(Math.abs(glance(y + 0.05) - glance(y)) < 0.08, 'no jump')
  }
  near(glance(Math.PI), 0, 1e-9, 'not over the shoulder')

  // The button: in its place, over what is in the way, or away.
  const home: Box = { x: 100, y: 300, w: 120, h: 44 }
  assert.equal(raise(home, [], 0, 0), 0)
  const low: Box = { x: 90, y: 290, w: 50, h: 60 }
  const up = raise(home, [low], 0, 0)!
  assert.ok(up > 0 && !meets({ ...home, y: home.y - up }, low, GAP))
  assert.equal(raise(home, [{ x: 0, y: 0, w: 400, h: 400 }], 0, 0), null)
  assert.equal(raise(home, [], 0, 40), 40, 'it does not hop back and forth')
  assert.equal(raise(home, [low], 280, 0), null)
}

// ------------------------------------------------------------------------------------------------- the borrowed camera
const canvas = {}
const host = { contains: (e: unknown) => e === canvas } as unknown as HTMLElement
const painter = (target: unknown = null, on: unknown = canvas): THREE.WebGLRenderer => ({ getRenderTarget: () => target, domElement: on }) as unknown as THREE.WebGLRenderer

const makeHero = () => {
  const root = new THREE.Group()
  const body = new THREE.Group()
  const rimU = { value: new THREE.Vector4(1, 0, 0, 0.02) }
  body.userData.rimU = rimU
  for (const [name, x, y] of [['Head', 0, 1.6], ['hand_l', 0.4, 0.9], ['hand_r', -0.4, 0.9]] as const) {
    const bone = new THREE.Bone()
    bone.name = name
    bone.position.set(x, y, 0)
    body.add(bone)
  }
  root.add(body)
  root.position.set(3, 0, 5)
  const hero: Figure = { root, captain: { root: body }, state: { lookYaw: 0.3 } }
  const scene = new THREE.Scene()
  scene.add(root)
  scene.updateMatrixWorld(true)
  const camera = new THREE.PerspectiveCamera(55, 844 / 390, 0.1, 100)
  camera.position.set(3, 2.5, 0)
  camera.lookAt(3, 1.2, 5)
  camera.updateMatrixWorld()
  return { hero, scene, camera, rimU }
}
type Stage = ReturnType<typeof makeHero>
const stateOf = (s: Stage) => ({ p: s.camera.position.toArray(), q: s.camera.quaternion.toArray(), fov: s.camera.fov, view: s.camera.view && { ...s.camera.view }, m: s.camera.projectionMatrix.toArray(), rim: s.rimU.value.toArray(), color: RIM.color.value.toArray(), fill: RIM.viewFill.value })
/** One draw: what the picture was taken with. */
const draw = (s: Stage, r = painter()) => {
  const args = [r, s.scene, s.camera, null] as unknown as Parameters<THREE.Scene['onBeforeRender']>
  s.scene.onBeforeRender(...args)
  const taken = stateOf(s)
  s.scene.onAfterRender(...args)
  return taken
}

{
  const s = makeHero()
  let before = 0
  let after = 0
  const mineB = () => void before++
  const mineA = () => void after++
  s.scene.onBeforeRender = mineB
  s.scene.onAfterRender = mineA
  const c = new HeroCloseup(s.hero, s.scene, { host, calm: true })
  const was = stateOf(s)
  c.update(0.016)
  draw(s)
  for (let i = 0; i < 90; i++) c.update(0.05)
  const face = draw(s)
  assert.ok(face.p.some((v, i) => Math.abs(v - was.p[i]) > 1), 'the picture is taken from elsewhere')
  assert.ok(face.fov < 25 && face.view?.enabled)
  near(face.p[1], 1.72, 0.1, 'at the height of the eyes')
  assert.ok(face.p[2] > 6, 'from the front')
  assert.ok(face.rim[3] > 0.09 && face.fill >= STUDIO.fill * 0.95, 'the light is on')
  assert.deepEqual(stateOf(s), was, 'and everything is as it was')
  assert.ok(before === 2 && after === 2, 'others are still told')

  // Not ours: a draw into a texture, and another page's renderer.
  assert.deepEqual(draw(s, painter({})), was)
  assert.deepEqual(draw(s, painter(null, {})), was)

  // A draw that threw is made good by the next.
  const args = [painter(), s.scene, s.camera, null] as unknown as Parameters<THREE.Scene['onBeforeRender']>
  s.scene.onBeforeRender(...args)
  draw(s)
  assert.deepEqual(stateOf(s), was)

  // Hands: one, then the other.
  c.look('hands')
  c.update(0.05)
  near(c.info().at[0], 3.4, 1e-6, 'the left')
  c.look('hands')
  c.update(0.05)
  near(c.info().at[0], 2.6, 1e-6, 'the right')
  c.look('body')
  c.update(0.05)
  assert.ok(c.info().tall > 2 && c.info().still)

  // A drag as far as one likes; not over the head, not through the ground.
  c.turn(4000, 9000)
  c.update(0.05)
  near(c.info().pitch, VIEW.high, 1e-9, 'from above')
  c.turn(0, -9000)
  c.update(0.05)
  assert.ok(draw(s).p[1] >= VIEW.floor - 1e-9)
  for (let i = 0; i < 50; i++) c.zoomBy(2)
  c.update(0.05)
  const wide = c.info().tall
  for (let i = 0; i < 50; i++) c.zoomBy(0.5)
  c.update(0.05)
  near(wide / c.info().tall, VIEW.wide / VIEW.near, 1e-6, 'the zoom has two ends')

  // The head looks at the camera, and the city gets its own wish back.
  c.look('face')
  c.update(0.05)
  let turned = 0
  c.posed(() => { turned = s.hero.state.lookYaw })
  near(turned, glance(shotOf('face').yaw), 1e-6, 'the head')
  assert.equal(s.hero.state.lookYaw, 0.3)

  c.leave()
  assert.ok(c.done, 'Reduce Motion: no way back is shown')
  assert.ok(s.scene.onBeforeRender === mineB && s.scene.onAfterRender === mineA)
  assert.deepEqual(draw(s), was)
}
{
  // With its glides: it starts from the game's own picture, and goes back to it.
  const s = makeHero()
  const c = new HeroCloseup(s.hero, s.scene, { host, calm: false, room: (_x, _y, _z, _dx, dz, _rise, most) => (dz > 0.5 ? 1 : most) }) // (a wall before the hero)
  const was = stateOf(s)
  const first = draw(s)
  for (let i = 0; i < 3; i++) near(first.p[i], was.p[i], 0.02 + VIEW.floor, 'no cut at the start')
  for (let i = 0; i < 200; i++) c.update(1 / 60)
  assert.ok(c.info().still)
  const wall = draw(s)
  near(Math.hypot(wall.p[0] - c.info().at[0], wall.p[1] - c.info().at[1], wall.p[2] - c.info().at[2]), 1 - VIEW.pad, 0.02, 'in front of the wall')
  near(2 * (1 - VIEW.pad) * Math.tan((wall.fov * Math.PI) / 360), c.info().tall, 0.02, 'and all of the face in it')
  c.leave()
  for (let i = 0; i < 100 && !c.done; i++) {
    c.update(1 / 60)
    if (!c.done && c.info().leaving && i === 40) {
      const last = draw(s)
      for (let k = 0; k < 3; k++) near(last.p[k], was.p[k], 0.05, 'nearly home')
      near(last.fov, was.fov, 1, 'its lens')
    }
  }
  assert.ok(c.done)
  assert.ok(!Object.hasOwn(s.scene, 'onBeforeRender') && !Object.hasOwn(s.scene, 'onAfterRender'), 'nothing is left on the scene')
  assert.deepEqual(draw(s), was)
}

// ------------------------------------------------------------------------------------------------------------ the plugin
{
  assert.equal(feature.id, 'hero-portrait-closeup-cam')
  assert.ok(feature.label && feature.mount && feature.update && feature.onModeChange)

  const s = makeHero()
  assert.equal(whereIs(s.hero)?.city, false)
  const yard = new THREE.Group()
  yard.name = 'outpost'
  s.scene.add(yard)
  assert.equal(whereIs(s.hero)?.city, true)
  s.hero.root.removeFromParent()
  assert.equal(whereIs(s.hero), null)

  // On and off again: what it wraps is as it was.
  const doc = globalThis as unknown as Record<string, unknown>
  const heard: string[] = []
  doc.addEventListener = (t: string) => heard.push(`+${t}`)
  doc.removeEventListener = (t: string) => heard.push(`-${t}`)
  const node = { textContent: '', id: '', remove: () => void heard.push('style') }
  doc.document = { createElement: () => node, head: { append() {}, appendChild() {} }, querySelector: () => null, getElementById: () => null }
  const own = (): unknown[] => [BaseHero.prototype.update, BaseHero.prototype.dispose, BaseWalker.prototype.update, BaseWalker.prototype.setColliders]
  const was = own()
  const plugin = createHeroCloseupFeature()
  const ctx = { mode: 'city' } as Parameters<NonNullable<typeof plugin.mount>>[0]
  const off = plugin.mount!(ctx)
  assert.ok(own().every((f, i) => f !== was[i]))
  plugin.update?.(ctx, 1)
  plugin.onModeChange?.(ctx, 'menu')
  assert.equal(plugin.session, null)
  assert.equal(typeof off, 'function')
  ;(off as () => void)()
  assert.deepEqual(own(), was)
  assert.deepEqual(heard, ['+keydown', '-keydown', 'style'])
}

console.log('hero-portrait-closeup-cam: ok')
