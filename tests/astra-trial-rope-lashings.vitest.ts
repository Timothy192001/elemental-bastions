// Trial rope lashings, without a picture: that each of the ring's 20 junctions gets its lashing at its post and rope, that
// the crossed loops bear on the rope from above and below on both spans with no gap, that every cord lies on the
// seven-sided post (fitted per instance as the shader does) and none passes through another, that each tail is tucked
// and lies on the wood with its own seeded angle, that nothing reaches the paper strips or changes the field, that the
// shader's anchors are there, the plugin's comings and goings (Drowned Field yes, Tide Meadow no, gone on exit), and
// what a frame of it leaves for the garbage collector.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterAll, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { currentMap, useMap } from '../src/game/maps.ts'
import { heightAt } from '../src/game/terrain.ts'
import { TRIAL, ropeDrop, ropePosts } from '../src/game/trial-field.ts'
import { buildLashing, type Built } from '../src/features/astra-trial-rope-lashings/cord.ts'
import { junctionMatrix, placeJunctions, type Junction } from '../src/features/astra-trial-rope-lashings/junctions.ts'
import { CHUNKS, PROGRAM_KEY, patch, strawMaterial } from '../src/features/astra-trial-rope-lashings/material.ts'
import plugin, { MESH, _now } from '../src/features/astra-trial-rope-lashings/register.ts'
import { CORD, DETAIL, POST, ROPE, SPAN, TAIL, flatShare, postRadius, seatRadius, tailLooks, wanted, type Tier } from '../src/features/astra-trial-rope-lashings/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = 'src/features/astra-trial-rope-lashings'
const TEST = 'tests/astra-trial-rope-lashings.vitest.ts'
/** the words nobody may use, put together so that this file does not hold them either */
const WORDS = new RegExp(['av', 'atar|b', 'end'].join(''), 'i')
const TIERS: readonly Tier[] = ['low', 'medium', 'high']
const first = currentMap().id
afterAll(() => void useMap(first))
useMap('drowned-field')
const placed = placeJunctions()
const built: Record<Tier, Built> = { low: buildLashing(placed.seat, 20, 'low'), medium: buildLashing(placed.seat, 20, 'medium'), high: buildLashing(placed.seat, 20, 'high') }

// ---- the shader's vertex step, on the CPU ----

/** A point of the shared lashing as junction `j` draws it: onto its post's flats (material.ts), then its instance matrix. */
function drawn(j: Junction, x: number, y: number, z: number, ring: number, out: THREE.Vector3): THREE.Vector3 {
  const share = flatShare(ring + j.yaw)
  const rr = postRadius(y)
  out.set(x + Math.sin(ring) * (share - 1) * rr, y, z + Math.cos(ring) * (share - 1) * rr)
  return out.applyMatrix4(junctionMatrix(j, new THREE.Matrix4()))
}

/** Every vertex junction `i` really draws (the other junctions' tails are folded away). */
function vertices(b: Built, i: number): THREE.Vector3[] {
  const g = b.geometry
  const p = g.getAttribute('position')
  const ring = g.getAttribute('aRing')
  const tail = g.getAttribute('aTail')
  const j = placed.junctions[i]
  const out: THREE.Vector3[] = []
  for (let v = 0; v < p.count; v++) {
    const t = tail.getX(v)
    if (t > -0.5 && Math.abs(t - i) > 0.5) continue
    out.push(drawn(j, p.getX(v), p.getY(v), p.getZ(v), ring.getX(v), new THREE.Vector3()))
  }
  return out
}

/** A cord's centre line and radius as junction `i` draws it. */
function line(b: Built, name: string, i: number): { p: THREE.Vector3[]; a: number[]; r: number[] } {
  const l = b.lines.find((x) => x.name === name)!
  const j = placed.junctions[i]
  return { p: l.points.map((c) => drawn(j, c.x, c.y, c.z, c.a, new THREE.Vector3())), a: l.points.map((c) => c.a), r: l.radius }
}

// ---- the post and the rope, rebuilt as trial-visuals.ts builds them ----

const POST_TOP = POST.centre + POST.high / 2

