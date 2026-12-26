// Four features touch the walkable city's light and sky. This holds them to one writer for each property at any moment:
// `dynamic-day-dusk-lighting`, through the city's own look. Where it is, `faction-atmosphere` lays nothing over that;
// `day-night-cycle` only turns the hours and `base-sky-horizon-depth` only reads. And no light comes or goes, and no
// shader is asked for anew, while a day passes or the walls are fought over.
import { execFile } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { FACTION_TOKENS } from '../src/art/faction-tokens.ts'
import { createCityAtmosphere, type TimeOfDay } from '../src/bases/city-details/lighting-atmosphere/index.ts'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { CityDay, type DayWorld } from '../src/features/day-night-cycle/city-day.ts'
import { READABLE, SUN_OWNED, ambient, copyLook, layChange, layLight, lateLook } from '../src/features/dynamic-day-dusk-lighting/rules.ts'
import { SunArc, type ArcWorld } from '../src/features/dynamic-day-dusk-lighting/sun-arc.ts'
import { FactionAtmosphere } from '../src/features/faction-atmosphere/runtime.ts'

const FOLDERS = ['day-night-cycle', 'dynamic-day-dusk-lighting', 'faction-atmosphere', 'base-sky-horizon-depth'] as const
type Folder = (typeof FOLDERS)[number]
const dir = (f: Folder): URL => new URL(`../src/features/${f}/`, import.meta.url)
const bare = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const files = FOLDERS.flatMap((folder) => readdirSync(dir(folder)).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts'))
  .map((name) => ({ folder, name, text: bare(readFileSync(new URL(name, dir(folder)), 'utf8')) })))
const having = (what: RegExp): string[] => files.filter((f) => what.test(f.text)).map((f) => `${f.folder}/${f.name}`)

