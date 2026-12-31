// The battlefield atmosphere of an attack on a base, without a picture: where its fires, haze, dust and birds are, what a
// quality tier and Reduce motion draw of them, the far impacts, how it joins a siege and gives everything back, and what a
// frame of it leaves for the garbage collector (under 2,000 bytes a tick).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { Stage3, madeUp, type Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import type { Figure } from '../src/bases/integration/stage3/types.ts'
import { siegeField } from '../src/bases/siege/field/index.ts'
import { siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { skyMaterial, skyUniforms } from '../src/game/sky-dome.ts'
import plugin, { live, plotOf } from '../src/features/siege-bf-atmosphere/register.ts'
import { Atmosphere, Looks, findSky } from '../src/features/siege-bf-atmosphere/layers.ts'
import { ATMOS, Barrage, KIND, KINDS, inFight, keepFor, plan, type Plot, type Tier } from '../src/features/siege-bf-atmosphere/rules.ts'
import { askSiblings, fightFronts, forgetSiblings, roadFronts } from '../src/features/siege-bf-atmosphere/siblings.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = 'src/features/siege-bf-atmosphere'
// The two words the shared rule forbids even as parts of other words, spelled in pieces so this file
// never holds them itself.
const STRICT = new RegExp(['ava', 'tar'].join('') + '|' + ['be', 'nd'].join(''), 'i')

const TIERS: Tier[] = ['low', 'medium', 'high']

function plotFor(seed: number): Plot {
  // the field in world metres, as a match lays it (and as plotOf reads it): the wall's face near -42, not the raw field's 50
  const f = siegeGround('stone', seed).field
  return {
    seed, faceZ: f.wall.faceZ, campMinZ: f.camp.minZ, campMaxZ: f.camp.maxZ, minX: f.bounds.minX, maxX: f.bounds.maxX,
    burning: [{ x: -14, z: f.wall.faceZ + 30 }, { x: 16, z: f.wall.faceZ + 52 }, { x: 4, z: f.wall.faceZ + 66 }],
    fronts: roadFronts(f), ground: (x) => 0.01 * x,
  }
}

/** A match's scene: its sky dome, sun and sky light. */
function scene() {
  const s = new THREE.Scene()
  s.fog = new THREE.Fog(0xd8b98c, 120, 520)
  const sky = skyUniforms()
  sky.uSun.value.set(0.4, 0.3, 0.86).normalize()
  sky.uCloudLit.value.set(1, 0.85, 0.64)
  sky.uLight.value = 0.9
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 8, 6), skyMaterial(sky)))
  const sun = new THREE.DirectionalLight(0xffc58a, 3.6)
  sun.position.set(60, 40, 80)
  s.add(sun, sun.target, new THREE.HemisphereLight(0xbcd0e6, 0x8f6a44, 0.55))
  return { s, sky, sun }
}

function camera(at: Plot) {
  const c = new THREE.PerspectiveCamera(58, 844 / 390, 0.12, 700)
  c.position.set(0, 3, at.campMaxZ + 3)
  c.lookAt(0, 2, at.faceZ)
  c.updateMatrixWorld()
  return c
}

/** Soldiers who march and fight in front of the eye. */
function troops(at: Plot, n: number): Figure[] {
  const out: Figure[] = []
  for (let i = 0; i < n; i++) {
    out.push({ key: i + 1, side: i % 2 ? 'defender' : 'attacker', squad: 's', role: 'vanguard', tier: 1, x: (i % 12) * 2 - 12, z: at.campMaxZ + 12 + (i >> 3) * 2, lift: 0, yaw: 0, scale: 1, pace: i % 3 ? 1.6 : 0, swing: i % 3 ? -1 : 0.2, hitT: 9, alive: true, deadT: 0, soldier: null } as Figure)
  }
  return out
}

afterEach(() => forgetSiblings())