/** How far a point is outside the post's nearest flat at its height, less a radius (negative: pressed into the wood). */
function offWood(p: THREE.Vector3, post: { x: number; z: number }, r: number): number {
  const dx = p.x - post.x
  const dz = p.z - post.z
  const ground = heightAt(post.x, post.z)
  const corner = POST.bottom + ((POST.top - POST.bottom) * (p.y - ground - (POST.centre - POST.high / 2))) / POST.high
  const seg = (Math.PI * 2) / POST.sides
  const a = Math.atan2(dx, dz)
  const k = Math.floor((a < 0 ? a + Math.PI * 2 : a) / seg)
  let best = -Infinity
  // the nearest flat is the one the point stands out from most (a convex post)
  for (const f of [k - 1, k, k + 1]) {
    const n = (f + 0.5) * seg
    best = Math.max(best, dx * Math.sin(n) + dz * Math.cos(n) - corner * Math.cos(seg / 2))
  }
  return best - r
}

const ropeTubes = (() => {
  const posts = ropePosts()
  return posts.map((a, i) => {
    const b = posts[(i + 1) % posts.length]
    const pts: THREE.Vector3[] = []
    for (let u = 0; u <= 1.0001; u += 0.1) {
      const x = a.x + (b.x - a.x) * u
      const z = a.z + (b.z - a.z) * u
      pts.push(new THREE.Vector3(x, heightAt(x, z) + ropeDrop(u), z))
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.065, 5, false)
  })
})()

/** The rope's surface straight above and below (x, z): its lowest and highest crossing of a vertical line, or null. */
function ropeAt(x: number, z: number): { top: number; bottom: number } | null {
  let top = -Infinity
  let bottom = Infinity
  for (const g of ropeTubes) {
    const p = g.getAttribute('position')
    const idx = g.getIndex()!
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2)
      const ax = p.getX(a), az = p.getZ(a), bx = p.getX(b), bz = p.getZ(b), cx = p.getX(c), cz = p.getZ(c)
      if (Math.min(ax, bx, cx) > x || Math.max(ax, bx, cx) < x || Math.min(az, bz, cz) > z || Math.max(az, bz, cz) < z) continue
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
      if (Math.abs(d) < 1e-12) continue
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d
      const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d
      const l3 = 1 - l1 - l2
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue
      const y = l1 * p.getY(a) + l2 * p.getY(b) + l3 * p.getY(c)
      top = Math.max(top, y)
      bottom = Math.min(bottom, y)
    }
  }
  return top > bottom ? { top, bottom } : null
}

/** The nearest distance between two centre lines (segment to segment would be finer; the lines are dense). */
function nearest(a: THREE.Vector3[], b: THREE.Vector3[]): { d: number; i: number; k: number } {
  let best = { d: Infinity, i: 0, k: 0 }
  for (let i = 0; i < a.length; i++) for (let k = 0; k < b.length; k++) {
    const d = a[i].distanceTo(b[k])
    if (d < best.d) best = { d, i, k }
  }
  return best
}

// ---- a game for the plugin ----

function game(map: string, opts: { field?: boolean; meadow?: boolean } = {}) {
  useMap(map)
  const scene = new THREE.Scene()
  let field: THREE.Object3D | null = null
  if (opts.field !== false) {
    field = new THREE.Group()
    field.name = 'trial-field'
    scene.add(field)
  }
  const state = { mode: 'menu', phase: 'menu', paused: false, tier: 'medium' }
  const hooks: Record<string, (...a: unknown[]) => unknown> = { perfInfo: () => ({ tier: state.tier }) }
  const ctx = {
    scene, camera: new THREE.PerspectiveCamera(), renderer: {}, hud: {}, element: 'earth', player: () => null,
    get mode() { return state.mode }, get phase() { return state.phase }, get paused() { return state.paused },
    hook: (name: string, ...a: unknown[]) => hooks[name](...a),
  } as unknown as FeatureContext
  return { scene, state, ctx, field }
}

const ours = (scene: THREE.Object3D): THREE.Object3D[] => {
  const out: THREE.Object3D[] = []
  scene.traverse((o) => void (o.name.startsWith('atl-') && out.push(o)))
  return out
}

