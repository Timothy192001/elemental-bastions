// Golden-hour cinematic lighting, without a picture: when it acts and when it stays out, what a draw of the field sees
// (a lower, warmer sun, longer shadows, cooler fill, warm bounce, an amber-to-blue sky), that every borrowed value comes
// back exactly, that it lies under the daylight and rim features without undoing them, the walkable base's golden hour,
// and what a frame of it leaves for the garbage collector on Node 22.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCityAtmosphere } from '../src/bases/city-details/lighting-atmosphere/index.ts'
import { CityWorld } from '../src/bases/integration/city-details/city.ts'
import { daylight } from '../src/features/astra-ref-vibrant-lighting/daylight.ts'
import rim from '../src/features/astra-sunlit-arena-rim/register.ts'
import plugin, { golden } from '../src/features/astra-golden-hour-cinematic-lighting/register.ts'
import { GOLDEN, easeShare, elevationOf, goldenShare, groundKeep, keyLean, leanHue, lowerSun } from '../src/features/astra-golden-hour-cinematic-lighting/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { ARENA_LIGHT } from '../src/game/arena-light.ts'
import { RIM } from '../src/game/captain.ts'
import { FACTION_SKIES } from '../src/game/faction-sky.ts'
import * as settings from '../src/game/settings.ts'
import { setSky, skyMaterial, skyUniforms } from '../src/game/sky-dome.ts'
import { SKIES, sunDirection, type SkyLook } from '../src/game/sky.ts'
import { weatherLook } from '../src/game/weather.ts'

const FOLDER = 'src/features/astra-golden-hour-cinematic-lighting'
/** the three words this project never uses, spelled so that this file does not use them either */
const BANNED = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
const DEG = Math.PI / 180
const linear = (hex: number): THREE.Color => new THREE.Color().setHex(hex)
const shareOf = (look: SkyLook): number => {
  const c = linear(look.sunColor)
  return goldenShare(look.sunElevation, c.r, c.b, look.sunIntensity, look.cloudCover)
}
const luma = (c: { r: number; g: number; b: number }): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b

const bounceWas = ARENA_LIGHT.bounce.value.clone()
const rimWas = RIM.color.value.clone()
const fillWas = RIM.viewFill.value
let offs: (() => void)[] = []
afterEach(() => {
  for (const off of offs.reverse()) off()
  offs = []
  ARENA_LIGHT.bounce.value.copy(bounceWas)
  RIM.color.value.copy(rimWas)
  RIM.viewFill.value = fillWas
  vi.restoreAllMocks()
})

/** The match's field as `game.ts` builds it: sun with its shadow box and target, sky fill, sky dome, fog, clear colour. */
function field(look: SkyLook = SKIES.gold, faction: 'stone' | 'flame' | 'gale' | 'tide' = 'stone') {
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(look.fogColor, look.fogNear, look.fogFar)
  scene.background = new THREE.Color(look.fogColor)
  const u = skyUniforms()
  setSky(u, faction, look)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 8, 6), skyMaterial(u)))
  const hemi = new THREE.HemisphereLight(look.hemiSky, look.hemiGround, look.hemiIntensity)
  const sun = new THREE.DirectionalLight(look.sunColor, look.sunIntensity)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const cam = sun.shadow.camera as THREE.OrthographicCamera
  cam.near = 1
  cam.far = 260
  cam.left = cam.bottom = -32
  cam.right = cam.top = 32
  sun.shadow.normalBias = 0.04
  scene.add(hemi, sun, sun.target)
  const [dx, dy, dz] = sunDirection(look)
  /** as `followSun` does, round a point on the field */
  const follow = (x: number, z: number): void => {
    sun.target.position.set(x, 0, z)
    sun.position.set(x + dx * 120, dy * 120, z + dz * 120)
    scene.updateMatrixWorld()
  }
  follow(3.2, -1.7)
  ARENA_LIGHT.bounce.value.setRGB(0.12, 0.1, 0.07)
  const state = { mode: 'siege', phase: 'play' }
  const renderer = { shadowMap: { enabled: true }, toneMappingExposure: 1 } as unknown as THREE.WebGLRenderer
  const ctx = {
    scene, renderer, camera: new THREE.PerspectiveCamera(), hud: {}, element: 'earth', paused: false, player: () => null,
    get mode() { return state.mode }, get phase() { return state.phase }, hook: () => null,
  } as unknown as FeatureContext
  const camera = new THREE.PerspectiveCamera()
  const begin = (): void => scene.onBeforeRender(renderer, scene, camera, null as never, null as never, null as never)
  const end = (): void => scene.onAfterRender(renderer, scene, camera, null as never, null as never, null as never)
  const read = () => ({
    sun: sun.color.toArray(), power: sun.intensity, at: sun.position.toArray(), aim: sun.target.position.toArray(),
    world: sun.matrixWorld.toArray(), aimWorld: sun.target.matrixWorld.toArray(), bias: sun.shadow.normalBias,
    hemi: hemi.color.toArray(), ground: hemi.groundColor.toArray(), fill: hemi.intensity, bounce: ARENA_LIGHT.bounce.value.toArray(),
    fog: scene.fog!.color.toArray(), bg: (scene.background as THREE.Color).toArray(), haze: u.uHaze.value,
    sky: [u.uHorizon, u.uMid, u.uZenith, u.uGlow, u.uCloudLit, u.uCloudShade, u.uSun].map((v) => v.value.toArray()),
    rim: RIM.color.value.toArray(), view: RIM.viewFill.value,
  })
  /** the sun's height as the draw sees it (world matrices, as three's lights and shadow read them) */
  const height = (): number => {
    const a = new THREE.Vector3().setFromMatrixPosition(sun.matrixWorld)
    const b = new THREE.Vector3().setFromMatrixPosition(sun.target.matrixWorld)
    return elevationOf(a.x - b.x, a.y - b.y, a.z - b.z)
  }
  return { scene, sun, hemi, u, state, ctx, renderer, follow, begin, end, read, height }
}