describe('the plugin', () => {
  it('says who it is and runs only in a siege', () => {
    expect(plugin.id).toBe('siege-bf-atmosphere')
    expect(plugin.label).toBeTruthy()
    expect(plugin.modes).toEqual(['siege'])
    expect(typeof plugin.mount).toBe('function')
  })

  it('uses only its own words, adds nothing to press, no light, no chance, and keeps its frame code lean', () => {
    const files = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(`${FOLDER}/${f}`).isFile())
    expect(files.length).toBeGreaterThanOrEqual(7)
    for (const f of [...files.map((x) => `${FOLDER}/${x}`), 'tests/siege-bf-atmosphere.vitest.ts']) {
      const text = readFileSync(f, 'utf8')
      expect(`${f} ${BANNED.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
      expect(text).not.toMatch(STRICT)
      if (f.includes('/lab/') || f.startsWith('tests/') || f.endsWith('.md')) continue
      expect(text).not.toMatch(/createElement\(|new THREE\.\w*Light\(|Math\.random|game\/game\.ts|Math\.hypot|[\w)\]]\s*\*\*\s*[\w(]/)
    }
  })
})

describe('the plan', () => {
  it('is the same for a seed, and has fires, haze, dust, ash and birds', () => {
    for (const seed of [1, 7, 23, 91]) {
      const p = plotFor(seed)
      const cards = plan(p)
      expect(plan(p)).toEqual(cards)
      const count = (k: number) => cards.filter((c) => c.kind === k).length
      expect(count(KIND.fire)).toBe(ATMOS.horizon.columns + ATMOS.base.columns + ATMOS.flank.columns)
      expect(count(KIND.smoke)).toBeGreaterThan(180)
      expect(count(KIND.ember)).toBeGreaterThan(60)
      expect(count(KIND.haze)).toBe(7)
      expect(count(KIND.dust)).toBeGreaterThan(15)
      expect(count(KIND.ash)).toBe(ATMOS.ash.count)
      expect(count(KIND.bird)).toBe(ATMOS.birds.flocks * ATMOS.birds.each)
      for (const c of cards) {
        expect(c.seed).toBeGreaterThanOrEqual(0)
        expect(c.seed).toBeLessThan(1)
        expect(Number.isFinite(c.x + c.y + c.z + c.size + c.life + c.phase + c.b0 + c.b1 + c.b2 + c.b3)).toBe(true)
      }
    }
  })

  it('lights its fires away from the fight: beyond the hills, off the flanks, and among the base\'s buildings', () => {
    const p = plotFor(7)
    const fires = plan(p).filter((c) => c.kind === KIND.fire)
    const inBase = fires.filter((c) => Math.abs(c.x) < 40 && c.z > p.faceZ && c.z < 46)
    expect(inBase).toHaveLength(ATMOS.base.columns)
    for (const c of fires) if (!inBase.includes(c)) expect(inFight(p, c.x, c.z, 10)).toBe(false)
    const far = fires.filter((c) => !inFight(p, c.x, c.z, 60))
    expect(far.length).toBeGreaterThanOrEqual(ATMOS.horizon.columns)
    // most of them stand ahead, round the base, where the attack looks
    expect(far.filter((c) => c.z > p.faceZ).length).toBeGreaterThanOrEqual(5)
  })

  it('keeps what lies over the fight thin, low and out of the eye', () => {
    const p = plotFor(23)
    const cards = plan(p)
    for (const c of cards.filter((k) => k.kind === KIND.dust)) {
      expect(c.b0).toBeLessThanOrEqual(ATMOS.dust.rise[1])
      expect(c.b3).toBeLessThanOrEqual(0.3)
    }
    const spawnZ = p.campMaxZ + 6
    for (const c of cards.filter((k) => k.kind === KIND.haze)) {
      expect(c.b1).toBeLessThanOrEqual(0.45)
      expect(Math.abs(c.z - spawnZ) + Math.abs(c.x)).toBeGreaterThan(60)
    }
    for (const c of cards.filter((k) => k.kind === KIND.bird)) expect(c.y).toBeGreaterThan(24)
    // far first (the eye's usual place is behind the camp's front), ash last
    const first = cards.findIndex((c) => c.kind === KIND.ash)
    expect(cards.slice(first).every((c) => c.kind === KIND.ash)).toBe(true)
  })

  it('finds the ranks\' fight posts by path, and falls back on the roads', async () => {
    const f = siegeField(7)
    expect(fightFronts(f, () => 0).from).toBe('roads')
    await askSiblings({})
    expect(fightFronts(f, () => 0).from).toBe('roads')
    forgetSiblings()
    await askSiblings({ '../siege-bf-crowd-soldiers/field.ts': async () => ({ companies: () => [{ x: 9, z: -20, fight: true }, { x: 1, z: 2, fight: false }] }) })
    expect(fightFronts(f, () => 0)).toEqual({ spots: [{ x: 9, z: -20 }], from: 'ranks' })
    forgetSiblings()
    await askSiblings({ '../siege-bf-crowd-soldiers/field.ts': async () => { throw new Error('offline') } })
    expect(fightFronts(f, () => 0).from).toBe('roads')
    forgetSiblings()
    await askSiblings()
    expect(fightFronts(f, () => 0).from).toBe('ranks')
  })
})

describe('quality and Reduce motion', () => {
  it('draws fewer on Low and with Reduce motion, no ash on Low, no flash when calm, no field dust inside', () => {
    const k = (t: Tier, calm = false, inside = false) => Array.from(keepFor(t, calm, inside, new Float32Array(KINDS)))
    for (let i = 0; i < KINDS; i++) {
      expect(k('low')[i]).toBeLessThanOrEqual(k('medium')[i])
      expect(k('medium')[i]).toBeLessThanOrEqual(k('high')[i])
      for (const t of TIERS) expect(k(t, true)[i]).toBeLessThanOrEqual(k(t)[i])
    }
    expect(k('low')[KIND.ash]).toBe(0)
    expect(k('low')[KIND.smoke]).toBeLessThan(k('high')[KIND.smoke])
    for (const t of TIERS) {
      expect(k(t, true)[KIND.flash]).toBe(0)
      expect(k(t, false, true)[KIND.dust]).toBe(0)
    }
  })

  it('lands far impacts off the fight, more often on High, rarer when calm', () => {
    const p = plotFor(91)
    const out = new Float32Array(ATMOS.impacts.live * 3)
    const run = (tier: Tier, calm: boolean) => {
      const b = new Barrage(p.seed)
      let n = 0
      for (let t = 0; t < 1200; t++) {
        const k = b.step(0.5, tier, calm, p, out)
        for (let i = 0; i < k; i++) expect(inFight(p, out[i * 3], out[i * 3 + 1], 23)).toBe(false)
        n += k
      }
      return n
    }
    const medium = run('medium', false)
    expect(medium).toBeGreaterThan(600 / ATMOS.impacts.every.medium * 0.7)
    expect(medium).toBeLessThan(600 / ATMOS.impacts.every.medium * 1.4)
    expect(run('high', false)).toBeGreaterThan(medium)
    expect(run('low', false)).toBeLessThan(medium)
    expect(run('medium', true)).toBeLessThan(medium * 0.6)
  })
})

describe('in a siege', () => {
  it('draws from the walk-up, follows the sun as it is drawn, kicks dust and lands impacts', () => {
    const { s, sun } = scene()
    const p = plotFor(7)
    const looks = new Looks()
    const list = troops(p, 48)
    const air = new Atmosphere(looks, { scene: s, heightAt: () => 0 }, p, 'stone', list)
    const cam = camera(p)
    expect(air.field.count).toBe(plan(p).length)
    for (let i = 0; i < 1200; i++) air.update(0.05, cam, 'medium', false, false, false)
    expect(air.kicked).toBeGreaterThan(400)
    expect(air.impacts).toBeGreaterThan(4)
    // the ring holds dust and the impacts' parts
    const kinds = new Set<number>()
    for (let i = 0; i < air.ring.count; i++) kinds.add(air.ring.data[i * 12 + 3])
    expect([...kinds].sort()).toEqual([KIND.kick, KIND.flash, KIND.burst].sort())
    // paused: the clock stands
    const t = air.time
    air.update(0.05, cam, 'medium', false, false, true)
    expect(air.time).toBe(t)
    // calm: a slower clock
    air.update(0.1, cam, 'medium', true, false, false)
    expect(air.time - t).toBeCloseTo(0.1 * ATMOS.calm.clock, 6)
    expect(looks.cards.uniforms.uKeep.value[KIND.flash]).toBe(0)
    expect(looks.cards.uniforms.uFlap.value).toBe(0)
    // the light is read as the scene is drawn (after the golden hour has been laid over it)
    sun.intensity = 5
    air.field.mesh.onBeforeRender({} as THREE.WebGLRenderer, s, cam, air.field.mesh.geometry, looks.cards, null as unknown as THREE.Group)
    const col = looks.cards.uniforms.uSunCol.value as THREE.Vector3
    expect(col.x).toBeCloseTo(sun.color.r * 5 * 0.34, 5)
    expect((looks.band.uniforms.uSun.value as THREE.Vector3).toArray()).toEqual(findSky(s)!.uSun.value.toArray())
    expect(air.info()).toMatchObject({ columns: 16, shown: true })
    air.dispose()
    looks.dispose()
  })

  it('joins only the player\'s own attack, hides outside a siege, and gives the world and the hooks back', async () => {
    const { s } = scene()
    const world = SiegeWorld.prototype
    const stage = Stage3.prototype
    const { update, dispose } = world
    const { init, ready } = stage
    world.update = () => {}
    world.dispose = () => {}
    stage.init = () => {}
    stage.ready = async () => {}
    const reset = [world.update, world.dispose, stage.init, stage.ready]
    const state = { mode: 'siege', paused: false }
    const compiled: unknown[] = []
    const ctx = {
      get mode() { return state.mode }, get paused() { return state.paused }, scene: s, camera: new THREE.PerspectiveCamera(),
      renderer: { compileAsync: async (o: unknown) => void compiled.push(o) },
    } as unknown as FeatureContext
    const off = plugin.mount!(ctx) as () => void
    try {
      const host = { scene: s, heightAt: () => 0, surfaceAt: () => 0, tier: () => 'medium', reduceMotion: () => false } as unknown as Stage3Host
      // Defend: nobody joins, nothing is laid
      const defend = new SiegeMatch(madeUp('defender', 'flame', 'stone').options)
      expect(followersOf(defend)).toHaveLength(0)
      const dw = Object.assign(Object.create(world), { root: new THREE.Group() })
      stage.init.call({ h: host, world: dw, match: defend, side: 'defender' } as unknown as Stage3)
      expect(dw.root.children).toHaveLength(0)
      // Attack
      const m = new SiegeMatch(madeUp('attacker', 'flame', 'stone').options)
      const before = m.figures().length
      const extras = followersOf(m)
      expect(extras).toHaveLength(1)
      expect(extras[0].figures).toHaveLength(0)
      const w = Object.assign(Object.create(world), { root: new THREE.Group() })
      const current = { h: host, world: w, match: m, side: 'attacker' } as unknown as Stage3
      stage.init.call(current)
      await stage.ready.call(current)
      const group = w.root.children[0]
      expect(group?.name).toBe('siege-bf-atmosphere')
      expect(compiled).toEqual([group])
      const cam = camera(plotOf(m, host))
      w.update(0.05, cam)
      expect(group.visible).toBe(true)
      expect(live.air?.time).toBeCloseTo(0.05, 6)
      expect(extras[0].info?.()).toMatchObject({ shown: true })
      expect(m.figures().length).toBe(before)
      state.mode = 'city'
      w.update(0.05, cam)
      expect(group.visible).toBe(false)
      expect(live.air?.time).toBeCloseTo(0.05, 6)
      state.mode = 'siege'
      w.dispose()
      expect(w.root.children).toHaveLength(0)
      expect(live.air).toBeNull()
    } finally {
      off()
      const actual = [world.update, world.dispose, stage.init, stage.ready]
      Object.assign(world, { update, dispose })
      stage.init = init
      stage.ready = ready
      expect(actual).toEqual(reset)
    }
    expect(followersOf(new SiegeMatch(madeUp('attacker', 'flame', 'stone').options))).toHaveLength(0)
  })

  it('leaves far less than 2,000 bytes a tick, dust and impacts and all', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const { s } = scene()
    const p = plotFor(23)
    const looks = new Looks()
    const air = new Atmosphere(looks, { scene: s, heightAt: () => 0 }, p, 'flame', troops(p, 160))
    const cam = camera(p)
    let k = 0
    const tiers: Tier[] = ['medium', 'high', 'medium', 'low']
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        air.update(0.033, cam, tiers[(k++ >> 9) & 3], false, false, false)
        air.field.mesh.onBeforeRender({} as THREE.WebGLRenderer, s, cam, air.field.mesh.geometry, looks.cards, null as unknown as THREE.Group)
      }
    }
    run(3000)
    let least = Infinity
    for (let j = 0; j < 4; j++) {
      gc()
      const was = process.memoryUsage().heapUsed
      run(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - was) / 400)
    }
    console.info(air.info(), `${least.toFixed(0)} bytes a tick`)
    expect(air.kicked).toBeGreaterThan(1000)
    expect(least).toBeLessThan(2000)
    air.dispose()
    looks.dispose()
  })
})