describe('the plugin', () => {
  it('says who it is', () => {
    expect(plugin.id).toBe('astra-trial-rope-lashings')
    expect(plugin.label).toBeTruthy()
    expect(typeof plugin.mount).toBe('function')
    expect(typeof plugin.update).toBe('function')
  })

  it('uses only its own words, adds nothing to press, no light, and no shared file', () => {
    const files = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(`${FOLDER}/${f}`).isFile())
    expect(files.length).toBeGreaterThanOrEqual(6)
    for (const f of [...files.map((f) => `${FOLDER}/${f}`), TEST]) {
      const text = readFileSync(f, 'utf8')
      expect(`${f} ${BANNED.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
      expect(text).not.toMatch(WORDS)
      if (!f.endsWith('.ts')) continue
      if (f.startsWith('tests/')) continue
      expect(text).not.toMatch(/createElement\(|new THREE\.\w*Light\(|Math\.random|game\/game\.ts|Math\.hypot|[\w)\]] ?\*\* ?[\w(]|colliders/)
    }
  })

  it('is wanted on the Drowned Field from the intro on, never in Trial 2\'s meadow, a menu or the base', () => {
    const field = { trial: true }
    const meadow = { trial: true, meadow: true }
    for (const p of ['intro', 'play', 'ending', 'ended']) expect(wanted('trial', p, field)).toBe(true)
    expect(wanted('trial', 'menu', field)).toBe(false)
    for (const p of ['intro', 'play']) expect(wanted('trial2', p, meadow)).toBe(false)
    for (const m of ['menu', 'city', 'visit', 'base']) expect(wanted(m, 'play', field)).toBe(false)
    expect(wanted('duel', 'play', {})).toBe(false)
  })

  it('reads the post and the rope as trial-visuals.ts draws them', () => {
    const src = readFileSync('src/game/trial-visuals.ts', 'utf8')
    expect(src).toContain(`new THREE.CylinderGeometry(${POST.top}, ${POST.bottom}, 1, ${POST.sides})`)
    expect(src).toContain(`heightAt(p.x, p.z) + ${POST.centre}, p.z, 0, 1, ${POST.high}, 1`)
    expect(src).toContain(`new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), ${ROPE.segments}, ${ROPE.r}, ${ROPE.sides}, false)`)
    expect(src).toContain('heightAt(x, z) + ropeDrop(u)')
    // the post's corners where flatShare puts them: the cylinder's vertices at k 2π/7 (share 1 there)
    const cyl = new THREE.CylinderGeometry(POST.top, POST.bottom, 1, POST.sides)
    const p = cyl.getAttribute('position')
    for (let v = 0; v < POST.sides; v++) expect(flatShare(Math.atan2(p.getX(v), p.getZ(v)))).toBeCloseTo(1, 6)
    expect(flatShare(Math.PI / POST.sides)).toBeCloseTo(Math.cos(Math.PI / POST.sides), 9)
  })
})

describe('the junctions', () => {
  it('puts one at each of the 20 posts, at the rope\'s height, facing out of the ring', () => {
    const posts = ropePosts()
    expect(posts.length).toBe(20)
    expect(placed.junctions.length).toBe(posts.length)
    placed.junctions.forEach((j, i) => {
      expect(j.x).toBe(posts[i].x)
      expect(j.z).toBe(posts[i].z)
      expect(j.y).toBe(heightAt(posts[i].x, posts[i].z) + ropeDrop(0))
      // the frame's side at +SPAN looks along the rope to the next post, at -SPAN to the previous one
      const m = junctionMatrix(j, new THREE.Matrix4())
      const o = new THREE.Vector3(0, 0, 0).applyMatrix4(m)
      for (const [side, to] of [[SPAN, posts[(i + 1) % 20]], [-SPAN, posts[(i + 19) % 20]]] as const) {
        const d = new THREE.Vector3(Math.sin(side), 0, Math.cos(side)).applyMatrix4(m).sub(o)
        const want = Math.atan2(to.x - j.x, to.z - j.z)
        const got = Math.atan2(d.x, d.z)
        expect(Math.abs(Math.atan2(Math.sin(got - want), Math.cos(got - want)))).toBeLessThan(1e-6)
      }
      // small fits: a few mm of lift, a gentle slope with the ground
      expect(Math.abs(j.lift)).toBeLessThan(0.01)
      expect(Math.abs(j.slope)).toBeLessThan(0.15)
    })
  })

  for (const tier of TIERS) {
    it(`bears on the rope from above and below on both spans at all 20 junctions (${tier})`, () => {
      const b = built[tier]
      const rows: number[] = []
      for (let i = 0; i < 20; i++) {
        for (const [name, side, over] of [['cross+', SPAN, true], ['cross+', -SPAN, false], ['cross-', SPAN, false], ['cross-', -SPAN, true]] as const) {
          const l = line(b, name, i)
          // the point nearest the span's own direction
          let at = 0
          for (let k = 1; k < l.a.length; k++) {
            const d = (x: number) => Math.abs(Math.atan2(Math.sin(x - side), Math.cos(x - side)))
            if (d(l.a[k]) < d(l.a[at])) at = k
          }
          const c = l.p[at]
          const rope = ropeAt(c.x, c.z)
          if (!rope) expect.fail(`junction ${i} ${name}: no rope under the cord at ${side > 0 ? 'next' : 'prev'}`)
          // over: the cord's underside on the rope's top; under: its top against the rope's underside
          const gapM = over ? c.y - l.r[at] - rope!.top : rope!.bottom - (c.y + l.r[at])
          rows.push(gapM)
          if (!(gapM < 0.0015 && gapM > -0.0045)) expect.fail(`junction ${i} ${name} ${over ? 'over' : 'under'} the rope's ${side > 0 ? 'next' : 'prev'} span: gap ${gapM.toFixed(4)} m`)
          // and the loop is highest (or lowest) right there, over the span
          let peak = 0
          for (let k = 0; k < l.p.length; k++) {
            const inSide = side > 0 ? l.a[k] <= Math.PI : l.a[k] > Math.PI
            if (inSide && (over ? l.p[k].y > l.p[peak].y || !(side > 0 ? l.a[peak] <= Math.PI : l.a[peak] > Math.PI) : l.p[k].y < l.p[peak].y || !(side > 0 ? l.a[peak] <= Math.PI : l.a[peak] > Math.PI))) peak = k
          }
          const off = Math.abs(Math.atan2(Math.sin(l.a[peak] - side), Math.cos(l.a[peak] - side)))
          expect(off).toBeLessThan(0.2)
        }
      }
      if (tier === 'medium') console.info(`cord to rope at the 80 bearings: ${Math.min(...rows).toFixed(4)} .. ${Math.max(...rows).toFixed(4)} m`)
    })
  }

  it('lies on the post\'s seven flats everywhere it wraps it: pressed in a little, never off the wood', () => {
    for (const tier of TIERS) {
      const b = built[tier]
      let lo = Infinity
      let hi = -Infinity
      for (let i = 0; i < 20; i++) {
        const post = placed.junctions[i]
        for (const name of ['cross+', 'cross-', 'turn0', 'turn1']) {
          const l = line(b, name, i)
          for (let k = 0; k < l.p.length; k++) {
            // where a loop stands over the other at a crossing it is off the wood on purpose, with the other under it
            const a = l.a[k]
            const face = name === 'cross+' ? 0 : name === 'cross-' ? Math.PI : null
            if (face !== null) {
              const g = Math.abs(Math.atan2(Math.sin(a - face), Math.cos(a - face))) * 0.105
              if (g < CORD.riseBand * 2.2) continue
            }
            const g = offWood(l.p[k], post, l.r[k])
            lo = Math.min(lo, g)
            hi = Math.max(hi, g)
            if (!(g < 0.0006 && g > -0.3 * CORD.r)) expect.fail(`${tier} junction ${i} ${name} point ${k}: ${g.toFixed(4)} m off the wood`)
          }
        }
      }
      console.info(`${tier}: cords against the wood ${lo.toFixed(4)} .. ${hi.toFixed(4)} m`)
    }
  })

  it('never passes one cord through another: woven where the loops cross, the turns side by side', () => {
    const b = built.medium
    for (let i = 0; i < 20; i++) {
      const parts = ['cross+', 'cross-', 'turn0', 'turn1', `tail${i}`].map((n) => ({ n, ...line(b, n, i) }))
      for (let x = 0; x < parts.length; x++) for (let y = x + 1; y < parts.length; y++) {
        const A = parts[x]
        const B = parts[y]
        // the tail is tucked under the turns on purpose: checked on its own below
        if (B.n.startsWith('tail') && A.n.startsWith('turn')) continue
        const near = nearest(A.p, B.p)
        const need = (A.r[near.i] + B.r[near.k]) * 0.9
        if (!(near.d >= need)) expect.fail(`junction ${i}: ${A.n} and ${B.n} ${near.d.toFixed(4)} m apart, need ${need.toFixed(4)}`)
      }
    }
  })

  it('crosses in an X on both faces of the post, the rope held between the loops on both sides', () => {
    const b = built.medium
    const plus = b.lines.find((l) => l.name === 'cross+')!.points
    const minus = b.lines.find((l) => l.name === 'cross-')!.points
    const at = (pts: typeof plus, a: number) => pts.reduce((best, p) => (Math.abs(Math.atan2(Math.sin(p.a - a), Math.cos(p.a - a))) < Math.abs(Math.atan2(Math.sin(best.a - a), Math.cos(best.a - a))) ? p : best))
    for (const face of [0, Math.PI]) {
      // both at the rope's centre height on each face, the over one standing off the wood there
      expect(Math.abs(at(plus, face).y - placed.seat.c)).toBeLessThan(0.006)
      expect(Math.abs(at(minus, face).y - placed.seat.c)).toBeLessThan(0.006)
      const rp = Math.sqrt(at(plus, face).x * at(plus, face).x + at(plus, face).z * at(plus, face).z)
      const rm = Math.sqrt(at(minus, face).x * at(minus, face).x + at(minus, face).z * at(minus, face).z)
      expect(face === 0 ? rp - rm : rm - rp).toBeGreaterThan(CORD.r * 1.6)
    }
    // over on one side of the rope and under on the other, and the other loop the other way round
    expect(at(plus, SPAN).y).toBeCloseTo(placed.seat.c + seatRadius(placed.seat), 2)
    expect(at(plus, -SPAN).y).toBeCloseTo(placed.seat.c - seatRadius(placed.seat), 2)
    expect(at(minus, SPAN).y).toBeCloseTo(placed.seat.c - seatRadius(placed.seat), 2)
    expect(at(minus, -SPAN).y).toBeCloseTo(placed.seat.c + seatRadius(placed.seat), 2)
    // two turns under them, one under the other
    expect(b.turns[0]).toBeLessThan(placed.seat.c - seatRadius(placed.seat) - CORD.r)
    expect(b.turns[0] - b.turns[1]).toBeCloseTo(2 * CORD.r * CORD.pitch, 9)
  })

  it('tucks each tail under the turns and lays it on the wood, at its own seeded angle, with no end in the air', () => {
    const looks = tailLooks(20)
    expect(tailLooks(20)).toEqual(looks)
    expect(new Set(looks.map((l) => l.lean.toFixed(4))).size).toBe(20)
    expect(looks.some((l) => l.lean > 0) && looks.some((l) => l.lean < 0)).toBe(true)
    for (const l of looks) {
      expect(Math.abs(l.lean)).toBeGreaterThanOrEqual(TAIL.lean[0])
      expect(Math.abs(l.lean)).toBeLessThanOrEqual(TAIL.lean[1])
    }
    for (const tier of TIERS) {
      const b = built[tier]
      expect(b.tails).toEqual(looks)
      for (let i = 0; i < 20; i++) {
        const post = placed.junctions[i]
        const t = line(b, `tail${i}`, i)
        const turn0 = line(b, 'turn0', i)
        const turn1 = line(b, 'turn1', i)
        // the root ring and its cap: every vertex in the wood or inside one of the turns (no end to be seen)
        const ground = heightAt(post.x, post.z) + ropeDrop(0)
        const nearestTurn = (p: THREE.Vector3) => Math.min(nearest([p], turn0.p).d, nearest([p], turn1.p).d)
        const part = b.parts.find((x) => x.name === `tail${i}`)!
        const around = DETAIL[tier].around + 1
        const g = b.geometry
        const pos = g.getAttribute('position')
        const ring = g.getAttribute('aRing')
        const hidden = (v: number) => {
          const w = drawn(post, pos.getX(v), pos.getY(v), pos.getZ(v), ring.getX(v), new THREE.Vector3())
          return offWood(w, post, 0) < 0 || nearestTurn(w) < CORD.r * 0.985
        }
        const rings = t.p.length
        // (the root ring, then after all the rings the root's cap: its ring and its tip)
        const rootCap = part.from + rings * around
        for (const v of [...Array(around).keys()].map((k) => part.from + k).concat([...Array(around + 1).keys()].map((k) => rootCap + k))) {
          if (!hidden(v)) expect.fail(`${tier} junction ${i}: the tail's root shows at vertex ${v - part.from}`)
        }
        const root = t.p[0]
        // the free part on the wood, all the way to its cut end
        let free = 0
        for (let k = 1; k < t.p.length; k++) {
          const g = offWood(t.p[k], post, t.r[k])
          if (!(g < 0.0006)) expect.fail(`${tier} junction ${i} tail point ${k} stands ${g.toFixed(4)} m off the wood`)
          if (nearestTurn(t.p[k]) > CORD.r + t.r[k]) free += t.p[k].distanceTo(t.p[k - 1])
        }
        // and enough of it shows below the lower turn to be a tail, ending lower than it began
        expect(free).toBeGreaterThan(0.025)
        expect(t.p[t.p.length - 1].y).toBeLessThan(root.y - 0.03)
        expect(t.p[t.p.length - 1].y).toBeGreaterThan(ground - 0.4)
        // it leans the way its seed says: straight down plus its lean, seen from outside the post
        const out = Math.atan2(root.x - post.x, root.z - post.z)
        const end = Math.atan2(t.p[t.p.length - 1].x - post.x, t.p[t.p.length - 1].z - post.z)
        const swing = Math.atan2(Math.sin(end - out), Math.cos(end - out))
        expect(Math.sign(swing)).toBe(Math.sign(looks[i].lean + looks[i].curl * looks[i].long * 0.5))
      }
    }
  })

  it('stays on its post: under the post\'s top, well above the ground, nowhere near the paper strips', () => {
    for (const tier of TIERS) {
      const b = built[tier]
      for (let i = 0; i < 20; i++) {
        const j = placed.junctions[i]
        const ground = heightAt(j.x, j.z)
        let top = -Infinity
        let low = Infinity
        let far = 0
        for (const v of vertices(b, i)) {
          top = Math.max(top, v.y)
          low = Math.min(low, v.y)
          const dx = v.x - j.x, dz = v.z - j.z
          far = Math.max(far, Math.sqrt(dx * dx + dz * dz))
        }
        expect(top).toBeLessThan(ground + POST_TOP - 0.01)
        expect(low).toBeGreaterThan(ground + 0.85)
        // the strips hang at each span's middle, 3.6 m away
        expect(far).toBeLessThan(0.16)
      }
    }
  })

  it('is one geometry, sound, finer on a better tier, and the same every time', () => {
    const tri = TIERS.map((t) => built[t].triangles)
    console.info(`lashing triangles a junction low / medium / high (all 20 tails in, 19 folded away): ${tri.join(' / ')}`)
    expect(tri[0]).toBeLessThan(tri[1])
    expect(tri[1]).toBeLessThan(tri[2])
    expect(tri[2] * 20).toBeLessThan(240000)
    expect(buildLashing(placed.seat, 20, 'medium').triangles).toBe(tri[1])
    for (const t of TIERS) {
      const g = built[t].geometry
      const p = g.getAttribute('position')
      const n = g.getAttribute('normal')
      for (const name of ['uv', 'color', 'aRing', 'aTail']) expect(g.getAttribute(name).count).toBe(p.count)
      for (let v = 0; v < p.count; v++) {
        if (!Number.isFinite(p.getX(v) + p.getY(v) + p.getZ(v))) expect.fail(`${t} vertex ${v} not finite`)
        const l = Math.sqrt(n.getX(v) * n.getX(v) + n.getY(v) * n.getY(v) + n.getZ(v) * n.getZ(v))
        if (!(Math.abs(l - 1) < 1e-4)) expect.fail(`${t} normal ${v} length ${l}`)
      }
      const idx = g.getIndex()!
      expect(idx.count % 3).toBe(0)
      for (let k = 0; k < idx.count; k++) if (idx.getX(k) >= p.count) expect.fail(`${t} index ${k} out of range`)
      // the strands' lay fits whole round every loop (no seam in the twist): the closing ring repeats the first
      for (const part of built[t].parts.filter((x) => !x.name.startsWith('tail'))) {
        const around = DETAIL[t].around + 1
        const uv = g.getAttribute('uv')
        const firstU = uv.getX(part.from)
        const lastU = uv.getX(part.from + part.count - around)
        expect(Math.abs(lastU - firstU - Math.round(lastU - firstU))).toBeLessThan(1e-6)
        expect(p.getX(part.from + part.count - around)).toBeCloseTo(p.getX(part.from), 9)
      }
    }
  })
})

