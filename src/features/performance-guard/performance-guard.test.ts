import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BUDGET, newBudget } from '../../game/frame-budget.ts'
import { Plumes } from '../../game/plume-visuals.ts'
import { plumes, setPlumes } from '../../game/plumes.ts'
import type { FeatureContext } from '../types.ts'
import { CityGuard } from './city-guard.ts'
import { LEAST, Thinner, pixelsFor, readout } from './rules.ts'
import { CityWatch, type CityView } from './watch.ts'

const near = (a: number, b: number, what: string, by = 1e-6): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)

// ---- the ladder in a city's pixels: full at the top, never up on the way down, the city's own floor at the bottom
for (const [tier, top] of [['low', 1.25], ['low', 1], ['medium', 1.5], ['high', 2], ['low', 0.6]] as const) {
  const b = newBudget(tier)
  let was = Infinity
  for (b.step = 0; b.step < BUDGET.steps[tier].length; b.step++) {
    const now = pixelsFor(b, top)
    if (b.step === 0) near(now, top, `${tier} top`)
    assert.ok(now <= was, `${tier} ${b.step}: more pixels on a lower step`)
    was = now
  }
  near(was, Math.min(top, LEAST), `${tier} floor`)
}
for (const share of [0, 0.4, 0.75, 1]) {
  const t = new Thinner()
  let n = 0
  for (let i = 0; i < 1000; i++) if (t.pass(share)) n++
  assert.ok(share === 0 ? n === 0 : share === 1 ? n === 1000 : n > 1000 * share * 0.6 && n <= 1000 * share + 1, `${share}: ${n}`)
}
assert.equal(readout({ by: 'guard', tier: 'low', step: 2, steps: 3, pixels: 0.7, shadowEvery: 0, particles: 0.4, capped: true }), 'low 2/2* 0.70x\nsh off fx 40%')
assert.equal(readout({ by: 'set', tier: 'high', step: 0, steps: 1, pixels: 2, shadowEvery: 1, particles: 1, capped: false }), 'high set 2.00x\nsh 1/1 fx 100%')

// ---- a city's renderer, as much of it as three.js would do
class Renderer {
  domElement = { width: 0, height: 0, isConnected: true, closest: (s: string) => (this.page && s.includes(this.page) ? {} : null) }
  shadowMap = { enabled: true, autoUpdate: true }
  page = '.ebct-root'
  wiped = 0
  shadowsDrawn = 0
  seen: number[] = []
  private ratio = 1
  private w = 800
  private h = 400
  render: (s: THREE.Scene, c?: THREE.Camera) => void
  setPixelRatio: (v: number) => void
  setSize: (w: number, h: number, style?: boolean) => void
  constructor() {
    this.setPixelRatio = function (this: Renderer, v) {
      this.ratio = v
      this.setSize(this.w, this.h, false)
    }
    this.setSize = function (this: Renderer, w, h) {
      Object.assign(this, { w, h })
      this.domElement.width = Math.floor(w * this.ratio)
      this.domElement.height = Math.floor(h * this.ratio)
      this.wiped++
    }
    this.render = function (this: Renderer, s) {
      if (this.shadowMap.autoUpdate) this.shadowsDrawn++
      s.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        const a = [this, s, null, o.geometry, o.material, null] as unknown as Parameters<THREE.Mesh['onBeforeRender']>
        o.onBeforeRender(...a)
        if (o.name === 'city-motes') this.seen.push((o.geometry as THREE.InstancedBufferGeometry).instanceCount)
        o.onAfterRender(...(a as unknown as Parameters<THREE.Mesh['onAfterRender']>))
      })
    }
  }
  getPixelRatio(): number { return this.ratio }
  getSize(v: THREE.Vector2): THREE.Vector2 { return v.set(this.w, this.h) }
}

function city(ratio = 1.5) {
  const r = new Renderer()
  r.setPixelRatio(ratio)
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight()
  sun.name = 'city-sun'
  sun.castShadow = true
  sun.shadow.map = {} as THREE.WebGLRenderTarget
  const cards = new THREE.InstancedBufferGeometry()
  cards.instanceCount = 100
  const motes = new THREE.Mesh(cards)
  motes.name = 'city-motes'
  scene.add(sun, motes)
  const camera = new THREE.PerspectiveCamera()
  return { r, scene, sun, cards, motes, view: { renderer: r as unknown as THREE.WebGLRenderer, scene, sun } as CityView, draw: () => r.render(scene, camera) }
}

/** `s` seconds at `fps`, each frame told of and drawn. */
function play(g: CityGuard, c: ReturnType<typeof city>, s: number, fps: number, cards: Plumes | null = null): void {
  for (let i = 0; i < s * fps; i++) {
    g.frame(1 / fps, cards)
    c.draw()
  }
}

