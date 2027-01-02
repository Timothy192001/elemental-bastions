// Boots in the Trial's pools, without a picture: where a sole goes into the water and where it does not (dry steps, a
// jump over a pool, a planted boot, a warp, a rematch), which boot each ring starts under, how a ring runs and settles on
// the lagoon's timing, what the crater water's shader is given (and that the shoreline foam stays), and what a frame of it
// leaves for the garbage collector.
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { CharacterFlair } from '../src/character/flair.ts'
import plugin, { CraterRipples } from '../src/features/astra-crater-foot-ripples/register.ts'
import {
  Bed, BootTrack, CRATER, IO, Pools, ioArray, RIPPLES, RingPool, entryStrength, ringSlope, rippleFront, slotsFor, soleOf,
} from '../src/features/astra-crater-foot-ripples/rules.ts'
import { CraterWaters, isCraterWater, ringUniforms } from '../src/features/astra-crater-foot-ripples/water.ts'
import { FieldShimmer } from '../src/features/faction-surface-shimmer/field.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { arenaPools } from '../src/game/arena-set.ts'
import type { Captain } from '../src/game/captain.ts'
import { currentMap, useMap } from '../src/game/maps.ts'
import { WORLD_HALF } from '../src/game/elements.ts'
import { GROUND_CELL, heightAt, surfaceAt } from '../src/game/terrain.ts'
import { buildTrialField } from '../src/game/trial-visuals.ts'

const FOLDER = 'src/features/astra-crater-foot-ripples'
const DT = 1 / 60

// (the field paints its noise on a canvas: a plain one stands in for the page's here)
if (typeof document === 'undefined') {
  const canvas = () => ({
    width: 0,
    height: 0,
    getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }),
  })
  // (and the scanned rocks' pictures, which never arrive here)
  const img = () => ({ addEventListener() {}, removeEventListener() {}, src: '' })
  ;(globalThis as { document?: unknown }).document = { createElement: canvas, createElementNS: img }
}

// ---------------------------------------------------------------------------------------------------------------------
// A made-up pool: a round dip 8 m across on flat ground at 0, the water standing 12 cm over its floor at the middle and
// reaching out some 3 m from it.
const BOWL = { x: 0, z: 0, r: 4, floor: -0.2, top: -0.08 }
const bowl = (x: number, z: number): number => {
  const d2 = (x * x + z * z) / (BOWL.r * BOWL.r)
  return d2 >= 1 ? 0 : BOWL.floor * (1 - d2)
}
const bowlPools = (): Pools => {
  const p = new Pools()
  p.set([{ x: BOWL.x, z: BOWL.z, r: BOWL.r, y: BOWL.top }])
  return p
}

/** A walk along x through (or past) the pool: each boot swings `lift` m high and `stride` m far, the two in turn. */
function walkSoles(o: { z?: number; from?: number; to?: number; speed?: number; lift?: number; ground?: (x: number, z: number) => number }) {
  const z = o.z ?? 0
  const from = o.from ?? -4
  const to = o.to ?? 4
  const speed = o.speed ?? 1.6
  const lift = o.lift ?? 0.12
  const ground = o.ground ?? bowl
  // a stride: each boot is planted for 60 % of the cycle and swings for 40 %
  const cycle = 1.1
  const step = speed * cycle
  const frames: { x: number; y: number; z: number }[][] = []
  const plants: { boot: number; x: number }[] = []
  for (let t = 0; t <= (to - from) / speed; t += DT) {
    const row: { x: number; y: number; z: number }[] = []
    for (let b = 0; b < 2; b++) {
      const u = ((t / cycle + b * 0.5) % 1 + 1) % 1
      const n = Math.floor(t / cycle + b * 0.5)
      // planted at the start of each cycle's stance; swings forward during the last 40 %
      const plantX = from + n * step + (b ? step * 0.5 : 0)
      let x: number
      let h: number
      if (u < 0.6) {
        x = plantX
        h = 0
      } else {
        // the boot rises fast off the toes and comes down late and steeply onto the heel
        const s = (u - 0.6) / 0.4
        x = plantX + step * (1 - (1 - s) * (1 - s))
        h = lift * Math.sin(Math.PI * Math.pow(s, 1.6))
      }
      const bz = z + (b ? 0.11 : -0.11)
      row.push({ x, y: ground(x, bz) + h, z: bz })
      if (u < 0.6 && frames.length && Math.abs(frames[frames.length - 1][b].y - ground(x, bz)) > 1e-6) plants.push({ boot: b, x })
    }
    frames.push(row)
  }
  return { frames, plants }
}