describe('the straw shader', () => {
  it('finds every anchor in three.js\'s own standard shader, and puts its lines there', () => {
    const lib = THREE.ShaderLib.standard
    const shader = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }
    for (const a of CHUNKS.vertex) expect(shader.vertexShader).toContain(a)
    for (const a of CHUNKS.fragment) expect(shader.fragmentShader).toContain(a)
    expect(THREE.ShaderChunk.lights_fragment_begin.split(CHUNKS.sun).length).toBe(2)
    patch(shader)
    // the post's shade on the sun's light, once, inside the light loop
    expect(shader.fragmentShader.split('directLight.color *= atlPostShade( directLight.direction );').length).toBe(2)
    expect(shader.fragmentShader).not.toContain('#include <lights_fragment_begin>')
    expect(shader.vertexShader).toContain('vAtlOut = mat3(instanceMatrix) * vAtlOut;')
    expect(shader.vertexShader).toContain('attribute vec2 aPost;')
    expect(shader.vertexShader).toContain('transformed.xz +=')
    expect(shader.vertexShader).toContain('abs(aTail - aPost.y) > 0.5')
    expect(shader.fragmentShader).toContain('fwidth(q)')
    expect(shader.fragmentShader).toContain('roughnessFactor = mix(')
    expect(shader.fragmentShader).toContain('normal = normalize(abs(det) * normal - grad);')
    // no number written as an exponent (not GLSL), no division by a plain integer
    expect(shader.vertexShader + shader.fragmentShader).not.toMatch(/\de-\d/)
    const m = strawMaterial()
    expect(m.customProgramCacheKey()).toBe(PROGRAM_KEY)
    expect(m.vertexColors).toBe(true)
    m.dispose()
  })
})