describe('what the four folders write', () => {
  it('makes no light and replaces no sky, fog or environment', () => {
    expect(files.length).toBeGreaterThan(15)
    expect(having(/new (THREE\.)?(Ambient|Directional|Hemisphere|Point|Spot|RectArea)Light\(/)).toEqual([])
    expect(having(/(?<!this)\.(background|fog|environment)\s*=[^=]/)).toEqual([])
    expect(having(/\.castShadow\s*=[^=]/)).toEqual([])
  })

  it('writes the lights in two files only, and exposure and environment strength in one', () => {
    expect(having(/\b(hemi|sun|rim)\.intensity\s*=[^=]/)).toEqual(['dynamic-day-dusk-lighting/sun-arc.ts', 'faction-atmosphere/city-light.ts'])
    expect(having(/\.toneMappingExposure\s*=[^=]/)).toEqual(['faction-atmosphere/city-light.ts'])
    expect(having(/\.environmentIntensity\s*=[^=]/)).toEqual(['faction-atmosphere/city-light.ts'])
  })

  it('makes nothing in what runs every frame', () => {
    /** From `head` to the brace that closes what it opens. */
    const body = (folder: Folder, name: string, head: string): string => {
      const { text } = files.find((f) => f.folder === folder && f.name === name)!
      const at = text.indexOf(head)
      expect(at, `${name}: ${head}`).toBeGreaterThan(-1)
      expect(text.indexOf(head, at + 1), `${name}: ${head} twice`).toBe(-1)
      let depth = 0
      for (let i = text.indexOf('{', at + head.length - 1); i < text.length; i++) {
        if (text[i] === '{') depth++
        else if (text[i] === '}' && !--depth) return text.slice(at + head.length, i)
      }
      throw new Error(`${name}: ${head} has no end`)
    }
    const frames: [Folder, string, string][] = [
      ['day-night-cycle', 'torches.ts', 'update(dt: number, dusk: number, fog: number): void {'],
      ['dynamic-day-dusk-lighting', 'register.ts', 'update(_ctx, dt) {'],
      ['dynamic-day-dusk-lighting', 'sun-arc.ts', 'private lean(dt: number): void {'],
      ['dynamic-day-dusk-lighting', 'sun-arc.ts', 'private shine(): void {'],
      ['faction-atmosphere', 'city-light.ts', 'wear(renderer: THREE.WebGLRenderer): void {'],
      ['faction-atmosphere', 'city-light.ts', 'private lay(renderer: THREE.WebGLRenderer, t: TokenLight, k: number): void {'],
      ['faction-atmosphere', 'city-light.ts', 'takeOff(renderer: THREE.WebGLRenderer): void {'],
      ['faction-atmosphere', 'look.ts', 'update(density: number): void {'],
      ['faction-atmosphere', 'lamp-shadows.ts', 'update(dt: number, lantern: number, flame: number, fog: number): void {'],
      ['faction-atmosphere', 'runtime.ts', 'private readonly before: Hook = (renderer, scene, camera, geometry, material, group) => {'],
      ['faction-atmosphere', 'runtime.ts', 'private readonly after: Hook = (renderer, scene, camera, geometry, material, group) => {'],
      ['faction-atmosphere', 'particles.ts', 'const mine: Card = (a, b, c, d, e, f, g, h, i, j, l, m, n) => {'],
    ]
    for (const [folder, name, head] of frames) {
      expect(body(folder, name, head), `${name}: ${head}`).not.toMatch(/\bnew\b|\.\.\.|=>|`|=\s*[[{]|\(\s*[[{]/)
    }
    expect(having(/Math\.hypot/)).toEqual([])
  })
})

/** Counts how often a number or a colour is written. */
function count(o: object, key: string): () => number {
  let n = 0
  let v = (o as Record<string, unknown>)[key]
  Object.defineProperty(o, key, { configurable: true, enumerable: true, get: () => v, set: (to) => { n++; v = to } })
  return () => n
}

const camera = new THREE.PerspectiveCamera()
const EYE = { x: 0, y: 2, z: 0 }
const canvas = (): THREE.WebGLRenderer => ({ shadowMap: { enabled: true, autoUpdate: true, needsUpdate: false }, toneMappingExposure: 1 }) as unknown as THREE.WebGLRenderer

/** A city with the features on it that its light has, and what a draw of it sees. */
function visit(faction: FactionId, start: TimeOfDay) {
  const scene = new THREE.Scene()
  const air = createCityAtmosphere(scene, { faction, time: start, quality: 'low', shadows: true })
  const renderer = canvas()
  let time = start
  const world = {
    scene, air, plan: { faction, seed: 1 }, quality: 'low', view: 'outpost', sky: {},
    setTime(t: TimeOfDay, seconds?: number) {
      time = t
      air.setTimeOfDay(t, seconds)
    },
  }
  const arc = new SunArc(world as unknown as ArcWorld)
  const fa = new FactionAtmosphere({ scene: new THREE.Scene(), renderer: canvas() }, { owns: (r) => r === renderer, label: () => time, hour: () => ({ faction, time }) }, () => null)
  fa.enter(true)
  const day = new CityDay(world as unknown as DayWorld, { hour: start, on: true, calm: true, setHour: (t) => world.setTime(t) })
  const named = <T>(n: string): T => air.root.getObjectByName(n) as T
  const [sun, hemi] = [named<THREE.DirectionalLight>('city-sun'), named<THREE.HemisphereLight>('city-sky')]
  const writes = count(sun, 'intensity')
  const read = () => ({
    sun: sun.intensity, sunColour: sun.color.toArray(), hemi: hemi.intensity, sky: hemi.color.toArray(), ground: hemi.groundColor.toArray(),
    fog: (scene.fog as THREE.FogExp2).color.toArray(), exposure: renderer.toneMappingExposure, env: scene.environmentIntensity,
  })
  const posts = day.torches.group.children[0]
  return {
    scene, air, arc, day, world, sun, get time() { return time },
    /** One frame: `own` as the look has it, `seen` in the draw, `wrote` how often the sun was written before it. */
    frame(dt = 0.1) {
      const from = writes()
      air.update(dt, EYE)
      const wrote = writes() - from
      renderer.toneMappingExposure = air.look.exposure
      scene.environmentIntensity = air.look.envIntensity
      const own = read()
      const args = [renderer, scene, camera, null as never, null as never, null as never] as const
      scene.onBeforeRender(...args)
      const seen = read()
      if (day.torches.group.visible) (posts.onBeforeRender as () => void)()
      scene.onAfterRender(...args)
      expect(read()).toEqual(own)
      day.update(dt)
      return { own, seen, wrote }
    },
    end() {
      day.dispose()
      fa.dispose()
      arc.dispose()
      air.dispose()
    },
  }
}

describe.each(FACTION_IDS)('a whole day in %s\'s city', (faction) => {
  it('has one writer at any moment, and the same lights and shaders from end to end', () => {
    const v = visit(faction, 'goldenHour')
    const { look: before } = v.air
    expect(before.moon).toBe(0)
    const census = () => {
      const lights: string[] = []
      let shaders = 0
      v.scene.traverse((o) => {
        if (o instanceof THREE.Light) lights.push(`${o.uuid} ${o.visible} ${o.castShadow}`)
        const m = (o as THREE.Mesh).material as THREE.Material | undefined
        if (m) shaders += m.version
      })
      return { lights, shaders, children: v.scene.children.length, fog: v.scene.fog, background: v.scene.background }
    }
    v.frame()
    const first = census()
    const seenHours = new Set<TimeOfDay>()
    let nights = 0
    let mid = 0
    for (let i = 0; i < 5200; i++) {
      const { own, seen, wrote } = v.frame()
      seenHours.add(v.time)
      // what is drawn is the look that sky, windows and lamps are drawn from, with nothing painted over
      if (JSON.stringify(seen) !== JSON.stringify(own)) expect(seen).toEqual(own)
      if (!v.air.look.moon) continue
      // under the moon the sun arc is silent: the city writes once a frame while the hour changes, else nobody
      if (wrote !== (v.air.info().blending ? 1 : 0)) mid++
      if (v.arc.info().leant === 1) nights++
    }
    // (the one frame in which a change ends is written by the city and is no longer blending)
    expect(mid).toBeLessThanOrEqual(2)
    expect(nights).toBeGreaterThan(500)
    expect([...seenHours].sort()).toEqual(['dawn', 'goldenHour', 'midday', 'night', 'twilight'])
    expect(census()).toEqual(first)
    v.end()
  })

  it('goes on through the golden hour on the walls, readable, with no light coming or going', () => {
    const v = visit(faction, 'goldenHour')
    v.world.view = 'defend'
    const lights = () => {
      let n = 0
      v.scene.traverse((o) => { if (o instanceof THREE.Light) n++ })
      return n
    }
    const n = lights()
    const start = v.frame().seen
    for (let i = 0; i < 1300; i++) {
      const { seen, own } = v.frame()
      expect(seen.sun).toBe(own.sun)
      const lit = { ...v.air.look, exposure: seen.exposure, hemiIntensity: seen.hemi, hemiSky: seen.sky, hemiGround: seen.ground } as typeof v.air.look
      if (ambient(lit) < READABLE.walls - 1e-9) expect(ambient(lit)).toBeGreaterThanOrEqual(READABLE.walls)
      // (the city's hook sets an hour at once; the raid takes its own time over it)
      v.arc.raid((t) => v.world.setTime(t, 0))
    }
    expect(v.time).toBe('twilight')
    expect(v.frame().seen.sun).not.toBeCloseTo(start.sun, 1)
    expect(lights()).toBe(n)
    v.end()
  })

  it('keeps the tokens for a city that no sun arc drives', () => {
    const v = visit(faction, 'goldenHour')
    expect(v.air.root.userData[SUN_OWNED]).toBe(true)
    for (let i = 0; i < 900; i++) v.air.update(0.1, EYE)
    const late = lateLook(faction, 'goldenHour')
    expect(v.frame().seen.sun).toBeCloseTo(late.sunIntensity, 6)
    v.arc.dispose()
    expect(v.air.root.userData[SUN_OWNED]).toBeUndefined()
    expect(v.frame().seen.sun).toBeCloseTo(FACTION_TOKENS[faction].day.lighting.sun.intensity, 6)
    v.world.setTime('night', 0)
    const { seen } = v.frame()
    expect(seen.hemi).toBeCloseTo(FACTION_TOKENS[faction].night.lighting.hemisphere.intensity, 6)
    expect(seen.exposure).toBeCloseTo(FACTION_TOKENS[faction].night.lighting.exposure, 6)
    v.end()
  })
})

it('lays the light into the look it is given', () => {
  const [a, b] = [lateLook('stone', 'dawn'), lateLook('stone', 'midday')]
  const out = copyLook(a)
  const { sunColor, fogColor } = out
  layLight(out, a, b, 0.5)
  layChange(out, a, b, 0.7)
  expect(out.sunColor).toBe(sunColor)
  expect(out.fogColor).toBe(fogColor)
})

// (none of these is in `npm test` by itself)
it.each([
  'day-night-cycle/day-night-cycle', 'dynamic-day-dusk-lighting/dynamic-day-dusk-lighting', 'faction-atmosphere/faction-atmosphere',
  'faction-atmosphere/city-depth', 'base-sky-horizon-depth/base-sky-horizon-depth',
])('%s: its own test', async (path) => {
  const file = new URL(`../src/features/${path}.test.ts`, import.meta.url).pathname
  await new Promise<void>((done, fail) => {
    execFile(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', file], (e, _out, err) => (e ? fail(new Error(err)) : done()))
  })
}, 60_000)
