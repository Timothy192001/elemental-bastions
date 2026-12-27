// The vibrant arena atmosphere, without a picture: its day, its hills and turf, the pool behind its impacts, what it hears,
// what it gives back, and what a frame of it leaves for the garbage collector.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { FACTION_SKIES } from '../src/game/faction-sky.ts'
import { GRADES } from '../src/game/grade.ts'
import { setImpacts, type ImpactVisuals } from '../src/game/impact-visuals.ts'
import { setSky, skyMaterial, skyUniforms } from '../src/game/sky-dome.ts'
import { SKIES } from '../src/game/sky.ts'
import { surfaceAt } from '../src/game/terrain.ts'
import { MoveRunner } from '../src/features/charged-techniques/seam.ts'
import { Backdrop, hillAt, layClouds, layHills } from '../src/features/ref-vibrant-arena-atmosphere/backdrop.ts'
import { layDay } from '../src/features/ref-vibrant-arena-atmosphere/city-day.ts'
import { ImpactField, chunkShape, type Floor } from '../src/features/ref-vibrant-arena-atmosphere/impacts.ts'
import { SlotPool } from '../src/features/ref-vibrant-arena-atmosphere/pool.ts'
import plugin from '../src/features/ref-vibrant-arena-atmosphere/register.ts'
import { ARENAS, DAY, DRESS, IMPACT, ORDER, TURF, burstSize, dayShare, happening, pieces, ringRadius, wantsDay } from '../src/features/ref-vibrant-arena-atmosphere/rules.ts'
import { RaidEar } from '../src/features/ref-vibrant-arena-atmosphere/sources.ts'
import { Turf, findPatches, layTurf } from '../src/features/ref-vibrant-arena-atmosphere/turf.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = 'src/features/ref-vibrant-arena-atmosphere'
const FLAT: Floor = { heightAt: () => 0, clearAt: () => Infinity }
const luma = ([r, g, b]: readonly number[]): number => 0.2126 * r + 0.7152 * g + 0.0722 * b

/** A match's scene, and the few hooks the plugin asks. */
function game() {
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(0xe28d68, 54, 275)
  const sky = skyUniforms()
  setSky(sky, 'stone', FACTION_SKIES.stone)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 8, 6), skyMaterial(sky)))
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x888888, 1))
  const far = new THREE.MeshBasicMaterial()
  far.customProgramCacheKey = () => 'eb-far-surface'
  const ridge = new THREE.Mesh(new THREE.BufferGeometry(), far)
  scene.add(ridge)
  const state = { mode: 'menu', phase: 'menu', paused: false, weather: 'clear', hour: 'gold', asked: [] as string[] }
  const hooks: Record<string, (...a: unknown[]) => unknown> = {
    perfInfo: () => ({ tier: 'medium' }),
    mapInfo: () => ({ map: 'ruined-plain', built: 1 }),
    weather: () => state.weather,
    timeOfDay: (id) => {
      if (!id) return state.hour
      state.hour = id as string
      state.asked.push(state.hour)
      // as `applyTimeOfDay` does: the hour's own look, or the faction's for the map's own hour
      const look = id === 'gold' ? FACTION_SKIES.stone : SKIES[id as 'noon']
      setSky(sky, 'stone', look)
      return id
    },
    cityRaid: () => null,
  }
  const ctx = {
    scene, camera: new THREE.PerspectiveCamera(), renderer: {}, hud: {}, element: 'earth', player: () => null,
    get mode() { return state.mode }, get phase() { return state.phase }, get paused() { return state.paused },
    hook: (name: string, ...a: unknown[]) => hooks[name](...a),
  } as unknown as FeatureContext
  return { scene, sky, ridge, state, ctx, sun }
}