describe('in a match', () => {
  it('stands on the Drowned Field from the intro, one instanced batch of 20, and is taken away on exit', () => {
    const { ctx, state, scene, field } = game('drowned-field')
    const off = plugin.mount!(ctx) as () => void
    plugin.update!(ctx, 1 / 60)
    expect(ours(scene).length).toBe(0)
    state.mode = 'trial'
    state.phase = 'intro'
    plugin.onModeChange!(ctx, 'trial')
    plugin.update!(ctx, 1 / 60)
    const mesh = scene.getObjectByName(MESH) as THREE.InstancedMesh
    expect(mesh).toBeTruthy()
    expect(mesh.isInstancedMesh).toBe(true)
    expect(mesh.count).toBe(20)
    expect(ours(scene)).toEqual([mesh])
    expect(mesh.parent).toBe(scene)
    expect(mesh.visible).toBe(true)
    expect(mesh.castShadow).toBe(false)
    expect(mesh.userData.noAO).toBe(true)
    expect((mesh.geometry.getAttribute('aPost') as THREE.InstancedBufferAttribute).isInstancedBufferAttribute).toBe(true)
    // each instance where placeJunctions puts it
    const m = new THREE.Matrix4()
    for (let i = 0; i < 20; i++) {
      mesh.getMatrixAt(i, m)
      expect(m.elements).toEqual(junctionMatrix(placed.junctions[i], new THREE.Matrix4()).elements.map((x) => Math.fround(x)))
    }
    // follows the field's own visibility
    field!.visible = false
    plugin.update!(ctx, 1 / 60)
    expect(mesh.visible).toBe(false)
    field!.visible = true
    plugin.update!(ctx, 1 / 60)
    expect(mesh.visible).toBe(true)
    // a lower tier: a finer geometry swapped for a coarser one, the old freed
    const before = mesh.geometry
    let freedOld = false
    before.addEventListener('dispose', () => (freedOld = true))
    state.tier = 'low'
    for (let i = 0; i < 150; i++) plugin.update!(ctx, 1 / 60)
    expect(_now()!.tier).toBe('low')
    expect(mesh.geometry).not.toBe(before)
    expect(freedOld).toBe(true)
    expect(_now()!.triangles).toBe(built.low.triangles)
    // the match left: gone, everything freed
    let freed = 0
    mesh.geometry.addEventListener('dispose', () => freed++)
    ;(mesh.material as THREE.Material).addEventListener('dispose', () => freed++)
    state.mode = 'menu'
    state.phase = 'menu'
    plugin.onModeChange!(ctx, 'menu')
    expect(ours(scene).length).toBe(0)
    expect(freed).toBe(2)
    expect(_now()).toBeNull()
    // back again, then the mount's own end
    state.mode = 'trial'
    state.phase = 'play'
    plugin.update!(ctx, 1 / 60)
    expect(ours(scene).length).toBe(1)
    off()
    expect(ours(scene).length).toBe(0)
    expect(_now()).toBeNull()
  })

  it('is never there in Trial 2\'s Tide Meadow, even with its field up', () => {
    const { ctx, state, scene } = game('tide-meadow')
    expect(currentMap().meadow).toBe(true)
    const off = plugin.mount!(ctx) as () => void
    state.mode = 'trial2'
    for (const p of ['intro', 'play', 'ending']) {
      state.phase = p
      for (let i = 0; i < 60; i++) plugin.update!(ctx, 1 / 60)
      expect(ours(scene).length).toBe(0)
    }
    off()
  })

  it('waits for the field, and goes with it when the world is rebuilt', () => {
    const { ctx, state, scene } = game('drowned-field', { field: false })
    const off = plugin.mount!(ctx) as () => void
    state.mode = 'trial'
    state.phase = 'intro'
    for (let i = 0; i < 30; i++) plugin.update!(ctx, 1 / 60)
    expect(ours(scene).length).toBe(0)
    const field = new THREE.Group()
    field.name = 'trial-field'
    scene.add(field)
    for (let i = 0; i < 30; i++) plugin.update!(ctx, 1 / 60)
    const one = _now()!.mesh
    expect(one.parent).toBe(scene)
    // a new world: the old field goes, a new one comes
    scene.remove(field)
    plugin.update!(ctx, 1 / 60)
    expect(one.parent).toBeNull()
    const again = new THREE.Group()
    again.name = 'trial-field'
    scene.add(again)
    for (let i = 0; i < 30; i++) plugin.update!(ctx, 1 / 60)
    expect(_now()!.mesh).not.toBe(one)
    expect(ours(scene).length).toBe(1)
    off()
  })

  it('leaves the field as it was: the rope, its paper strips, the posts and what stands in the way', () => {
    // (the real field paints its pictures on a page; here its group holds the rope ring's own parts as trial-visuals
    // builds them, which is all the plugin could touch)
    const { ctx, state, scene, field } = game('drowned-field')
    const strips = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.01), new THREE.MeshStandardMaterial())
    strips.name = 'trial-dressing'
    const rope = new THREE.Mesh(ropeTubes[0], new THREE.MeshStandardMaterial())
    field!.add(strips, rope)
    const solids = [{ x: 0, z: 30, r: 0.4 }]
    field!.userData.solids = solids
    const snap = () => JSON.stringify({
      kids: field!.children.map((c) => c.name),
      strips: Array.from(strips.geometry.getAttribute('position').array),
      rope: Array.from(rope.geometry.getAttribute('position').array).slice(0, 60),
      at: [strips.matrixWorld.elements, rope.matrixWorld.elements],
      solids,
      scene: scene.children.length,
    })
    const before = snap()
    const off = plugin.mount!(ctx) as () => void
    state.mode = 'trial'
    state.phase = 'play'
    for (let i = 0; i < 30; i++) plugin.update!(ctx, 1 / 60)
    expect(_now()).not.toBeNull()
    expect(_now()!.mesh.parent).toBe(scene)
    // its one mesh added beside the field, nothing in it changed
    const after = JSON.parse(snap())
    const was = JSON.parse(before)
    expect(after.scene).toBe(was.scene + 1)
    after.scene = was.scene
    expect(after).toEqual(was)
    // nothing of it can be hit: the camera's and the fighters' rays pass it by
    const hits: THREE.Intersection[] = []
    _now()!.mesh.raycast(new THREE.Raycaster(new THREE.Vector3(placed.junctions[0].x, 5, placed.junctions[0].z), new THREE.Vector3(0, -1, 0)), hits)
    expect(hits.length).toBe(0)
    // the ring as it was: posts at 23.5 m, nothing of ours in the module that holds the fight's bounds
    expect(TRIAL.rope.r).toBe(23.5)
    for (const f of readdirSync(FOLDER)) expect(readFileSync(`${FOLDER}/${f}`, 'utf8')).not.toMatch(/duel\.ts|DUEL\.|solids|collider/i)
    off()
    expect(field!.children.length).toBe(2)
  })

  it('leaves next to nothing a tick', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const { ctx, state } = game('drowned-field')
    const off = plugin.mount!(ctx) as () => void
    state.mode = 'trial'
    state.phase = 'play'
    const run = (n: number): void => {
      for (let i = 0; i < n; i++) plugin.update!(ctx, 1 / 60)
    }
    run(3000)
    expect(_now()!.mesh.count).toBe(20)
    let least = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const was = process.memoryUsage().heapUsed
      run(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - was) / 400)
    }
    off()
    console.info(`${least.toFixed(0)} bytes a tick`)
    expect(least).toBeLessThan(200)
  })
})