/** The game's time of day changed to `look` (its sun only: what the layer reads). */
function setLook(f: ReturnType<typeof field>, look: SkyLook): void {
  f.sun.color.setHex(look.sunColor)
  f.sun.intensity = look.sunIntensity
  const [dx, dy, dz] = sunDirection(look)
  f.sun.position.set(dx * 120, dy * 120, dz * 120).add(f.sun.target.position)
}

function mount(ctx: FeatureContext): void {
  const off = plugin.mount!(ctx)
  if (off) offs.push(off)
  plugin.onModeChange!(ctx, ctx.mode)
}
const tick = (ctx: FeatureContext, n = 1, dt = 1 / 60): void => {
  for (let i = 0; i < n; i++) plugin.update!(ctx, dt)
}

describe('the plugin', () => {
  it('says who it is, and runs in every mode', () => {
    expect(plugin.id).toBe('astra-golden-hour-cinematic-lighting')
    expect(plugin.label).toBeTruthy()
    expect(plugin.modes).toBeUndefined()
    expect(typeof plugin.mount).toBe('function')
    expect(typeof plugin.update).toBe('function')
  })

  it('uses only its own words, adds nothing to press and no light', () => {
    const files = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(`${FOLDER}/${f}`).isFile())
    files.push('../../../tests/astra-golden-hour-cinematic-lighting.vitest.ts')
    expect(files.length).toBeGreaterThan(3)
    for (const f of files) {
      const text = readFileSync(`${FOLDER}/${f}`, 'utf8')
      expect(`${f}\n${text}`).not.toMatch(BANNED)
      if (f.startsWith('lab') || !f.endsWith('.ts') || f.endsWith('.vitest.ts')) continue
      expect(text).not.toMatch(/createElement\(|new THREE\.\w*Light\(|Math\.random|Math\.hypot|game\/game\.ts|[\w)\]]\s*\*\*\s*[\w(]/)
    }
  })
})