function runSoles(frames: { x: number; y: number; z: number }[][], pools: Pools, height = bowl) {
  const ground = { height: (_pool: number, io: Float64Array): void => void (io[IO.ground] = height(io[IO.x], io[IO.z])) }
  const io = ioArray()
  const step = (t: BootTrack, x: number, y: number, z: number, now: number, dt: number): number => {
    io[IO.x] = x
    io[IO.y] = y
    io[IO.z] = z
    io[IO.now] = now
    io[IO.dt] = dt
    return t.step(io, pools, ground) ? io[IO.strength] : 0
  }
  const tracks = [new BootTrack(), new BootTrack()]
  const rings: { boot: number; x: number; z: number; s: number; kind: number; t: number }[] = []
  let now = 0
  for (const row of frames) {
    for (let b = 0; b < 2; b++) {
      const s = step(tracks[b], row[b].x, row[b].y, row[b].z, now, DT)
      if (s > 0) rings.push({ boot: b, x: tracks[b].x, z: tracks[b].z, s, kind: tracks[b].kind, t: now })
    }
    now += DT
  }
  return rings
}

describe('astra-crater-foot-ripples: where a boot goes in', () => {
  it('a walk through a shallow pool rings once a step, under the boot that went in, the two boots in turn', () => {
    const { frames } = walkSoles({ from: -2.6, to: 2.6 })
    const rings = runSoles(frames, bowlPools())
    expect(rings.length).toBeGreaterThanOrEqual(4)
    for (let i = 1; i < rings.length; i++) expect(rings[i].boot).not.toBe(rings[i - 1].boot)
    for (const r of rings) {
      // in the water, at the boot's own side of the line of travel
      expect(bowl(r.x, r.z)).toBeLessThan(BOWL.top - CRATER.film + 1e-9)
      expect(Math.sign(r.z)).toBe(r.boot ? 1 : -1)
      // stepping in, or (where the water is deeper than the boot lifts) striding through it
      expect(r.kind === 1 || r.kind === 2).toBe(true)
      expect(r.s).toBeGreaterThan(0)
    }
    // where it went in: just short of where that boot is set down next (it comes down steeply), never mid-stance
    for (const r of rings) {
      const i = Math.round(r.t / DT)
      expect(frames[i][r.boot].x).toBeCloseTo(r.x, 9)
      let j = i
      while (j < frames.length - 1 && frames[j + 1][r.boot].x !== frames[j][r.boot].x) j++
      expect(frames[j][r.boot].x - r.x).toBeGreaterThanOrEqual(0)
      expect(frames[j][r.boot].x - r.x).toBeLessThan(0.3)
      // and the other boot is planted then
      expect(frames[i][1 - r.boot].x).toBe(frames[i - 1][1 - r.boot].x)
    }
  })

  it('dry steps ring nothing: off the pools, on a map with none, on the wet bank', () => {
    expect(runSoles(walkSoles({ z: 4 }).frames, bowlPools())).toHaveLength(0)
    expect(runSoles(walkSoles({}).frames, new Pools())).toHaveLength(0)
    // the bank: ground a hair under the water's height (a film, not water)
    const film = (): number => BOWL.top - CRATER.film * 0.5
    expect(runSoles(walkSoles({ ground: film }).frames, bowlPools(), film)).toHaveLength(0)
  })

  it('a jump over the pool rings nothing; the landing in it rings each boot once', () => {
    const over: { x: number; y: number; z: number }[][] = []
    const into: { x: number; y: number; z: number }[][] = []
    for (let t = 0; t <= 0.9; t += DT) {
      const x = -3 + (6 / 0.9) * t
      const h = 0.05 + 4 * 0.7 * (t / 0.9) * (1 - t / 0.9)
      over.push([{ x, y: Math.max(bowl(x, -0.1), h), z: -0.1 }, { x: x + 0.05, y: Math.max(bowl(x, 0.1), h + 0.02), z: 0.1 }])
    }
    expect(runSoles(over, bowlPools())).toHaveLength(0)
    for (let t = 0; t <= 0.8; t += DT) {
      const x = -2.8 + 3 * Math.min(1, t / 0.5)
      const fall = t < 0.5 ? 0.6 * Math.sin((Math.PI * t) / 0.5) : 0
      into.push([{ x, y: bowl(x, -0.1) + fall, z: -0.1 }, { x: x + 0.1, y: bowl(x + 0.1, 0.1) + fall, z: 0.1 }])
    }
    const rings = runSoles(into, bowlPools())
    expect(rings.map((r) => r.boot).sort()).toEqual([0, 1])
    // a landing comes down harder than a walking step: a stronger ring
    const walk = runSoles(walkSoles({}).frames, bowlPools())
    expect(Math.min(...rings.map((r) => r.s))).toBeGreaterThan(Math.max(...walk.map((r) => r.s)))
  })

  it('a planted boot that shivers in the water, or sinks into the mud, rings nothing', () => {
    const frames: { x: number; y: number; z: number }[][] = []
    for (let t = 0; t < 6; t += DT) {
      const shiver = 0.009 * Math.sin(t * 23) + 0.006 * Math.sin(t * 7.7)
      const g = bowl(0.3, 0)
      frames.push([{ x: 0.3 + 0.002 * Math.sin(t * 5), y: g + shiver, z: -0.1 }, { x: 0.3, y: g - Math.min(0.02, t * 0.004), z: 0.1 }])
    }
    expect(runSoles(frames, bowlPools())).toHaveLength(0)
  })

  it('a boot put in the water (a warp, a new round) rings nothing', () => {
    const frames: { x: number; y: number; z: number }[][] = []
    for (let i = 0; i < 30; i++) frames.push([{ x: -5, y: 0.3, z: 0 }, { x: -5, y: 0.3, z: 0.2 }])
    for (let i = 0; i < 30; i++) frames.push([{ x: 0.2, y: bowl(0.2, 0) - 0.001 * i, z: 0 }, { x: 0.2, y: bowl(0.2, 0.2), z: 0.2 }])
    expect(runSoles(frames, bowlPools())).toHaveLength(0)
  })

  it('in water too deep to step out of, a stride rings as the boot sets down on the bed, more softly', () => {
    const deep = (): Pools => {
      const p = new Pools()
      p.set([{ x: 0, z: 0, r: BOWL.r, y: 0.3 }])
      return p
    }
    const flat = (): number => 0
    const rings = runSoles(walkSoles({ from: -2, to: 2, ground: flat, lift: 0.14 }).frames, deep(), flat)
    expect(rings.length).toBeGreaterThanOrEqual(3)
    for (const r of rings) expect(r.kind).toBe(2)
    for (let i = 1; i < rings.length; i++) expect(rings[i].boot).not.toBe(rings[i - 1].boot)
    expect(Math.max(...rings.map((r) => r.s))).toBeLessThan(entryStrength(1, 0.3))
  })

  it('a boot rings no more often than the gap allows', () => {
    const frames: { x: number; y: number; z: number }[][] = []
    for (let t = 0; t < 2; t += DT) {
      const y = BOWL.top + 0.03 * Math.sin(t * 60)
      frames.push([{ x: 0, y, z: 0 }, { x: 0, y: 1, z: 0.2 }])
    }
    const rings = runSoles(frames, bowlPools())
    for (let i = 1; i < rings.length; i++) expect(rings[i].t - rings[i - 1].t).toBeGreaterThanOrEqual(CRATER.gap - 1e-9)
  })

  it('the sole: the heel side on a heel strike, the ball side on the forefoot, its lowest point', () => {
    const out = new Float64Array(3)
    soleOf(0, CRATER.ankle - 0.02, 0, 0.15, CRATER.ball + 0.05, 0, 1, out)
    expect(out[0]).toBeLessThan(0.05)
    expect(out[1]).toBeCloseTo(-0.02, 6)
    soleOf(0, CRATER.ankle + 0.08, 0, 0.15, CRATER.ball, 0, 1, out)
    expect(out[0]).toBeGreaterThan(0.11)
    expect(out[1]).toBeCloseTo(0, 6)
  })
})