describe('the plugin', () => {
  it('says who it is', () => {
    expect(plugin.id).toBe('ref-vibrant-arena-atmosphere')
    expect(plugin.label).toBeTruthy()
    expect(typeof plugin.mount).toBe('function')
    expect(typeof plugin.update).toBe('function')
  })

  it('uses only its own words, adds nothing to the page to press, and no light', () => {
    const files = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(`${FOLDER}/${f}`).isFile())
    expect(files.length).toBeGreaterThan(6)
    for (const f of files) {
      const text = readFileSync(`${FOLDER}/${f}`, 'utf8')
      expect(`${f} ${BANNED.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
      expect(text).not.toMatch(/avatar|bend/i)
      if (f.startsWith('lab')) continue
      expect(text).not.toMatch(/createElement\('(button|input|a|div)'|new THREE\.\w*Light\(|Math\.random|game\/game\.ts/)
    }
  })
})

describe('the day', () => {
  it('is for the one-on-one arenas in clear weather, and never over an hour somebody picked', () => {
    for (const m of ARENAS) expect(wantsDay(m, 'gold', 'clear')).toBe(true)
    expect(wantsDay('duel', 'noon', 'clear')).toBe(true)
    for (const h of ['night', 'dusk', 'dawn']) expect(wantsDay('duel', h, 'clear')).toBe(false)
    for (const w of ['rain', 'mist']) expect(wantsDay('duel', 'gold', w)).toBe(false)
    for (const m of ['siege', 'conquest', 'city', 'menu']) expect(wantsDay(m, 'gold', 'clear')).toBe(false)
  })

  it('is pale blue over a lighter horizon, with white clouds', () => {
    for (const c of [DAY.horizon, DAY.mid, DAY.zenith]) expect(c[2] > c[1] && c[1] > c[0]).toBe(true)
    expect(luma(DAY.horizon)).toBeGreaterThan(luma(DAY.mid))
    expect(luma(DAY.mid)).toBeGreaterThan(luma(DAY.zenith))
    expect(luma(DAY.cloudLit)).toBeGreaterThan(luma(DAY.cloudShade))
    expect(DAY.haze).toBeLessThan(0.1)
  })

  it('comes and goes with the base\'s hour: whole at midday, most of it late in the day, none by night', () => {
    expect(dayShare(60, 0)).toBe(1)
    expect(dayShare(18, 0)).toBeGreaterThan(0.75)
    expect(dayShare(5, 0)).toBe(0)
    expect(dayShare(60, 1)).toBe(0)
    let last = -1
    for (let e = 0; e <= 60; e += 0.5) {
      const k = dayShare(e, 0)
      expect(k).toBeGreaterThanOrEqual(last)
      expect(k - Math.max(0, last)).toBeLessThan(0.12)
      last = k
    }
  })

  it('lies over a base\'s sky by its share', () => {
    const u = skyUniforms()
    setSky(u, 'tide', FACTION_SKIES.tide)
    const was = u.uZenith.value.clone()
    layDay(u as never, 0, { haze: 0.17, alpha: 0.65, edge: 0.22 })
    expect(u.uZenith.value.equals(was)).toBe(true)
    expect(u.uClimate.value.y).toBe(1)
    layDay(u as never, 1, { haze: 0.17, alpha: 0.65, edge: 0.22 })
    expect(u.uZenith.value.toArray()).toEqual(DAY.zenith)
    expect(u.uClimate.value.y).toBe(0)
  })
})

describe('the country round it', () => {
  it('rolls, and closes behind you', () => {
    const g = layHills('high', 5)
    const p = g.attributes.position
    const n = g.attributes.normal
    for (let i = 0; i < p.count; i++) {
      expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true)
      expect(n.getY(i)).toBeGreaterThan(0.5) // hills, no cliffs
    }
    const w = 193
    for (let i = 0; i + w - 1 < p.count; i += w) expect([p.getX(i), p.getY(i), p.getZ(i)]).toEqual([p.getX(i + w - 1), p.getY(i + w - 1), p.getZ(i + w - 1)])
    let low = Infinity
    let high = 0
    for (let a = 0; a < 6.28; a += 0.05) {
      const h = hillAt(Math.sin(a) * 900, Math.cos(a) * 900, 5)
      low = Math.min(low, h)
      high = Math.max(high, h)
    }
    expect(high - low).toBeGreaterThan(40)
    expect(g.index!.count / 3).toBeLessThan(10_000)
    expect(layHills('low', 5).index!.count).toBeLessThan(g.index!.count / 2)
  })

  it('has its clouds all round, over the horizon', () => {
    const { spot } = layClouds(11, 5)
    for (let i = 0; i < 11; i++) {
      expect(spot[i * 4 + 1]).toBeGreaterThan(0.1)
      if (i) expect(spot[i * 4]).toBeGreaterThan(spot[i * 4 - 4])
    }
  })

  it('is two draws, whose shaders read the sky\'s own uniforms', () => {
    const sky = skyUniforms()
    const b = new Backdrop(sky, new THREE.Color(), 'medium', 5)
    expect(b.group.children).toHaveLength(2)
    expect(b.hills.material.uniforms.uMid).toBe(sky.uMid)
    expect(b.clouds.material.uniforms.uSun).toBe(sky.uSun)
    b.show(0)
    expect(b.clouds.visible).toBe(false)
    b.dispose()
  })
})

describe('the turf', () => {
  const place = (seed: number) => findPatches({ n: 30, tries: 240, size: [1.6, 3.4], seed, spot: (r) => ({ x: r() * 50 - 25, z: r() * 50 - 25 }), room: (x) => Math.abs(x) > 6 })
  it('lies where it may, the same each time', () => {
    const a = place(3)
    expect(a.length).toBeGreaterThan(12)
    expect(a).toEqual(place(3))
    for (const p of a) expect(Math.abs(p.x)).toBeGreaterThan(6)
  })

  it('follows the ground, ends softly, and has no broken corner', () => {
    const ground = (x: number, z: number): number => Math.sin(x * 0.2) + z * 0.1
    const g = layTurf(place(3), ground, 3, 0.03, 0)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) expect(p.getY(i)).toBeCloseTo(ground(p.getX(i), p.getZ(i)) + 0.03, 3)
    expect(Math.min(...Array.from({ length: p.count }, (_, i) => g.attributes.color.getW(i)))).toBe(0)
    const full = layTurf(place(3), ground, 3)
    for (const v of full.attributes.position.array) expect(Number.isFinite(v)).toBe(true)
    expect(Math.max(...(full.index!.array as Uint16Array))).toBeLessThan(full.attributes.position.count)
  })

  it('leaves the middle of every arena clear', () => {
    for (const t of Object.values(TURF)) expect(t.from).toBeGreaterThan(9)
  })

  it('frees the shape it had when it is laid anew', () => {
    const turf = new Turf(new THREE.Group())
    let freed = 0
    turf.mesh.geometry.addEventListener('dispose', () => freed++)
    turf.lay(place(3), () => 0, 3)
    expect(freed).toBe(1)
    turf.dispose()
  })
})

describe('impacts', () => {
  it('counts heavy skills at the ground, not blows in the air', () => {
    expect(burstSize(1.15, 1.2, true)).toBe(0) // a fist at chest height
    expect(burstSize(0.7, 0.05, true)).toBe(0.7)
    expect(burstSize(1.8, 1, false)).toBe(1.8)
    expect(burstSize(1.8, 6, false)).toBe(0)
    expect(burstSize(0.45, 0, false)).toBe(0)
    expect(happening('slam', 1.5)).toBeGreaterThan(1)
    expect(happening('stomp', 0.62)).toBe(0)
    expect(happening('plant', 3)).toBe(0)
  })

  it('gives fewer pieces to a slow phone, a crowded frame and Reduce Motion', () => {
    const all = pieces('high', 1, false, 2)
    expect(all).toBeLessThanOrEqual(IMPACT.chunks)
    expect(pieces('low', 1, false, 2)).toBeLessThan(all)
    expect(pieces('high', 0.4, false, 2)).toBeLessThan(all)
    expect(pieces('high', 1, true, 2)).toBeLessThan(all / 2)
    expect(pieces('low', 0, true, 0)).toBeGreaterThan(0)
    expect(ringRadius(0)).toBeGreaterThan(1)
    expect(ringRadius(99)).toBeLessThan(6)
  })

  it('takes free places first, then the oldest, and shows one impact once', () => {
    const p = new SlotPool(3)
    expect(p.take(0, 1, 0, 0, 2, 0.2, 0.7)).toBe(0)
    expect(p.take(0.1, 1, 0.5, 0, 2, 0.2, 0.7)).toBe(-1) // told of twice
    expect(p.take(0.1, 1, 9, 0, 2, 0.2, 0.7)).toBe(1)
    expect(p.take(0.4, 1, 0.5, 0, 2, 0.2, 0.7)).toBe(2) // later: another one
    expect(p.take(0.5, 1, 30, 0, 2, 0.2, 0.7)).toBe(0) // full: the oldest
    expect(p.high(1.2)).toBe(3)
    expect(p.high(1.45)).toBe(1)
    expect(p.high(1.6)).toBe(0)
  })

  it('is two pooled meshes that are drawn only while something is alive', () => {
    const f = new ImpactField(new THREE.Group())
    f.begin('high')
    expect(f.ring.visible).toBe(true) // (its programs are made before the first blow)
    for (let i = 0; i < 4; i++) f.step(1 / 60)
    expect(f.ring.visible || f.debris.visible).toBe(false)
    const arrays = [f.ring, f.debris].flatMap((m) => Object.values(m.geometry.attributes).map((a) => a.array))
    for (let i = 0; i < 200; i++) f.add(ORDER[i % 4], (i % 20) * 7, 0, 1.6, FLAT, 1, false)
    expect(f.live).toBe(IMPACT.slots)
    expect(f.debris.geometry.instanceCount).toBe(IMPACT.slots * IMPACT.chunks)
    expect([f.ring, f.debris].flatMap((m) => Object.values(m.geometry.attributes).map((a) => a.array))).toEqual(arrays)
    for (let t = 0; t < IMPACT.ring + 0.1; t += 1 / 60) f.step(1 / 60)
    expect(f.live).toBe(0)
    expect(f.ring.visible || f.debris.visible).toBe(false)
    // and again after that
    expect(f.add('tide', 0, 0, 1, FLAT, 1, false)).toBe(true)
    expect(f.live).toBe(1)
    f.dispose()
    expect(f.group.parent).toBe(null)
  })

  it('sends only what was written to the card, and nothing it has not sent is lost', () => {
    const f = new ImpactField(new THREE.Group())
    const at = f.ring.geometry.getAttribute('aAt') as THREE.InstancedBufferAttribute
    f.add('flame', 0, 0, 1, FLAT, 1, false)
    const [range] = at.updateRanges
    expect(range).toEqual({ start: 0, count: 4 })
    f.add('flame', 40, 0, 1, FLAT, 1, false)
    expect(at.updateRanges).toHaveLength(1)
    expect(at.updateRanges[0]).toBe(range)
    expect(range).toEqual({ start: 0, count: 8 })
    at.clearUpdateRanges()
    f.add('flame', 80, 0, 1, FLAT, 1, false)
    expect(range).toEqual({ start: 8, count: 4 })
    f.dispose()
  })

  it('lies on the slope and out from under walls', () => {
    const f = new ImpactField(new THREE.Group())
    const at = f.ring.geometry.getAttribute('aAt')
    const how = f.ring.geometry.getAttribute('aHow')
    f.add('stone', 2, 3, 2, { heightAt: (x) => x * 0.25, clearAt: () => 1.5 }, 1, false)
    expect(at.getY(0)).toBeCloseTo(0.5, 5)
    expect(how.getX(0)).toBeCloseTo(0.25, 5)
    expect(at.getW(0)).toBeLessThanOrEqual(1.5)
    f.dispose()
  })

  it('has a colour of its own for each faction, and chunks without a hole', () => {
    expect(new Set(ORDER.map((f) => DRESS[f].rim.join())).size).toBe(4)
    const g = chunkShape()
    const seen = new Map<string, number>()
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join()
      seen.set(k, (seen.get(k) ?? 0) + 1)
    }
    expect(seen.size).toBe(12)
  })

  it('hears what comes down from the walls once, and no arrows', () => {
    const shot = (look: string, x: number) => ({ x, y: 0.1, z: 60, spec: { look, faction: 'flame', radius: 4 } })
    const raid = { walls: { space: { floorAt: () => 0 }, shots: { impacts: [] as unknown[] } } }
    const ear = new RaidEar(raid as never)
    const told: number[] = []
    raid.walls.shots.impacts = [shot('arrow', 1), shot('burst', 2), shot('burst', 3)]
    ear.update((_f, x) => told.push(x))
    ear.update((_f, x) => told.push(x))
    expect(told).toEqual([2, 3])
  })
})

describe('in a match', () => {
  const step = MoveRunner.prototype.step
  const blast = { blast: () => undefined } as unknown as ImpactVisuals
  beforeEach(() => {
    MoveRunner.prototype.step = () => undefined as never
    setImpacts(blast)
  })
  afterEach(() => {
    MoveRunner.prototype.step = step
    setImpacts(null)
  })

  it('brings the day behind the loading screen, keeps it, and gives everything back', () => {
    const { scene, sky, ridge, state, ctx } = game()
    const children = [...scene.children]
    const skies = { ...FACTION_SKIES }
    const { noon } = SKIES
    const grade = GRADES.noon
    const off = plugin.mount!(ctx) as () => void
    const mine = scene.children.filter((c) => !children.includes(c))
    expect(mine.length).toBe(3)
    plugin.update!(ctx, 1 / 60)
    expect(state.asked).toEqual([])
    expect(scene.getObjectByName('vibrant-backdrop')!.visible).toBe(false)

    state.mode = 'duel'
    state.phase = 'intro'
    plugin.update!(ctx, 1 / 60)
    expect(state.asked).toEqual(['noon'])
    expect(sky.uZenith.value.toArray()).toEqual(DAY.zenith)
    expect(scene.getObjectByName('vibrant-backdrop')!.visible).toBe(true)
    expect(ridge.visible).toBe(false)
    // the game's own looks are as they were
    expect(SKIES.noon).toBe(noon)
    expect(GRADES.noon).toBe(grade)
    expect({ ...FACTION_SKIES }).toEqual(skies)

    state.phase = 'play'
    for (let i = 0; i < 120; i++) plugin.update!(ctx, 1 / 60)
    expect(state.asked).toHaveLength(1) // (asked once: it makes the light that is mirrored anew)
    ctx.hook('timeOfDay', 'gold') // a setting was changed
    for (let i = 0; i < 60; i++) plugin.update!(ctx, 1 / 60)
    expect(state.asked).toEqual(['noon', 'gold', 'noon'])

    // it rains: the day makes room
    state.weather = 'rain'
    for (let i = 0; i < 60; i++) plugin.update!(ctx, 1 / 60)
    expect(state.hour).toBe('gold')
    expect(ridge.visible).toBe(true)
    state.weather = 'clear'

    state.mode = state.phase = 'menu'
    plugin.update!(ctx, 1 / 60)
    off()
    expect(scene.children).toEqual(children)
    expect(ridge.visible).toBe(true)
  })

  it('leaves a siege its own hours, and marks its impacts', () => {
    const { scene, state, ctx } = game()
    const off = plugin.mount!(ctx) as () => void
    state.mode = 'siege'
    state.phase = 'intro'
    plugin.update!(ctx, 1 / 60)
    expect(state.asked).toEqual([])
    expect(scene.getObjectByName('vibrant-backdrop')!.visible).toBe(false)
    state.phase = 'play'
    plugin.update!(ctx, 1 / 60)
    blast.blast('fire', 0, surfaceAt(0, 0) + 0.2, 0, 1.8)
    expect(plugin.now.match!.made).toBe(1)
    off()
  })

  it('hears the player\'s own slams from their moves, and lets go of everything', () => {
    const { ctx, state } = game()
    const own = MoveRunner.prototype.step
    const event = () => undefined
    const look = { event }
    const runner = Object.assign(Object.create(MoveRunner.prototype), { looks: [look] }) as MoveRunner
    const off = plugin.mount!(ctx) as () => void
    state.mode = 'duel'
    state.phase = 'play'
    plugin.update!(ctx, 1 / 60)
    runner.step(1 / 60)
    const tell = look.event as (e: unknown, b: unknown) => void
    tell({ type: 'slam', el: 'earth', x: 4, z: 4, size: 1.6 }, null)
    tell({ type: 'plant', el: 'earth', x: 9, z: 4, size: 1.6 }, null)
    expect(plugin.now.match!.made).toBe(1)
    off()
    expect(look.event).toBe(event)
    expect(MoveRunner.prototype.step).toBe(own)
    expect(plugin.now).toEqual({ field: null, match: null, raid: null, cities: 0 })
  })

  it('leaves nothing on the card after coming and going', () => {
    const { ctx, state, scene } = game()
    const made = new Set<object>()
    const watch = (o: THREE.Object3D): void => o.traverse((c) => {
      const m = c as THREE.Mesh
      if (!m.isMesh) return
      for (const r of [m.geometry, m.material as THREE.Material, (m.material as THREE.MeshStandardMaterial).map]) {
        if (!r || made.has(r)) continue
        made.add(r)
        r.addEventListener('dispose', () => made.delete(r))
      }
    })
    for (let round = 0; round < 3; round++) {
      const before = [...scene.children]
      const off = plugin.mount!(ctx) as () => void
      for (const c of scene.children) if (!before.includes(c)) watch(c)
      state.mode = 'duel'
      state.phase = 'intro'
      plugin.update!(ctx, 1 / 60)
      watch(scene.getObjectByName('vibrant-turf')!)
      state.mode = state.phase = 'menu'
      plugin.update!(ctx, 1 / 60)
      off()
      expect(made.size).toBe(0)
    }
  })

  it('leaves far less than 6,000 bytes a tick, in the thick of it', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const { ctx, state } = game()
    const off = plugin.mount!(ctx) as () => void
    state.mode = 'duel'
    state.phase = 'play'
    const run = (n: number): void => {
      for (let i = 0; i < n; i++) {
        // six heavy skills a second, which is more than any fight has
        if (i % 10 === 0) {
          const x = ((i / 10) % 7) * 6 - 18
          blast.blast('earth', x, surfaceAt(x, 9), 9, 1.6)
        }
        plugin.update!(ctx, 1 / 60)
      }
    }
    run(3000)
    let least = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const was = process.memoryUsage().heapUsed
      run(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - was) / 400)
    }
    expect(plugin.now.match!.made).toBeGreaterThan(400)
    off()
    console.info(`${least.toFixed(0)} bytes a tick`)
    expect(least).toBeLessThan(2000)
  })
})