describe('when the light is golden', () => {
  it('is the game\'s late-afternoon gold and the warm faction skies, whole', () => {
    expect(shareOf(SKIES.gold)).toBeGreaterThan(0.95)
    for (const f of ['stone', 'gale', 'flame'] as const) expect(shareOf(FACTION_SKIES[f]), f).toBeGreaterThan(0.85)
  })

  it('is never clear noon, the canyon\'s high sun, dusk, night or the glacial sky', () => {
    expect(shareOf(SKIES.noon)).toBe(0)
    expect(shareOf(SKIES.canyon)).toBeLessThan(0.08)
    expect(shareOf(SKIES.dusk)).toBe(0)
    expect(shareOf(SKIES.night)).toBe(0)
    expect(shareOf(FACTION_SKIES.tide)).toBe(0)
  })

  it('gives way to rain and an overcast sky', () => {
    expect(shareOf(weatherLook(SKIES.gold, 'rain'))).toBeLessThan(0.5 * shareOf(SKIES.gold))
    const c = linear(SKIES.gold.sunColor)
    expect(goldenShare(17, c.r, c.b, 3.6, 0.9)).toBe(0)
  })

  it('rises and falls smoothly with the sun\'s height, never in a step', () => {
    const c = linear(SKIES.gold.sunColor)
    let last = 0
    for (let e = 0; e <= 50; e += 0.25) {
      const k = goldenShare(e, c.r, c.b, 3.6, 0.4)
      expect(Math.abs(k - last)).toBeLessThan(0.08)
      last = k
    }
  })

  it('lays the sun lower by a few degrees at most, never under its floor, and not at all without shadows', () => {
    expect(lowerSun(17, 1, 1)).toBeCloseTo(17 - GOLDEN.maxDrop, 5)
    expect(lowerSun(12, 1, 1)).toBe(GOLDEN.floor)
    expect(lowerSun(10, 1, 1)).toBe(10)
    expect(lowerSun(17, 1, 0)).toBe(17)
    expect(lowerSun(17, 0, 1)).toBe(17)
    expect(17 - lowerSun(17, 1, GOLDEN.phoneDrop)).toBeLessThan(17 - lowerSun(17, 1, 1))
    expect(groundKeep(17, 17)).toBe(1)
    const keep = groundKeep(17, 13.5)
    // the sunlit ground keeps most of its light, without the sun burning the fighters' faces
    const ground = (keep * Math.sin(13.5 * DEG)) / Math.sin(17 * DEG)
    expect(ground).toBeGreaterThan(0.85)
    expect(ground).toBeLessThan(1)
    // and an upright fighter, whom a lower sun meets more squarely, has more than before
    expect((keep * Math.cos(13.5 * DEG)) / Math.cos(17 * DEG)).toBeGreaterThan(1)
  })

  it('warms a key only where it has room, and keeps its brightness', () => {
    const gold = linear(SKIES.gold.sunColor)
    const flame = linear(FACTION_SKIES.flame.sunColor)
    expect(keyLean(gold.r, gold.b)).toBeGreaterThan(0)
    expect(keyLean(flame.r, flame.b)).toBe(0)
    const c = linear(FACTION_SKIES.gale.sunColor)
    const y = luma(c)
    leanHue(c, GOLDEN.key, keyLean(c.r, c.b))
    expect(luma(c)).toBeCloseTo(y, 6)
    expect(c.b / c.r).toBeLessThan(linear(FACTION_SKIES.gale.sunColor).b)
  })

  it('eases, or goes at once', () => {
    expect(easeShare(0, 1, GOLDEN.ease, false)).toBeCloseTo(1 - Math.exp(-1), 5)
    expect(easeShare(0.2, 1, 0.016, true)).toBe(1)
  })
})