// ---- down on slow frames, and all the way back
{
  const c = city()
  const own = { render: c.r.render, setPixelRatio: c.r.setPixelRatio, setSize: c.r.setSize }
  const g = new CityGuard(c.view, 'medium')
  play(g, c, 5, 60)
  assert.equal(g.budget.step, 0)
  near(c.r.getPixelRatio(), 1.5, 'nothing taken from good frames')
  assert.equal(c.r.seen.at(-1), 100)

  // (the frames get shorter with each step, so the ladder is worth it)
  for (let i = 0; i < 400; i++) {
    g.frame([0.04, 0.034, 0.03, 0.026, 0.022][g.budget.step], null)
    c.draw()
  }
  assert.equal(g.budget.step, 4)
  near(c.r.getPixelRatio(), LEAST, 'the floor')
  assert.ok(c.r.seen.at(-1)! < 100, 'fewer motes')
  assert.equal(c.cards.instanceCount, 100, 'the count is whole outside a draw')
  const from = c.r.shadowsDrawn
  play(g, c, 1, 45)
  near(c.r.shadowsDrawn - from, 22, 'shadows every other frame', 1)
  assert.equal(c.r.shadowMap.autoUpdate, true, 'and the switch is as it was')
  c.sun.shadow.map = null
  const at = c.r.shadowsDrawn
  c.draw()
  c.draw()
  assert.equal(c.r.shadowsDrawn, at + 2, 'a map that was thrown away is not waited for')

  // the city takes pixels away by itself: heard, and not done; and the picture is not wiped after the draw
  const wiped = c.r.wiped
  c.r.setPixelRatio(1.2)
  c.r.setSize(800, 400, false)
  assert.equal(c.r.wiped, wiped)
  // a phone that is turned
  c.r.setSize(400, 800, false)
  assert.equal(c.r.domElement.height, Math.floor(800 * c.r.getPixelRatio()))

  play(g, c, 60, 60)
  assert.equal(g.budget.step, 0)
  near(c.r.getPixelRatio(), 1.5, 'sharp again')
  assert.equal(c.r.seen.at(-1), 100)

  g.dispose()
  assert.deepEqual([c.r.render === own.render, c.r.setPixelRatio === own.setPixelRatio, c.r.setSize === own.setSize], [true, true, true])
  near(c.r.getPixelRatio(), 1.2, 'what the city asked for last')
  assert.ok(!Object.hasOwn(c.motes, 'onBeforeRender') || c.motes.onBeforeRender === THREE.Object3D.prototype.onBeforeRender)
}

// ---- 30 a second whatever is drawn (a phone's low power mode): the pixels come back
{
  const c = city()
  const g = new CityGuard(c.view, 'low')
  play(g, c, 20, 30)
  assert.ok(g.reading().capped)
  near(c.r.getPixelRatio(), 1.5, 'nothing given up for nothing')
}

// ---- frames in which nothing was drawn do not count, nor does another scene
{
  const c = city()
  const g = new CityGuard(c.view, 'medium')
  for (let i = 0; i < 200; i++) g.frame(0.1, null)
  assert.equal(g.budget.step, 0)
  c.r.render(new THREE.Scene())
  g.frame(0.1, null)
  assert.equal(g.budget.step, 0)
}

// ---- the raid's cards: fewer while frames are late, a light is never left out, and the pool is given back
{
  const c = city()
  const g = new CityGuard(c.view, 'low')
  const were = plumes()
  const pool = new Plumes(new THREE.Scene())
  setPlumes(were)
  const smoke = (): number => {
    const from = pool.made
    for (let i = 0; i < 100; i++) pool.smoke(0, 0, 0, 0, 0, 0, 1, 1, 0)
    return pool.made - from
  }
  play(g, c, 1, 60, pool)
  assert.ok(smoke() >= 98)
  play(g, c, 1, 20, pool)
  assert.ok(smoke() < 80, 'thinner smoke')
  const from = pool.made
  for (let i = 0; i < 20; i++) pool.glow(0, 0, 0, 1, 1, 0xffffff)
  assert.equal(pool.made - from, 20)
  g.frame(1 / 60, null)
  assert.equal(smoke(), 100)
  assert.ok(!Object.hasOwn(pool, 'write'))
}

// ---- finding the city: not a sky, not another page; three.js is let go of
{
  const w = new CityWatch()
  let found: CityView | null = null
  w.start((v) => (found = v))
  const c = city()
  const sky = new THREE.Scene()
  sky.add(new THREE.Mesh())
  c.r.render(sky)
  assert.equal(found, null)
  c.r.page = ''
  c.draw()
  assert.equal(found, null)
  c.r.page = '.ebso-root'
  c.r.render(sky)
  c.draw()
  assert.equal((found as CityView | null)?.sun, c.sun)
  assert.ok(!w.listening && !Object.hasOwn(THREE.Mesh.prototype, 'onBeforeRender'))
}

// ---- the plugin: a guard in a city, none in a match or with a quality picked by hand
{
  Object.assign(globalThis, { location: { search: '' } })
  const { default: plugin } = await import('./register.ts')
  const page = { mode: 'menu' }
  const ctx = { get mode() { return page.mode }, hook: () => ({ quality: 'low' }) } as unknown as FeatureContext
  const go = (mode: string): void => {
    page.mode = mode
    plugin.onModeChange?.(ctx, mode)
    plugin.update?.(ctx, 1 / 60)
  }
  const off = plugin.mount?.(ctx)
  go('menu')
  go('duel')
  assert.ok(!plugin.watching && !plugin.guard)
  go('city')
  assert.ok(plugin.watching)
  const c = city()
  c.draw()
  plugin.update?.(ctx, 1 / 60)
  assert.ok(plugin.guard && !plugin.watching)
  // closed and opened again
  c.r.domElement.isConnected = false
  plugin.update?.(ctx, 1 / 60)
  assert.ok(!plugin.guard && plugin.watching)
  go('menu')
  assert.ok(!plugin.guard && !plugin.watching)
  if (off) off()
}
console.log('performance-guard: ok')