describe('astra-crater-foot-ripples: the rings', () => {
  it('run on the lagoon’s timing and settle: nothing left once their life is over', () => {
    expect(rippleFront(1) - rippleFront(0)).toBeCloseTo(RIPPLES.speed, 9)
    const at = (age: number): number => {
      let most = 0
      for (let d = 0; d < 6; d += 0.005) most = Math.max(most, Math.abs(ringSlope(d, age, RIPPLES.step, 1, 0.2)))
      return most
    }
    expect(at(0.1)).toBeGreaterThan(0.2)
    expect(at(1)).toBeLessThan(at(0.2))
    expect(at(2)).toBeLessThan(at(1))
    expect(at(RIPPLES.life)).toBe(0)
    expect(at(RIPPLES.life + 1)).toBe(0)
    // the leading crest is where the lagoon's would be
    let best = 0
    let where = 0
    for (let d = 0.3; d < 4; d += 0.002) {
      const s = Math.abs(ringSlope(d, 1, RIPPLES.step, 1, 0.2))
      if (s > best) {
        best = s
        where = d
      }
    }
    expect(Math.abs(where - rippleFront(1))).toBeLessThan(0.35)
  })

  it('die out on the bank, where the water thins to nothing', () => {
    const d = rippleFront(0.5) - 0.05
    expect(Math.abs(ringSlope(d, 0.5, 1, 1, 0.2))).toBeGreaterThan(0)
    expect(Math.abs(ringSlope(d, 0.5, 1, 1, 0))).toBe(0)
    expect(Math.abs(ringSlope(d, 0.5, 1, 1, 0.02))).toBeLessThan(Math.abs(ringSlope(d, 0.5, 1, 1, 0.2)))
  })

  it('a full pool gives way oldest first; fewer slots on a lower tier', () => {
    const p = new RingPool(8)
    const ring = (x: number, t: number): number => p.add(Float64Array.of(x, 0, t, 0.5, 0, 0, 3, 1))
    for (let i = 0; i < 8; i++) ring(i, i * 0.1)
    expect(ring(99, 0.9)).toBe(0)
    expect(p.a[0]).toBe(99)
    expect(p.live(0.95)).toBe(8)
    expect(p.live(10)).toBe(0)
    p.use(slotsFor(8, 'low'))
    expect(p.limit).toBe(6)
    for (let i = 6; i < 8; i++) expect(p.a[i * 4 + 3]).toBe(0)
    // a walk (two steps a second) keeps about five rings alive: a phone on its lowest tier still holds them
    expect(slotsFor(8, 'low')).toBeGreaterThanOrEqual(Math.ceil(RIPPLES.life * 2))
    p.clear()
    expect(p.live(0.95)).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------------------------------
// The real Drowned Field: its water as the game builds it, and a captain rig standing at its first inner pool.

const fakeRenderer = {} as THREE.WebGLRenderer

/** What the game's shader for a material would be (MeshStandardMaterial's physical shader, as three hands it over). */
function compile(m: THREE.Material): { fragmentShader: string; vertexShader: string; uniforms: Record<string, THREE.IUniform> } {
  const lib = THREE.ShaderLib.physical
  const s = { fragmentShader: lib.fragmentShader, vertexShader: lib.vertexShader, uniforms: THREE.UniformsUtils.clone(lib.uniforms) } as unknown as THREE.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(s, fakeRenderer)
  return s as unknown as { fragmentShader: string; vertexShader: string; uniforms: Record<string, THREE.IUniform> }
}

function trialScene(map = 'drowned-field') {
  useMap(map)
  const scene = new THREE.Scene()
  const looks = buildTrialField(scene, true)
  const water = scene.getObjectByName('trial-water') as THREE.Mesh
  return { scene, looks, water }
}

/** A captain rig: a root with both boots' ankle and ball joints, posed by hand. */
function rig() {
  const root = new THREE.Group()
  const joint = (n: string): THREE.Object3D => {
    const o = new THREE.Object3D()
    o.name = n
    root.add(o)
    return o
  }
  const boots = [{ foot: joint('foot_l'), ball: joint('ball_l') }, { foot: joint('foot_r'), ball: joint('ball_r') }]
  const touch = { boots, parts: [] }
  const cap = { root, animator: { lite: false, touching: () => touch } } as unknown as Captain
  /** both soles flat at their height `y[k]` over (x[k], z) */
  const pose = (x: number, z: number, lx: number, ly: number, rx: number, ry: number): void => {
    root.position.set(x, 0, z)
    root.updateMatrixWorld(true)
    const set = (k: number, bx: number, by: number, side: number): void => {
      boots[k].foot.position.set(bx - x - 0.06, by + CRATER.ankle, side)
      boots[k].ball.position.set(bx - x + 0.08, by + CRATER.ball, side)
    }
    set(0, lx, ly, -0.11)
    set(1, rx, ry, 0.11)
    root.updateMatrixWorld(true)
  }
  return { cap, root, boots, pose }
}

describe('astra-crater-foot-ripples: in the Drowned Field', () => {
  it('finds the crater water as the game builds it, and gives it the rings without a mesh or a draw call more', () => {
    const { scene, water } = trialScene()
    expect(water).toBeTruthy()
    expect(isCraterWater(water)).toBe(true)
    const meshes = (): number => {
      let n = 0
      scene.traverse((o) => void ((o as THREE.Mesh).isMesh && n++))
      return n
    }
    const before = meshes()
    const plain = compile(water.material as THREE.Material).fragmentShader
    const w = new CraterWaters(16, ringUniforms(16))
    expect(w.dress(scene)).toBe(1)
    expect(w.dress(scene)).toBe(0)
    expect(meshes()).toBe(before)
    const m = water.material as THREE.MeshStandardMaterial
    // its own program (a define), yet still known by its cache key
    expect(m.customProgramCacheKey()).toBe('eb-trial-water')
    expect(m.defines?.CFR_N).toBe(16)
    expect(m.defines?.STANDARD).toBe('')
    const s = compile(m)
    const f = s.fragmentShader
    expect(f).toContain('uniform vec4 uCfrA[CFR_N]')
    expect(s.uniforms.uCfrA).toBe(w.uniforms.uCfrA)
    // after the wind's cat's-paws, before the light is worked out; the water's own lines all still there
    const paws = f.indexOf("cat's-paws")
    const rings = f.indexOf('uCfrNow - a.z')
    expect(paws).toBeGreaterThan(0)
    expect(rings).toBeGreaterThan(paws)
    expect(rings).toBeLessThan(f.indexOf('#include <lights_physical_fragment>'))
    expect(f).toContain('smoothstep(0.0, 0.06, vDeep)')
    for (const line of ['if (vDeep < 0.0) discard;', "silt where it laps", 'float fres = pow(']) expect(f).toContain(line)
    expect(f.length).toBeGreaterThan(plain.length)
    w.dispose()
    expect(compile(m).fragmentShader).toBe(plain)
    expect(m.defines?.CFR_N).toBeUndefined()
  })

  it('keeps the shoreline foam, whichever of the two dresses the water first', () => {
    for (const first of ['foam', 'rings'] as const) {
      const scene = new THREE.Scene()
      const w = new CraterWaters(8, ringUniforms(8))
      let foam: FieldShimmer | null = null
      if (first === 'foam') foam = new FieldShimmer(scene, { lite: true, calm: false })
      else w.dress(scene)
      useMap('drowned-field')
      buildTrialField(scene, true)
      const water = scene.getObjectByName('trial-water') as THREE.Mesh
      if (first === 'foam') {
        foam!.update(0, 'low', 1)
        w.dress(scene)
      } else {
        w.dress(scene)
        foam = new FieldShimmer(scene, { lite: true, calm: false })
      }
      expect(foam!.surfaces.dressed.get(water.material as THREE.Material), first).toBe('crater')
      const f = compile(water.material as THREE.Material).fragmentShader
      expect(f, first).toContain('fsFoamK')
      expect(f, first).toContain('uCfrNow - a.z')
      foam!.dispose()
      w.dispose()
    }
  })

  it('rings start under the right boot as the rig wades through an inner pool, and settle once it stops', () => {
    useMap('drowned-field')
    const r = new CraterRipples(16)
    r.readMap()
    const pool = arenaPools(currentMap()).sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z)[0]
    const { cap, pose } = rig()
    const g = surfaceAt
    // across the pool along x through its middle: the two boots in turn, 1.4 m/s
    const from = pool.x - pool.r * 1.3
    const cycle = 1.1
    const step = 1.4 * cycle
    const seen: { boot: number; x: number; z: number; sole: [number, number, number][] }[] = []
    const was: [number, number][] = [[0, 0], [0, 0]]
    let t = 0
    let made = 0
    for (; t < (pool.r * 2.6) / 1.4; t += DT) {
      const at = (b: number): [number, number] => {
        const u = ((t / cycle + b * 0.5) % 1 + 1) % 1
        const n = Math.floor(t / cycle + b * 0.5)
        const px = from + n * step + (b ? step * 0.5 : 0)
        if (u < 0.6) return [px, 0]
        const s = (u - 0.6) / 0.4
        return [px + step * s, 0.13 * Math.sin(Math.PI * s)]
      }
      const [lx, lh] = at(0)
      const [rx, rh] = at(1)
      const z = pool.z
      const ly = g(lx, z - 0.11) + lh
      const ry = g(rx, z + 0.11) + rh
      pose((lx + rx) / 2, z, lx, ly, rx, ry)
      r.body(cap, 0, DT)
      if (r.rings.added > made) {
        made = r.rings.added
        // which boot was coming down, and where it was
        seen.push({ boot: r.lastRing[2], x: r.lastRing[0], z: r.lastRing[1], sole: [[lx, ly, ly - was[0][1]], [rx, ry, ry - was[1][1]]] })
      }
      was[0][1] = ly
      was[1][1] = ry
      r.tick(DT)
    }
    expect(seen.length).toBeGreaterThanOrEqual(2)
    expect(new Set(seen.map((s) => s.boot)).size).toBe(2)
    for (const s of seen) {
      expect(Math.sign(s.z - pool.z)).toBe(s.boot === 0 ? -1 : 1)
      const [bx, , down] = s.sole[s.boot]
      // under that boot (its sole runs from behind the ankle to the ball), and it was the one coming down
      expect(Math.abs(s.x - bx)).toBeLessThan(0.12)
      expect(down).toBeLessThan(0)
    }
    // the shader is told
    const A = r.uniforms.uCfrA.value
    expect(A.some((v) => v.w > 0 && Math.abs(v.x - seen[seen.length - 1].x) < 1e-4)).toBe(true)
    expect(r.rings.live(r.clock)).toBeGreaterThan(0)
    // the fighter stops, standing in the water: no more rings, and the water is still again within a ring's life
    const still = r.rings.added
    for (let s = 0; s < RIPPLES.life + 0.2; s += DT) {
      r.body(cap, 0, DT)
      r.tick(DT)
    }
    expect(r.rings.added).toBe(still)
    expect(r.rings.live(r.clock)).toBe(0)
  })

  it('knows the drawn ground round every pool as the terrain draws it, without asking it each frame', () => {
    useMap('drowned-field')
    const pools = new Pools()
    pools.set(arenaPools(currentMap()))
    const bed = new Bed()
    bed.fill(pools, heightAt, GROUND_CELL, WORLD_HALF)
    let n = 0
    for (let i = 0; i < pools.count; i++) {
      const o = i * 4
      const R = pools.data[o + 2] * 1.25
      for (let k = 0; k < 60; k++) {
        const a = k * 2.399
        const d = R * Math.sqrt((k + 0.5) / 60)
        const x = pools.data[o] + Math.cos(a) * d
        const z = pools.data[o + 1] + Math.sin(a) * d
        expect(bed.at(i, x, z)).toBeCloseTo(surfaceAt(x, z), 9)
        n++
      }
    }
    expect(n).toBeGreaterThan(500)
    expect(Number.isNaN(bed.at(0, 500, 500))).toBe(true)
  })

  it('in the Tide Meadow too, and nowhere on a map without pools', () => {
    useMap('tide-meadow')
    const r = new CraterRipples(8)
    r.readMap()
    expect(r.pools.count).toBe(arenaPools(currentMap()).length)
    expect(r.pools.count).toBeGreaterThan(0)
    useMap('ruined-plain')
    r.readMap()
    expect(r.pools.count).toBe(0)
    const { cap, pose } = rig()
    for (let i = 0; i < 120; i++) {
      pose(0, 0, -0.2, 0.1 * Math.max(0, Math.sin(i * 0.3)), 0.2, 0.1 * Math.max(0, -Math.sin(i * 0.3)))
      r.body(cap, 0, DT)
    }
    expect(r.rings.added).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------------------------------
// The plugin in a made-up game: the hook into the finished bodies, a rematch, unmounting.

function game() {
  const scene = new THREE.Scene()
  const state = { mode: 'menu', phase: 'menu', paused: false }
  const ctx = {
    scene, camera: new THREE.PerspectiveCamera(), renderer: {}, hud: {}, element: 'water', player: () => null,
    hook: (n: string) => {
      if (n === 'perfInfo') return { tier: 'high' }
      throw new Error(n)
    },
    get mode() { return state.mode },
    get phase() { return state.phase },
    get paused() { return state.paused },
  } as unknown as FeatureContext
  return { scene, state, ctx }
}

const ownFrame = CharacterFlair.prototype.frame
afterEach(() => {
  CharacterFlair.prototype.frame = ownFrame
})

describe('astra-crater-foot-ripples: the plugin', () => {
  it('is named for its folder and has something to run', () => {
    expect(plugin.id).toBe('astra-crater-foot-ripples')
    expect(plugin.label.length).toBeGreaterThan(0)
    expect(plugin.mount && plugin.update && plugin.onModeChange).toBeTruthy()
  })

  it('reads the bodies the game hands over, leaves no ring after a rematch, and gives everything back', () => {
    // (the flair's own work is not this test's)
    CharacterFlair.prototype.frame = function () {}
    const plain = CharacterFlair.prototype.frame
    const g = game()
    useMap('drowned-field')
    const off = plugin.mount!(g.ctx) as () => void
    expect(CharacterFlair.prototype.frame).not.toBe(plain)
    plugin.onModeChange!(g.ctx, 'trial')
    g.state.mode = 'trial'
    g.state.phase = 'play'
    // the map is built after the plugin is up: the water is met as it comes
    buildTrialField(g.scene, true)
    plugin.update!(g.ctx, DT)
    const r = plugin.now!
    expect(r.waters.dressed.size).toBe(1)
    const pool = arenaPools(currentMap()).sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z)[0]
    const { cap, pose } = rig()
    const flair = Object.create(CharacterFlair.prototype) as CharacterFlair
    const y0 = surfaceAt(pool.x, pool.z)
    // stand at the pool's edge, then step both boots in, one after the other
    for (let i = 0; i < 60; i++) {
      const lift = i < 20 ? 0.15 : i < 30 ? 0.15 * (1 - (i - 20) / 10) : 0
      const rLift = i < 40 ? 0.15 : i < 50 ? 0.15 * (1 - (i - 40) / 10) : 0
      pose(pool.x, pool.z, pool.x - 0.1, y0 + lift, pool.x + 0.1, y0 + rLift)
      flair.frame(DT, { count: 0, duel: null, over: null }, cap, null, g.ctx.camera)
      plugin.update!(g.ctx, DT)
    }
    expect(r.made[0]).toBe(2)
    expect(r.rings.live(r.clock)).toBe(2)
    // the match ends and a rematch starts: the water is clear, and the warp back to the marks rings nothing
    g.state.phase = 'ended'
    plugin.update!(g.ctx, DT)
    g.state.phase = 'play'
    plugin.update!(g.ctx, DT)
    expect(r.rings.live(r.clock)).toBe(0)
    for (let i = 0; i < 30; i++) {
      pose(pool.x + 0.2, pool.z, pool.x + 0.1, y0, pool.x + 0.3, y0)
      flair.frame(DT, { count: 0, duel: null, over: null }, cap, null, g.ctx.camera)
      plugin.update!(g.ctx, DT)
    }
    expect(r.made[0]).toBe(2)
    // the clock runs with the bodies' frames; paused, it stands (the bodies are still posed then)
    let c = r.clock
    flair.frame(DT, { count: 0, duel: null, over: null }, cap, null, g.ctx.camera)
    expect(r.clock).toBeCloseTo(c + DT, 9)
    g.state.paused = true
    plugin.update!(g.ctx, DT)
    c = r.clock
    flair.frame(DT, { count: 0, duel: null, over: null }, cap, null, g.ctx.camera)
    expect(r.clock).toBe(c)
    off()
    expect(CharacterFlair.prototype.frame).toBe(plain)
    expect(plugin.now).toBeNull()
  })

  it('Reduce motion calms the rings', async () => {
    const { getSettings } = await import('../src/game/settings.ts')
    const g = game()
    const off = plugin.mount!(g.ctx) as () => void
    expect(plugin.now!.uniforms.uCfrGain.value).toBe(getSettings().reduceMotion ? CRATER.calm : 1)
    off()
  })

  it('leaves far less than 2,000 bytes a tick, wading', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    useMap('drowned-field')
    const r = new CraterRipples(16)
    r.readMap()
    const pool = arenaPools(currentMap()).sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z)[0]
    const { cap, boots, pose } = rig()
    const y0 = surfaceAt(pool.x, pool.z)
    // the joints' world places for two seconds of wading, worked out first: a tick only lays them in (as the game's
    // own grounding pass leaves them), so what is measured is the plugin's part
    const FRAMES = 120
    const joints = [boots[0].foot, boots[0].ball, boots[1].foot, boots[1].ball]
    const laid = new Float64Array(FRAMES * 12)
    for (let i = 0; i < FRAMES; i++) {
      const s = Math.sin((i / FRAMES) * Math.PI * 2 * 2)
      pose(pool.x, pool.z, pool.x - 0.1, y0 + Math.max(0, s) * 0.14, pool.x + 0.1, y0 + Math.max(0, -s) * 0.14)
      for (let j = 0; j < 4; j++) {
        const e = joints[j].matrixWorld.elements
        laid[i * 12 + j * 3] = e[12]
        laid[i * 12 + j * 3 + 1] = e[13]
        laid[i * 12 + j * 3 + 2] = e[14]
      }
    }
    let f = 0
    const tick = (): void => {
      const o = f * 12
      for (let j = 0; j < 4; j++) {
        const e = joints[j].matrixWorld.elements
        e[12] = laid[o + j * 3]
        e[13] = laid[o + j * 3 + 1]
        e[14] = laid[o + j * 3 + 2]
      }
      f = f + 1 === FRAMES ? 0 : f + 1
      r.body(cap, 0, DT)
      r.tick(DT)
    }
    const run = (n: number): void => {
      for (let i = 0; i < n; i++) tick()
    }
    const measure = (ticks: number): number => {
      let least = Infinity
      for (let k = 0; k < 5; k++) {
        gc()
        const was = process.memoryUsage().heapUsed
        run(ticks)
        least = Math.min(least, (process.memoryUsage().heapUsed - was) / ticks)
      }
      return least
    }
    run(3000)
    const least = measure(600)
    expect(r.rings.added).toBeGreaterThan(40)
    console.info(`${least.toFixed(1)} bytes a tick wading, ${r.rings.added} rings`)
    expect(least).toBeLessThan(2000)
    expect(least).toBeLessThan(200)
  })

  it('uses none of the banned words, nor Math.hypot or ** in its code', () => {
    const files = readdirSync(FOLDER).filter((f) => f.endsWith('.ts') || f.endsWith('.md'))
    for (const f of [...files.map((f) => `${FOLDER}/${f}`), 'tests/astra-crater-foot-ripples.vitest.ts']) {
      const text = readFileSync(f, 'utf8')
      expect(BANNED.test(text), f).toBe(false)
      expect(BANNED.test(f), f).toBe(false)
    }
    for (const f of files.filter((f) => f.endsWith('.ts'))) {
      const text = readFileSync(`${FOLDER}/${f}`, 'utf8')
      expect(text.includes('Math.hypot'), f).toBe(false)
      expect(/[^*/]\*\*[^*/]/.test(text.replace(/\/\*\*[\s\S]*?\*\//g, '')), f).toBe(false)
    }
  })
})