describe('a draw of the field in the golden hour', () => {
  it('has a lower, deeper sun with longer shadows, cool fill, warm bounce and an amber-to-blue sky', () => {
    const f = field()
    mount(f.ctx)
    tick(f.ctx)
    expect(golden.match!.share).toBeGreaterThan(0.95)
    const was = f.read()
    const from = f.height()
    f.begin()
    const now = f.read()
    const to = f.height()
    // the sun: a few degrees lower along the same bearing, so a fighter's shadow runs about a quarter longer
    expect(from - to).toBeGreaterThan(3)
    expect(from - to).toBeLessThan(GOLDEN.maxDrop + 0.05)
    expect(Math.tan(from * DEG) / Math.tan(to * DEG)).toBeGreaterThan(1.22)
    expect(Math.atan2(now.at[0] - now.aim[0], now.at[2] - now.aim[2])).toBeCloseTo(Math.atan2(was.at[0] - was.aim[0], was.at[2] - was.aim[2]), 5)
    expect(now.bias).toBeGreaterThan(was.bias)
    // the key: deeper amber, and the sunlit ground about as bright as before
    expect(now.sun[2] / now.sun[0]).toBeLessThan(was.sun[2] / was.sun[0])
    const lit = (r: ReturnType<typeof f.read>, e: number): number => luma({ r: r.sun[0], g: r.sun[1], b: r.sun[2] }) * r.power * Math.sin(e * DEG)
    expect(lit(now, to) / lit(was, from)).toBeGreaterThan(0.85)
    const face = (r: ReturnType<typeof f.read>, e: number): number => luma({ r: r.sun[0], g: r.sun[1], b: r.sun[2] }) * r.power * Math.cos(e * DEG)
    expect(face(now, to) / face(was, from)).toBeGreaterThan(1)
    // fill cooler (the shade reads blue), the ground's bounce warmer and a little brighter
    expect(now.hemi[2] / now.hemi[0]).toBeGreaterThan(was.hemi[2] / was.hemi[0] * 1.02)
    expect(now.ground[0] / now.ground[2]).toBeGreaterThanOrEqual(was.ground[0] / was.ground[2] - 1e-9)
    expect(luma({ r: now.ground[0], g: now.ground[1], b: now.ground[2] })).toBeGreaterThan(luma({ r: was.ground[0], g: was.ground[1], b: was.ground[2] }))
    expect(now.bounce[0] / now.bounce[2]).toBeGreaterThan(was.bounce[0] / was.bounce[2])
    expect(luma({ r: now.bounce[0], g: now.bounce[1], b: now.bounce[2] })).toBeGreaterThan(luma({ r: was.bounce[0], g: was.bounce[1], b: was.bounce[2] }))
    // the sky: an amber horizon, a deeper blue top, a wider glow round the sun; the sun's disc stays where the sky has it
    const [horizon, , zenith, glow] = [0, 1, 2, 3].map((i) => now.sky[i])
    const [h0, , z0, g0] = [0, 1, 2, 3].map((i) => was.sky[i])
    expect(horizon[0] - horizon[2]).toBeGreaterThan(h0[0] - h0[2])
    expect(zenith[2] - zenith[0]).toBeGreaterThan(z0[2] - z0[0])
    expect(glow[0]).toBeGreaterThan(g0[0])
    expect(now.sky[6]).toEqual(was.sky[6])
    expect(now.haze).toBeGreaterThan(was.haze)
    expect(now.fog[0] / now.fog[2]).toBeGreaterThanOrEqual(was.fog[0] / was.fog[2])
    // the rim colour belongs to astra-sunlit-arena-rim
    expect(now.rim).toEqual(was.rim)
    f.end()
    expect(f.read()).toEqual(was)
  })

  it('keeps the shadow box on whole texels of the new view, wherever the player runs', () => {
    const f = field()
    mount(f.ctx)
    tick(f.ctx)
    const texel = 64 / 2048
    for (let i = 0; i < 40; i++) {
      f.follow(i * 0.37 - 4, i * 0.21)
      f.begin()
      const p = f.sun.position
      const t = f.sun.target.position
      const d = p.clone().sub(t).normalize()
      const right = new THREE.Vector3(d.z, 0, -d.x).normalize()
      const up = right.clone().cross(d)
      for (const v of [t.dot(right) / texel, t.dot(up) / texel]) expect(Math.abs(v - Math.round(v))).toBeLessThan(1e-4)
      f.end()
    }
  })

  it('stays out of clear noon, the menu and the base\'s screens', () => {
    const noon = field(SKIES.noon)
    noon.state.mode = 'duel'
    mount(noon.ctx)
    tick(noon.ctx, 30)
    const was = noon.read()
    noon.begin()
    expect(noon.read()).toEqual(was)
    noon.end()
    offs.pop()!()

    const f = field()
    mount(f.ctx)
    for (const [mode, phase] of [['menu', 'menu'], ['city', 'play'], ['base', 'play'], ['siege', 'menu']]) {
      f.state.mode = mode
      f.state.phase = phase
      plugin.onModeChange!(f.ctx, mode)
      tick(f.ctx)
      const before = f.read()
      f.begin()
      expect(f.read(), mode).toEqual(before)
      f.end()
    }
  })

  it('keeps the sun where it was on Low, with no shadow map drawn, and lays it less low on a phone', () => {
    const options = { ...settings.getSettings(), quality: 'low' as const }
    vi.spyOn(settings, 'getSettings').mockReturnValue(options)
    const f = field()
    mount(f.ctx)
    tick(f.ctx)
    const from = f.height()
    f.begin()
    expect(f.height()).toBeCloseTo(from, 6)
    expect(golden.match!.dropped).toBe(0)
    expect(golden.match!.draws).toBe(1)
    f.end()
    offs.pop()!()
    vi.restoreAllMocks()

    const g = field()
    ;(g.renderer.shadowMap as { enabled: boolean }).enabled = false
    mount(g.ctx)
    tick(g.ctx)
    g.begin()
    expect(golden.match!.dropped).toBe(0)
    g.end()
    ;(g.renderer.shadowMap as { enabled: boolean }).enabled = true
    // the governor's empty shadow box (Auto fallen to Low) is a sliver
    const cam = g.sun.shadow.camera
    cam.far = cam.near + 0.001
    tick(g.ctx)
    g.begin()
    expect(golden.match!.dropped).toBe(0)
    g.end()
    offs.pop()!()

    const phone = vi.fn(() => ({ matches: true }))
    vi.stubGlobal('matchMedia', phone)
    const h = field()
    mount(h.ctx)
    tick(h.ctx)
    h.begin()
    const drop = golden.match!.dropped
    h.end()
    vi.unstubAllGlobals()
    expect(drop).toBeGreaterThan(0)
    expect(drop).toBeLessThan(GOLDEN.maxDrop * GOLDEN.phoneDrop + 0.01)
  })

  it('follows a change of light softly, and at once with Reduce Motion or a new match', () => {
    const f = field()
    f.state.mode = 'menu'
    f.state.phase = 'menu'
    mount(f.ctx)
    tick(f.ctx)
    expect(golden.match!.share).toBe(0)
    // a match opens behind its loading screen: whole on its first frame
    f.state.mode = 'siege'
    f.state.phase = 'intro'
    plugin.onModeChange!(f.ctx, 'siege')
    tick(f.ctx)
    expect(golden.match!.share).toBeGreaterThan(0.95)
    f.state.phase = 'play'
    tick(f.ctx)
    // the hour is changed to noon in a running match: the layer eases out
    setLook(f, SKIES.noon)
    tick(f.ctx)
    tick(f.ctx)
    const mid = golden.match!.share
    expect(mid).toBeGreaterThan(0.5)
    expect(mid).toBeLessThan(1)
    tick(f.ctx, 600)
    expect(golden.match!.share).toBe(0)
    offs.pop()!()

    const options = { ...settings.getSettings(), reduceMotion: true }
    vi.spyOn(settings, 'getSettings').mockReturnValue(options)
    const g = field()
    mount(g.ctx)
    tick(g.ctx)
    setLook(g, SKIES.noon)
    tick(g.ctx)
    expect(golden.match!.share).toBe(0)
  })
})

