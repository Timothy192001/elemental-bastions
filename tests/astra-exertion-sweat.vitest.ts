// Sweat on the face: how fast work wets it and rest dries it, where on the real heads it lies, that the skin keeps its one
// program, that a pause freezes it and a pooled body starts dry, and what a tick of it leaves for the garbage collector.
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { CaptainAnimator, CaptainLod, COAT, dressBody, levelBody, makeCaptainState, type CaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { lightFace } from '../src/game/hero-skin.ts'
import * as settings from '../src/game/settings.ts'
import { Surfaces } from '../src/features/astra-face-realism/materials.ts'
import skinPlugin from '../src/features/astra-realistic-character-skin/register.ts'
import { FACE, areas } from '../src/features/astra-exertion-sweat/face.ts'
import plugin, { measure, sweatTracker } from '../src/features/astra-exertion-sweat/register.ts'
import { Exertion, SWEAT, beadsOf, rate } from '../src/features/astra-exertion-sweat/rules.ts'
import { KEY, Layers, fits, sweatUniform } from '../src/features/astra-exertion-sweat/shader.ts'
import { Tracker, uniformOf } from '../src/features/astra-exertion-sweat/track.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = 'src/features/astra-exertion-sweat'
/** the two words this wave keeps out of every file (spelled in pieces, so this file does not hold them either) */
const OFF_LIMITS = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
const dt = 1 / 60
const original = {
  parts: CaptainLod.prototype.parts, set: CaptainLod.prototype.set,
  update: CaptainAnimator.prototype.update, sync: CaptainAnimator.prototype.sync,
}
const tier = COAT.strength.value
const offs: (() => void)[] = []

afterEach(() => {
  while (offs.length) offs.pop()!()
  state.paused = false
  state.mode = 'duel'
  COAT.strength.value = tier
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(CaptainLod.prototype.parts).toBe(original.parts)
  expect(CaptainLod.prototype.set).toBe(original.set)
  expect(CaptainAnimator.prototype.update).toBe(original.update)
  expect(CaptainAnimator.prototype.sync).toBe(original.sync)
})

const state = { paused: false, mode: 'duel' }
const ctx = {
  get paused() { return state.paused },
  get mode() { return state.mode },
  hook: () => ({ quality: 'high' }),
} as unknown as FeatureContext

function mount(p = plugin) {
  const off = p.mount!(ctx) as () => void
  offs.push(off)
  p.onModeChange?.(ctx, state.mode)
  return off
}

function compile(m: T.Material, lib: 'physical' | 'basic' = 'physical') {
  const sh = { ...T.ShaderLib[lib], uniforms: {} } as unknown as T.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

/** A body doing something for a while, its exertion stepped as its animator would. */
function run(ex: Exertion, seconds: number, s: CaptainState, each?: (t: number) => void) {
  for (let t = 0; t < seconds; t += dt) {
    each?.(t)
    ex.step(dt, s)
  }
}
const sprinting = (): CaptainState => ({ ...makeCaptainState(), speed: 6.2 })
const resting = (): CaptainState => ({ ...makeCaptainState(), speed: 0 })

describe('the plugin', () => {
  it('says who it is, runs in every mode, and keeps to its own words', () => {
    expect(plugin.id).toBe('astra-exertion-sweat')
    expect(plugin.label).toBeTruthy()
    expect(plugin.modes).toBeUndefined()
    const files = readdirSync(FOLDER)
    expect(files.length).toBeGreaterThanOrEqual(5)
    for (const f of [...files.map((f) => `${FOLDER}/${f}`), 'tests/astra-exertion-sweat.vitest.ts']) {
      const text = readFileSync(f, 'utf8')
      expect(`${f} ${OFF_LIMITS.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
      if (f.startsWith(FOLDER)) {
        expect(`${f} ${BANNED.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
        // nothing to press, no light of its own, no unseeded scatter, and the game's loop untouched
        expect(text).not.toMatch(/createElement\(|new (T|THREE)\.\w*Light\(|\bnew \w*Light\(|Math\.random|Math\.hypot|[\w)\]] *\*\* *[\w(]|game\/game\.ts/)
      }
    }
  })
})

describe('work and rest', () => {
  it('wets a face in about six seconds of all-out effort and dries it in about twenty of rest', () => {
    const ex = new Exertion()
    run(ex, 3, sprinting())
    expect(ex.level).toBeGreaterThan(0.35)
    expect(ex.level).toBeLessThan(0.6)
    run(ex, 3.6, sprinting())
    expect(ex.level).toBeGreaterThan(0.97)
    expect(ex.film).toBe(1)
    expect(ex.beads).toBe(1)
    run(ex, 10, resting())
    expect(ex.level).toBeGreaterThan(0.4)
    expect(ex.level).toBeLessThan(0.6)
    // the drops go before the sheen
    run(ex, 4, resting())
    expect(ex.beads).toBe(0)
    expect(ex.film).toBeGreaterThan(0.25)
    run(ex, 8, resting())
    expect(ex.level).toBe(0)
  })

  it('never wets a relaxed walk, wets a jog more slowly than a sprint', () => {
    const walk = new Exertion()
    run(walk, 60, { ...makeCaptainState(), speed: 1.6 })
    expect(walk.level).toBe(0)
    const jog = new Exertion()
    run(jog, 6, { ...makeCaptainState(), speed: 3.9 })
    expect(jog.level).toBeGreaterThan(0.1)
    expect(jog.level).toBeLessThan(0.5)
    expect(rate(1)).toBeCloseTo(1 / SWEAT.build, 6)
    expect(rate(0)).toBeCloseTo(-1 / SWEAT.dry, 6)
    expect(rate(SWEAT.even)).toBe(0)
  })

  it('counts a fight between its blows, a guard held and blows taken', () => {
    const fight = new Exertion()
    const s = resting()
    // a three-blow chain every 1.6 s, standing still
    run(fight, 8, s, (t) => {
      s.comboStep = t % 1.6 < 0.6 ? Math.floor((t % 1.6) / 0.2) : -1
    })
    expect(fight.level).toBeGreaterThan(0.75)
    const guard = new Exertion()
    run(guard, 8, { ...resting(), blocking: true })
    expect(guard.level).toBeGreaterThan(0.35)
    expect(guard.level).toBeLessThan(fight.level)
    const struck = new Exertion()
    const h = resting()
    run(struck, 6, h, (t) => {
      h.hits = Math.floor(t)
    })
    expect(struck.level).toBeGreaterThan(0.5)
  })

  it('dries the fallen and starts a new life dry', () => {
    const ex = new Exertion()
    run(ex, 7, sprinting())
    run(ex, 2, { ...sprinting(), alive: false })
    expect(ex.level).toBeLessThan(1)
    expect(ex.level).toBeGreaterThan(0.8)
    ex.step(dt, sprinting())
    expect(ex.level).toBeLessThan(0.01)
  })

  it('brings the drops out one level at a time', () => {
    expect(beadsOf(SWEAT.beads[0])).toBe(0)
    expect(beadsOf(SWEAT.beads[1])).toBe(1)
    let last = -1
    for (let l = 0; l <= 1; l += 0.01) {
      expect(beadsOf(l)).toBeGreaterThanOrEqual(last)
      last = beadsOf(l)
    }
  })
})

/** The real head of a fighter, from its file, as the game builds it. */
async function fighter(id: string) {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const bytes = readFileSync('public/models/forge/fighters/' + id + '.glb')
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  sculptHero(scene)
  levelBody(scene)
  const lod = new CaptainLod(scene)
  const parts = lod.parts()
  const materials = parts.map((p) => p.mesh.material as T.MeshPhysicalMaterial)
  for (const m of materials) lightFace(m)
  dressBody(scene, materials)
  const skinPart = parts.find((p) => (p.mesh.material as T.Material).userData.heroSkin)!
  return { scene, lod, parts, materials, skin: skinPart.mesh.material as T.MeshPhysicalMaterial, geo: skinPart.geo }
}

describe('on the real faces', () => {
  it.each(['stone', 'earth', 'water', 'fire', 'air'])('%s: sheen on brow, temples and nose, drops up top, eyes and hands clear', async (id) => {
    const { parts, geo } = await fighter(id)
    const face = measure(parts)!
    expect(face.x).toBeGreaterThan(1500)
    expect(face.x).toBeLessThan(1800)
    expect(face.y).toBeGreaterThan(25)
    expect(face.y).toBeLessThan(38)
    const p = geo.attributes.position
    const out = { film: 0, beads: 0 }
    let brow = 0, temple = 0, nose = 0, drops = 0, cheekMost = 0, hands = 0, lids = 0, lowDrops = 0
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * 1000, y = p.getY(i) * 1000 - face.x, z = p.getZ(i) * 1000
      areas(x, y, z, face.y, face.z, out)
      const ax = Math.abs(x)
      if (ax > 300) hands += out.film + out.beads
      const ex = ax - face.y, ey = (y - FACE.eye.lift) * FACE.eye.squash
      if (Math.sqrt(ex * ex + ey * ey) < FACE.eye.clear[0]) lids += out.film + out.beads
      if (ax < 30 && y > 30 && y < 55 && z > 40) brow = Math.max(brow, out.film)
      if (ax > 56 && ax < 70 && y > 0 && y < 30) temple = Math.max(temple, out.film)
      if (ax < 6 && y > -40 && y < -15 && z > 40) nose = Math.max(nose, out.film)
      if (out.beads > 0.5) drops++
      if (out.beads > 0 && y < 10 && ax < 40) lowDrops++
      if (ax > 35 && ax < 50 && y > -40 && y < -20 && z > 40) cheekMost = Math.max(cheekMost, out.film)
    }
    expect(brow).toBeGreaterThan(0.95)
    expect(temple).toBeGreaterThan(0.6)
    expect(nose).toBeGreaterThan(0.55)
    expect(drops).toBeGreaterThan(8)
    expect(lowDrops).toBe(0) // none on the lids, the cheeks or below the brows' middle
    expect(cheekMost).toBeLessThanOrEqual(FACE.cheek.k + 1e-9) // the cheeks keep their pores
    expect(lids).toBe(0)
    expect(hands).toBe(0)
  })

  it.each([true, false])('keeps one skin program through every change (sweat first: %s)', async (first) => {
    const initial = settings.getSettings()
    let change!: (s: settings.Settings) => void
    const listeners: ((s: settings.Settings) => void)[] = []
    vi.spyOn(settings, 'getSettings').mockReturnValue({ ...initial, quality: 'auto' })
    vi.spyOn(settings, 'onSettingsChange').mockImplementation((fn) => {
      listeners.push(fn)
      change = (s) => listeners.forEach((l) => l(s))
      return () => undefined
    })
    const { lod, parts, materials, skin } = await fighter('earth')
    const face = new Surfaces()
    face.apply(parts)
    const otherKeys = materials.filter((m) => m !== skin).map((m) => m.customProgramCacheKey())
    // Registry order, then the reverse order used by the isolated skin lab.
    mount(first ? plugin : skinPlugin)
    mount(first ? skinPlugin : plugin)
    lod.set(0)
    const key = skin.customProgramCacheKey()
    expect(key).toContain(KEY)
    const sh = compile(skin)
    const src = sh.fragmentShader
    expect(src.match(/uniform vec4 uSweat;/g)).toHaveLength(1)
    expect(src.match(/float swArea = 0\.0/g)).toHaveLength(1)
    const detail = src.indexOf('if (uSweat.z > 0.5)')
    expect(src.indexOf('swFilm = swArea * uSweat.x')).toBeGreaterThan(0)
    expect(detail).toBeGreaterThan(src.indexOf('swFilm = swArea * uSweat.x'))
    expect(src.indexOf('fwidth(swG1)')).toBeGreaterThan(detail)
    expect(src.indexOf('swDrop(swG1')).toBeGreaterThan(detail)
    const physical = src.indexOf('#include <lights_physical_fragment>')
    expect(src.indexOf('float swArea')).toBeLessThan(physical)
    expect(src.indexOf('material.specularF90 = mix(material.specularF90, 1.0, swSpec)')).toBeGreaterThan(physical)
    // the pores, the dermis and the complexion are all still there
    expect(sh.uniforms.uPores).toBeDefined()
    expect(sh.uniforms.uDermisEye).toBeDefined()
    expect(sh.vertexShader).toContain('vComplexion')
    expect(sh.vertexShader).toContain('vSweat = position * 1000.0;')
    expect(sh.uniforms.uSweat).toBe(uniformOf(skin))
    expect((sh.uniforms.uSweatFace.value as T.Vector4).x).toBeGreaterThan(1500)
    expect(materials.filter((m) => m !== skin).map((m) => m.customProgramCacheKey())).toEqual(otherKeys)
    const version = skin.version
    // Low, High, Auto at either tier, wet and dry: uniforms only
    const t = sweatTracker()!
    for (const quality of ['low', 'high', 'auto'] as const) {
      change({ ...initial, quality })
      for (const coat of [0, 1]) {
        COAT.strength.value = coat
        plugin.update!(ctx, dt)
        expect(t.detail).toBe(quality === 'low' || (quality === 'auto' && coat === 0) ? 0 : 1)
      }
    }
    uniformOf(skin).value.set(1, 1, 0, 3)
    expect(skin.customProgramCacheKey()).toBe(key)
    expect(skin.version).toBe(version)
    // a second look at the parts or a level change does not patch again
    lod.parts()
    lod.set(1)
    lod.set(0)
    expect(compile(skin).fragmentShader.match(/float swArea = 0\.0/g)).toHaveLength(1)
    if (first) offs.pop()!()
    offs.pop()!()
    expect(compile(skin).fragmentShader).not.toContain('uSweat')
    expect(skin.customProgramCacheKey()).not.toContain(KEY)
    face.dispose()
  })

  it('leaves a program it cannot read alone', () => {
    const sh = { vertexShader: 'void main(){}', fragmentShader: 'void main(){}', uniforms: {} }
    expect(fits(sh)).toBe(false)
    const layers = new Layers()
    const m = new T.MeshBasicMaterial()
    layers.put(m, sweatUniform(1), { value: new T.Vector4() })
    const out = compile(m, 'basic')
    expect(out.fragmentShader).not.toContain('uSweat')
    layers.dispose()
    expect(m.customProgramCacheKey()).toBe(T.Material.prototype.customProgramCacheKey.call(m))
  })
})

/** A body as the tracker sees it: a root with a skin under it. */
function body() {
  const root = new T.Group()
  const skin = new T.MeshPhysicalMaterial()
  skin.userData.heroSkin = true
  const child = new T.Group()
  child.add(new T.Mesh(new T.BufferGeometry(), skin))
  root.add(child, new T.Mesh(new T.BufferGeometry(), new T.MeshPhysicalMaterial()))
  return { root, skin, u: uniformOf(skin) }
}

describe('each body', () => {
  it('writes its own sheen and drops, freezes in a pause, and starts dry from the pool', () => {
    const t = new Tracker()
    const a = body(), b = body()
    const animA = {}, animB = {}
    const s = sprinting(), idle = resting()
    for (let i = 0; i < 480; i++) {
      t.tick(a.root, animA, dt, s)
      t.tick(b.root, animB, dt, idle)
    }
    // the exhausted fighter beside the rested one
    expect(a.u.value.x).toBe(1)
    expect(a.u.value.y).toBe(1)
    expect(b.u.value.x).toBe(0)
    expect(b.u.value.y).toBe(0)
    expect(a.u.value.w).not.toBe(b.u.value.w) // each its own scatter of drops
    t.paused = true
    for (let i = 0; i < 1200; i++) t.tick(a.root, animA, dt, idle)
    expect(a.u.value.x).toBe(1)
    expect(t.of(a.root)!.ex.level).toBeGreaterThan(0.97)
    t.paused = false
    for (let i = 0; i < 300; i++) t.tick(a.root, animA, dt, idle)
    expect(t.of(a.root)!.ex.level).toBeLessThan(0.85)
    expect(t.of(a.root)!.ex.level).toBeGreaterThan(0.7)
    // lent again: a fresh animator, or synced to its new soldier
    for (let i = 0; i < 480; i++) t.tick(a.root, animA, dt, s)
    t.tick(a.root, {}, dt, idle)
    expect(t.of(a.root)!.ex.level).toBeLessThan(0.01)
    for (let i = 0; i < 480; i++) t.tick(b.root, animB, dt, s)
    t.restart(b.root)
    expect(b.u.value.x).toBe(0)
    expect(t.of(b.root)!.ex.level).toBe(0)
    t.detail = 0
    t.tick(b.root, animB, dt, s)
    expect(b.u.value.z).toBe(0)
  })

  it('is stepped by every animator through the plugin, and the match pause holds it', () => {
    // the animator's own work is not under test: only what the plugin adds after it
    const proto = CaptainAnimator.prototype
    const own = vi.fn()
    proto.update = own
    proto.sync = vi.fn()
    offs.push(() => {
      proto.update = original.update
      proto.sync = original.sync
    })
    mount()
    const t = sweatTracker()!
    const a = body()
    const anim = Object.assign(Object.create(proto) as CaptainAnimator, { root: a.root })
    const s = sprinting()
    state.paused = false
    plugin.update!(ctx, dt)
    for (let i = 0; i < 240; i++) anim.update(dt, s)
    expect(own).toHaveBeenCalledTimes(240)
    expect(t.met).toBe(1)
    const wet = a.u.value.x
    expect(wet).toBeGreaterThan(0.6)
    state.paused = true
    plugin.update!(ctx, dt)
    for (let i = 0; i < 600; i++) anim.update(dt, resting())
    expect(a.u.value.x).toBe(wet)
    state.paused = false
    plugin.update!(ctx, dt)
    anim.update(0, s) // a frame with no time in it is no tick
    expect(a.u.value.x).toBe(wet)
    anim.sync(s)
    expect(a.u.value.x).toBe(0)
    offs.pop()!() // unmounted
    for (let i = 0; i < 60; i++) anim.update(dt, s)
    expect(a.u.value.x).toBe(0)
    expect(sweatTracker()).toBeUndefined()
  })

  it('leaves well under 2,000 bytes a tick across a crowd of bodies', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const t = new Tracker()
    const bodies = Array.from({ length: 16 }, () => body())
    const anims = bodies.map(() => ({}))
    const states = bodies.map((_, i) => ({ ...makeCaptainState(), speed: (i % 4) * 2, comboStep: i % 3 === 0 ? 1 : -1, hits: 0 }))
    const tick = (n: number) => {
      for (let k = 0; k < n; k++) {
        for (let i = 0; i < bodies.length; i++) {
          states[i].hits = (k >> 5) & 3
          t.tick(bodies[i].root, anims[i], dt, states[i])
        }
        t.paused = (k & 255) > 250
      }
    }
    tick(2000)
    let least = Infinity
    for (let r = 0; r < 5; r++) {
      gc()
      const was = process.memoryUsage().heapUsed
      tick(400)
      const growth = process.memoryUsage().heapUsed - was
      if (growth >= 0) least = Math.min(least, growth / 400)
    }
    console.info(`sweat: ${least.toFixed(1)} bytes a tick for 16 bodies`)
    expect(least).toBeLessThan(2000)
    expect(least).toBeLessThan(200)
  })
})