describe('with the other daylight features', () => {
  /** The three draw layers as the registry mounts them (by folder name), with this one first or left out. */
  function stack(withGolden: boolean) {
    const f = field()
    const options = settings.getSettings()
    vi.spyOn(settings, 'getSettings').mockReturnValue(options)
    if (withGolden) mount(f.ctx)
    offs.push(daylight(f.scene, () => true))
    const off = rim.mount!(f.ctx)
    if (off) offs.push(off)
    rim.onModeChange!(f.ctx, 'siege')
    rim.update!(f.ctx, 1 / 60)
    if (withGolden) tick(f.ctx)
    return f
  }

  it('lies under them, keeps the day readable, and everything comes back in order', () => {
    // (they take some of a low sun's warmth back toward clear daylight, and own the rim: that is left to them)
    const plain = stack(false)
    const was = plain.read()
    plain.begin()
    const theirs = plain.read()
    const theirsHeight = plain.height()
    plain.end()
    expect(plain.read()).toEqual(was)
    for (const off of offs.reverse()) off()
    offs = []
    vi.restoreAllMocks()

    const f = stack(true)
    const before = f.read()
    f.begin()
    const ours = f.read()
    const oursHeight = f.height()
    f.end()
    expect(f.read()).toEqual(before)
    // longer shadows, a cooler fill and a warmer bounce than the daylight features alone make, and a key no less golden
    expect(oursHeight).toBeLessThan(theirsHeight - 3)
    expect(ours.hemi[2] / ours.hemi[0]).toBeGreaterThan((theirs.hemi[2] / theirs.hemi[0]) * 1.02)
    expect(ours.bounce[0] / ours.bounce[2]).toBeGreaterThan(theirs.bounce[0] / theirs.bounce[2])
    expect(ours.sky[0][0] - ours.sky[0][2]).toBeGreaterThan(theirs.sky[0][0] - theirs.sky[0][2])
    expect(ours.sun[2] / ours.sun[0]).toBeLessThan((theirs.sun[2] / theirs.sun[0]) * 1.03)
    // the rim stays the rim feature's, and the sunlit ground stays as bright as daylight left it
    // (its edge reads how strong the sun is, so it may move by a hair)
    for (let i = 0; i < 3; i++) expect(ours.rim[i] / theirs.rim[i]).toBeCloseTo(1, 1)
    const lit = (r: typeof ours, e: number): number => luma({ r: r.sun[0], g: r.sun[1], b: r.sun[2] }) * r.power * Math.sin(e * DEG)
    expect(lit(ours, oursHeight) / lit(theirs, theirsHeight)).toBeGreaterThan(0.85)
    expect(ours.fill / theirs.fill).toBeGreaterThan(0.98)
  })
})

describe('the walkable base', () => {
  it('has its golden hour and dawn deepened in colour, keeps its own sun path, and leaves midday and night alone', async () => {
    const scene = new THREE.Scene()
    const air = createCityAtmosphere(scene, { faction: 'stone', time: 'goldenHour', quality: 'low', shadows: true })
    const match = field()
    const world = Object.assign(Object.create(CityWorld.prototype), { scene }) as CityWorld
    vi.spyOn(CityWorld.prototype, 'build').mockResolvedValue(true)
    vi.spyOn(CityWorld.prototype, 'dispose').mockImplementation(() => {})
    match.state.mode = 'city'
    mount(match.ctx)
    await world.build(async () => {})
    expect(golden.cities).toHaveLength(1)
    const layer = golden.cities[0]
    const sun = scene.getObjectByName('city-sun') as THREE.DirectionalLight
    const hemi = air.root.children.find((o): o is THREE.HemisphereLight => o instanceof THREE.HemisphereLight)!
    const camera = new THREE.PerspectiveCamera()
    const renderer = { shadowMap: { enabled: true } } as unknown as THREE.WebGLRenderer
    const draw = (frames = 1) => {
      air.update(0.016, { x: 0, y: 2, z: 0 })
      tick(match.ctx, frames)
      const own = { sun: sun.color.toArray(), at: sun.position.toArray(), hemi: hemi.color.toArray(), fog: scene.fog!.color.toArray() }
      scene.onBeforeRender(renderer, scene, camera, null as never, null as never, null as never)
      const seen = { sun: sun.color.toArray(), at: sun.position.toArray(), hemi: hemi.color.toArray(), fog: scene.fog!.color.toArray() }
      scene.onAfterRender(renderer, scene, camera)
      expect({ sun: sun.color.toArray(), at: sun.position.toArray(), hemi: hemi.color.toArray(), fog: scene.fog!.color.toArray() }).toEqual(own)
      return { own, seen }
    }
    const gold = draw()
    expect(layer.share).toBeGreaterThan(0.9)
    expect(gold.seen.at).toEqual(gold.own.at)
    expect(gold.seen.hemi[2] / gold.seen.hemi[0]).toBeGreaterThan(gold.own.hemi[2] / gold.own.hemi[0])
    for (const [hour, most] of [['dawn', 1], ['midday', 0], ['night', 0]] as const) {
      air.setTimeOfDay(hour, 0)
      const d = draw(600)
      if (most) expect(layer.share, hour).toBeGreaterThan(0.5)
      else {
        expect(layer.share, hour).toBe(0)
        expect(d.seen).toEqual(d.own)
      }
    }
    // in a match the base's light is not touched
    air.setTimeOfDay('goldenHour', 0)
    match.state.mode = 'siege'
    plugin.onModeChange!(match.ctx, 'siege')
    const away = draw()
    expect(away.seen).toEqual(away.own)
    world.dispose()
    expect(golden.cities).toHaveLength(0)
    air.dispose()
  })
})

describe('a frame', () => {
  it('leaves far less than 2,000 bytes a tick, drawing every frame', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const f = field()
    mount(f.ctx)
    const run = (n: number): void => {
      for (let i = 0; i < n; i++) {
        // (the shadow box follows the player now and then; the rest of the frames it stands, as when nobody moves)
        if (i % 30 === 0) f.follow((i % 97) * 0.13, (i % 53) * 0.07)
        plugin.update!(f.ctx, 1 / 60)
        f.begin()
        f.end()
      }
    }
    run(3000)
    let least = Infinity
    for (let k = 0; k < 5; k++) {
      gc()
      const was = process.memoryUsage().heapUsed
      run(600)
      const per = (process.memoryUsage().heapUsed - was) / 600
      if (per >= 0) least = Math.min(least, per)
    }
    expect(golden.match!.draws).toBeGreaterThan(5000)
    console.info(`golden hour: ${least.toFixed(0)} bytes a tick`)
    expect(least).toBeLessThan(2000)
  })
})
