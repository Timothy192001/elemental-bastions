// Flame: the Obsidian Crucible Tower. A shaft of volcanic glass out of a skirt of basalt columns, eight iron claws
// holding a crucible that never cools, and what it spills falling to the moat.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  around, bend, block, chainAlong, chainLink, disc, edgeFade, finish, lathe, noise3, paint, ribbon, shade, sweep, type Geo, type P3,
} from './geo.ts'
import { at, type Builder, type Place } from './builder.ts'

const TAU = Math.PI * 2
const EIGHTH = TAU / 8
const on = (a: number, r: number, y: number): P3 => [Math.sin(a) * r, y, Math.cos(a) * r]

const PROFILE: readonly (readonly [number, number])[] = [[0, 11], [5, 9.9], [12, 8.3], [22, 6.9], [34, 6], [44, 5.5], [49, 5.4], [53, 5.9]]

/** The shaft's radius at its corners. */
function shaft(y: number): number {
  for (let i = 1; i < PROFILE.length; i++) {
    const [y0, r0] = PROFILE[i - 1], [y1, r1] = PROFILE[i]
    if (y <= y1) return r0 + ((r1 - r0) * Math.max(0, y - y0)) / (y1 - y0)
  }
  return PROFILE[PROFILE.length - 1][1]
}
/** From the middle to the flat of a face. */
const face = (y: number): number => shaft(y) * Math.cos(EIGHTH / 2)

function glassShaft(b: Builder, seed: number): Geo {
  const rows = b.pick(40, 26)
  const pts = Array.from({ length: rows + 1 }, (_, i) => [shaft((i / rows) * 53), (i / rows) * 53] as const)
  const per = b.pick(6, 4)
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 8 * per, EIGHTH / 2)
  bend(g, (v) => {
    const a = Math.atan2(v.x, v.z)
    const k = ((((a + EIGHTH / 2) % EIGHTH) + EIGHTH) % EIGHTH) - EIGHTH / 2
    // Eight flats...
    let r = (Math.hypot(v.x, v.z) * Math.cos(EIGHTH / 2)) / Math.cos(k)
    // ...struck like flint: shallow shells, deepest along the corners.
    const edge = Math.abs(k) / (EIGHTH / 2)
    const n = noise3(v.x * 0.42 + seed, v.y * 0.2, v.z * 0.42 - seed)
    r -= (0.16 + 0.42 * edge * edge) * Math.abs(n) * (v.y > 2 && v.y < 52 ? 1 : 0.2) + 0.12 * Math.abs(noise3(v.x * 1.3, v.y * 0.7 + seed, v.z * 1.3))
    v.set(Math.sin(a) * r, v.y, Math.cos(a) * r)
  })
  return finish(g, { crease: 0.12 })
}

export function buildFlame(b: Builder): void {
  const full = b.level === 5
  const { rnd } = b
  const seed = rnd() * 40

  // The moat and its curb.
  b.add('ashlar', lathe([[18.9, 0], [18.9, 0.5], [18.5, 0.62], [18.5, 1.25], [18.3, 1.4], [17.3, 1.4], [17.1, 1.25], [17.1, 0]], { sides: 8, turn: EIGHTH / 2, crease: 0.3 }))
  b.many('metal', block(0.9, 1.5, 2.2, 0.16), around(8, (a): Place => ({ x: Math.sin(a) * 18, y: 0.85, z: Math.cos(a) * 18, ry: a }), EIGHTH / 2))
  b.many('metal', block(0.3, 0.3, 0.24, 0.08), around(64, (a): Place | null => {
    const k = ((((a % EIGHTH) + EIGHTH) % EIGHTH) + 0) - EIGHTH / 2
    const r = (18.52 * Math.cos(EIGHTH / 2)) / Math.cos(((a + EIGHTH / 2) % EIGHTH) - EIGHTH / 2)
    return Math.abs(k) < 0.08 ? null : { x: Math.sin(a) * r, y: 0.95, z: Math.cos(a) * r, ry: Math.round(a / EIGHTH) * EIGHTH, rz: Math.PI / 4 }
  }).filter((p): p is Place => p !== null), { fine: true, noShadow: true })
  b.add('lava', disc(17.6, 0.72, 0, 48))

  // Basalt columns round the foot, sunk to their height so their grain keeps its size.
  const hex = lathe([[1, -10], [1, -0.12], [0.9, 0], [0.001, 0.03]], { sides: 6, crease: 0.3 })
  const columns: Place[] = []
  const step = 1.72
  for (let i = -11; i <= 11; i++) for (let k = -12; k <= 12; k++) {
    const x = (i + (k % 2 ? 0.5 : 0)) * step * 1.0, z = k * step * 0.866
    const r = Math.hypot(x, z)
    if (r < 8.2 || r > 16.2) continue
    const a = Math.atan2(x, z)
    // Four channels stay open for what runs down.
    const quarter = Math.round(a / (Math.PI / 2)) * (Math.PI / 2)
    if (Math.abs(Math.sin(a - quarter)) * r < 2.1 && r > 9) continue
    const t = (r - 8.2) / 8
    const y = 1 + 9.5 * Math.pow(1 - t, 1.5) * (0.75 + 0.5 * noise3(x * 0.35 + seed, 0, z * 0.35)) + b.span(-0.5, 0.7)
    if (r > 14.4 && rnd() < 0.4) continue
    columns.push({ x, y: Math.max(0.9, y), z, ry: Math.PI / 6 + b.span(-0.05, 0.05), rx: b.span(-0.03, 0.03), rz: b.span(-0.03, 0.03) })
  }
  b.many('rock', hex, columns, { tone: 0.4 })

  // The shaft.
  b.add('dark', glassShaft(b, seed))
  const eight = { sides: 8, turn: EIGHTH / 2, crease: 0.3 }
  const hoop = (y: number, h: number): void => {
    const lo = shaft(y - h) + 0.12, hi = shaft(y + h) + 0.12
    b.add('metal', lathe([[lo - 0.3, y - h], [lo + 0.26, y - h], [lo + 0.4, y - h + 0.14], [hi + 0.4, y + h - 0.14], [hi + 0.26, y + h], [hi - 0.3, y + h]], eight))
    const spots: Place[] = []
    for (let f = 0; f < 8; f++) for (let k = -3; k <= 3; k++) {
      const a = f * EIGHTH, r = (face(y) + 0.52) , w = shaft(y) * Math.sin(EIGHTH / 2) * 0.27 * k
      spots.push({ x: Math.sin(a) * r + Math.cos(a) * w, y, z: Math.cos(a) * r - Math.sin(a) * w, ry: a, rx: 0.06 })
    }
    b.many('trim', lathe([[0.17, 0], [0.15, 0.09], [0.08, 0.15], [0.001, 0.17]], { sides: 8 }).rotateX(Math.PI / 2), spots, { fine: true, noShadow: true })
  }
  hoop(14, 0.62)
  hoop(26, 0.5)
  hoop(38, 0.5)
  hoop(48.6, 0.75)

  // Slits of furnace light in iron frames, on the faces nothing runs down.
  const sills: Place[] = [], jambs: Place[] = [], light: Place[] = [], caps: Place[] = []
  for (let f = 0; f < 8; f++) for (const y of f % 2 ? [34.2] : [20, 32, 43]) {
    const a = f * EIGHTH
    const r = face(y) + 0.05
    const tilt = Math.atan2(shaft(y + 3) - shaft(y - 3), 6)
    const put = (list: Place[], w: number, dy: number, out: number): void => {
      list.push({ x: Math.sin(a) * (r + out) + Math.cos(a) * w, y: y + dy, z: Math.cos(a) * (r + out) - Math.sin(a) * w, ry: a, rx: tilt })
    }
    put(light, 0, 0, -0.02)
    put(jambs, -0.62, 0, 0.1)
    put(jambs, 0.62, 0, 0.1)
    put(sills, 0, -2.25, 0.16)
    put(caps, 0, 2.3, 0.14)
  }
  b.many('glow', shade(block(0.9, 4.2, 0.2, 0.04), (_x, y) => 0.75 + 0.18 * (2.1 - y) * 0.6), light, {})
  b.many('metal', block(0.34, 4.6, 0.62, 0.1), jambs, {})
  b.many('metal', block(1.9, 0.4, 0.9, 0.12), sills, {})
  b.many('metal', block(1.1, 1.1, 0.7, 0.14), caps.map((p) => ({ ...p, rz: Math.PI / 4 })), {})

  // Eight claws from the ground to round the crucible.
  const tip = full ? 83.7 : 72.7
  for (let i = 0; i < 8; i++) {
    const a = i * EIGHTH + EIGHTH / 2
    const pts: P3[] = [
      on(a, 14.6, 0.3), on(a, 12.6, 5), on(a, shaft(12) + 0.75, 12.5), ...[22, 34, 44].map((y) => on(a, shaft(y) + 0.42, y)),
      on(a, 6.5, 49.5), on(a, 8.9, 54), on(a, 10.35, 60), on(a, 10.6, 66), on(a, full ? 9.6 : 9.4, full ? 73 : 69), on(a, full ? 7 : 8.1, tip),
    ]
    b.add('metal', sweep(pts, (t) => 0.62 * (1 - 0.35 * t) * (t > 0.86 ? Math.max(0.06, (1 - t) / 0.14) : 1), { steps: b.pick(56, 34), sides: 6, wide: 0.72, up: [Math.cos(a), 0, -Math.sin(a)] }))
    // A collar where each claw leaves the shaft, and a spur on its back.
    b.add('trim', lathe([[0.8, -0.35], [0.95, -0.2], [0.95, 0.2], [0.8, 0.35]], { sides: 10, crease: 0.4 }), { ...spot(on(a, 6.85, 50.2)), rx: 0.55, ry: a })
    b.add('metal', sweep([on(a, 10.3, 59.5), on(a, 11.7, 60.6), on(a, 12.3, 63)], (t) => 0.4 * (1 - t) + 0.02, { steps: 6, sides: 5 }))
    b.add('glow', shade(sweep([on(a, 9.85, 58.5), on(a, 10.12, 64), on(a, 10, 68)], (t) => 0.13 * Math.sin(Math.PI * (0.05 + 0.9 * t)), { steps: 10, sides: 4 }), () => 1.1), undefined, { fine: true })
  }

  // The crucible.
  b.add('metal', shade(lathe([
    [3.4, 50.5], [4.6, 51.2], [5, 52.6], [6.4, 53.6], [7.9, 56], [8.8, 59.4], [9.1, 63], [9.5, 63.3], [9.65, 63.9], [9.65, 64.7], [9.45, 65], [8.9, 65.1], [8.6, 64.8], [8.5, 62.5],
  ], { sides: 48, crease: 0.4 }), (_x, y) => (y < 54 ? 0.8 : 1)))
  for (const [y, r] of [[56.4, 8.05], [60.6, 9.02]] as const) b.add('trim', lathe([[r, y - 0.36], [r + 0.24, y - 0.28], [r + 0.24, y + 0.28], [r, y + 0.4]], { sides: 48, crease: 0.4 }))
  b.many('trim', block(0.42, 0.42, 0.3, 0.13), around(40, (a): Place => ({ x: Math.sin(a) * 9.68, y: 64.3, z: Math.cos(a) * 9.68, ry: a, rz: Math.PI / 4 })), { fine: true, noShadow: true })
  const melt = disc(8.62, 64.35, 0, 40)
  paint(melt, 0xffffff, 0.78)
  b.add('lava', melt)

  // What it spills.
  const streams = full ? 4 : 2
  for (let i = 0; i < streams; i++) {
    const a = (i * TAU) / streams
    const [sx, , sz] = on(a, 9.9, 0)
    b.add('metal', block(2.3, 0.35, 2, 0.1), { x: sx, y: 63.75, z: sz, ry: a })
    for (const s of [-1, 1]) b.add('metal', block(0.34, 1, 2, 0.1), { x: sx + Math.cos(a) * 1.05 * s, y: 64.15, z: sz - Math.sin(a) * 1.05 * s, ry: a })
    const rows = Array.from({ length: 27 }, (_, k) => {
      const t = k / 26
      // Over the lip, down through the air, then along the channel to the moat.
      const y = t < 0.08 ? 64.25 - t * 3 : t < 0.8 ? 64 - 54 * Math.pow((t - 0.08) / 0.72, 1.25) : 10 - 9.2 * ((t - 0.8) / 0.2)
      const r = t < 0.08 ? 9.2 + (t / 0.08) * 1.75 : t < 0.8 ? 10.95 + 0.25 * t : 11.2 + 5.2 * ((t - 0.8) / 0.2)
      return { p: on(a, r, y), side: [Math.cos(a), 0, -Math.sin(a)] as const, half: (1.05 - 0.2 * Math.min(1, t * 1.6) + (t > 0.8 ? (t - 0.8) * 4 : 0)) * (1 + 0.16 * noise3(k * 0.7, a * 9, seed)) }
    })
    const g = edgeFade(ribbon(rows, 6), 1.3)
    paintAll(g, 1.02)
    b.add('lavafall', g)
    // A second, crossing sheet gives the fall a body from the side.
    const cross = edgeFade(ribbon(rows.slice(3, 23).map((q) => ({ ...q, side: [Math.sin(a), 0, Math.cos(a)] as const, half: q.half * 0.55 })), 4), 0.7)
    paintAll(cross, 0.95)
    b.add('lavafall', cross)
    b.add('rock', shade(block(3.8, 1.2, 9, 0.4), () => 0.7), { ...spot(on(a, 12.1, 5.4)), rx: 1.08, ry: a })
    b.light(...on(a, 13, 6), 0xff7a2a, 16)
  }

  // Lanterns on chains, hung from the origin so they can swing; long banners under them.
  const hook = 41.7
  const iron = mergeGeometries([
    ...chainAlong([0, 0, 0], [0, 36.2 - hook, 0], 0.5).map((m) => chainLink(0.5).applyMatrix4(m)),
    ...around(4, (v) => sweep([[0, 36.3 - hook, 0], [Math.sin(v) * 1.25, 35.4 - hook, Math.cos(v) * 1.25], [Math.sin(v) * 1.3, 34.4 - hook, Math.cos(v) * 1.3]], () => 0.09, { steps: 6, sides: 5 })),
    lathe([[0.1, -0.9], [0.5, -0.8], [0.95, -0.35], [1.1, 0.1], [1.2, 0.16], [1.2, 0.3], [1.05, 0.32], [0.9, 0.05], [0.02, -0.1]], { sides: 16, crease: 0.5 }).applyMatrix4(at({ y: 34.2 - hook, s: 1.15 })),
  ], false)
  const coals = paint(disc(0.95, 0.06, 0, 16), 0xffffff, 0.8).applyMatrix4(at({ y: 34.2 - hook, s: 1.15 }))
  const hooks = around(4, (a): Place => ({ ...spot(on(a, 12, hook)), ry: a }), EIGHTH)
  const lanterns = [b.many('metal', iron, hooks), b.many('lava', coals, hooks)]
  b.movers.push((t) => {
    hooks.forEach((p, i) => {
      const m = at({ ...p, rx: 0.03 * Math.sin(t * 1.15 + i * 1.9), rz: 0.022 * Math.sin(t * 0.93 + i * 2.7) })
      for (const l of lanterns) l?.setMatrixAt(i, m)
    })
    for (const l of lanterns) if (l) l.instanceMatrix.needsUpdate = true
  })
  for (let i = 0; i < 4; i++) {
    const a = EIGHTH + i * (TAU / 4)
    b.add('metal', sweep([on(a, 5, 41.5), on(a, 8.5, 44.4), on(a, 11.4, 43.2), on(a, 12, 41.6)], (t) => 0.32 - 0.14 * t, { steps: 14, sides: 6 }))
    b.add('metal', sweep([on(a, 5.2, 36.6), on(a, 7, 39.2), on(a, 9.4, 43.8)], () => 0.17, { steps: 8, sides: 6 }))
    const hang = on(a, 12, 34.2)
    b.light(hang[0], 35.4, hang[2], 0xff8a34, 14)

    const y0 = 30.2, y1 = 16.4
    const out = (y: number): number => face(y) + 0.95
    b.add('trim', block(3.6, 0.24, 0.24, 0.07), { ...spot(on(a, out(y0), y0 + 0.1)), ry: a })
    for (const s of [-1.4, 1.4]) b.add('metal', block(0.2, 0.2, 1.4, 0.05), { x: Math.sin(a) * (out(y0) - 0.5) + Math.cos(a) * s, y: y0 + 0.1, z: Math.cos(a) * (out(y0) - 0.5) - Math.sin(a) * s, ry: a })
    b.add('cloth', banner(a, y0, y1, out, 1.5), undefined, { noShadow: true })
  }

  // The fire itself.
  const k = full ? 1 : 0.72
  b.puffs({ count: 90, ring: [0, 7], y: 65, tall: 1, rise: 13 * k, life: 1.7, size: [3.4 * k, 1.1], out: -2.2, stretch: 1.7, colors: [0xffa030, 0xff5a10, 0x8a1604], bright: 1.5, alpha: 0.5, own: true, look: 1, drift: 1 })
  b.puffs({ count: 26, ring: [0, 4.5], y: 65, rise: 5, life: 2.4, size: [4.5 * k, 3], stretch: 1.1, colors: [0xffc060, 0xff7a20, 0xa02a06], bright: 0.8, alpha: 0.14, add: true, look: 1 })
  b.puffs({ count: 40, ring: [0, 5], y: 74, tall: 2, rise: 34, life: 11, size: [4, 13], out: 3, wander: 2, colors: [0x2b2322, 0x3a3331, 0x4d4745], alpha: 0.34, look: 0, drift: 17 })
  b.puffs({ count: 170, ring: [0, 9], y: 65, tall: 3, rise: 30, life: 5.5, size: [0.16, 0.05], out: 4, wander: 3, turn: 0.2, colors: [0xffd27a, 0xff7a22, 0xa02408], bright: 1.5, alpha: 0.9, add: true, look: 2, drift: 9 }, { fine: true })
  b.puffs({ count: 110, ring: [9, 17], y: 0.9, rise: 9, life: 4.5, size: [0.12, 0.04], wander: 1.4, colors: [0xffc060, 0xff6a1a, 0x8a1c06], bright: 1.4, alpha: 0.85, add: true, look: 2, drift: 2 }, { fine: true })
  b.puffs({ count: 22, ring: [10, 17], y: 1.4, rise: 5, life: 6, size: [2, 4.6], colors: [0x5a3428, 0x463633, 0x3b3331], alpha: 0.2, look: 0, drift: 3 })
  b.puffs({
    count: 64, spots: around(4, (_a, i) => { const p = on(EIGHTH + i * (TAU / 4), 12, 34.4); return [p[0], p[1], p[2], 0.55] as const }),
    y: 0, rise: 2.4, life: 0.95, size: [0.8, 0.25], stretch: 1.6, colors: [0xffb040, 0xff6a14, 0x9a1c04], bright: 1.6, alpha: 0.6, own: true, look: 1,
  }, { fine: true })
  b.light(0, 68, 0, 0xff7a2a, 45)

  b.round(0, 0, 18.9, 12, 8)
}

const spot = ([x, y, z]: P3): Place => ({ x, y, z })

function paintAll(g: Geo, k: number): void {
  const c = g.getAttribute('color')
  for (let i = 0; i < c.count; i++) c.setX(i, (0.12 + 0.66 * c.getX(i)) * k)
}

/** A long red banner with gilt borders and a flame worked in the middle. */
function banner(a: number, y0: number, y1: number, out: (y: number) => number, half: number): Geo {
  const n = 26
  const rows = Array.from({ length: n + 1 }, (_, i) => {
    const y = y0 + ((y1 - y0) * i) / n
    return { p: on(a, out(y), y), side: [Math.cos(a), 0, -Math.sin(a)] as const, half }
  })
  const g = ribbon(rows, 16)
  const uv = g.getAttribute('uv')
  const c = g.getAttribute('color')
  const p = g.getAttribute('position')
  const red = new THREE.Color(0x8e1512), gold = new THREE.Color(0xc98a30), dark = new THREE.Color(0x2a0a0a)
  const len = uv.getY(uv.count - 2)
  for (let i = 0; i < uv.count; i += 3) {
    const u = (uv.getX(i) + uv.getX(i + 1) + uv.getX(i + 2)) / 3, v = (uv.getY(i) + uv.getY(i + 1) + uv.getY(i + 2)) / 3
    const edge = Math.abs(u) / half
    // A flame: three tongues over a bowl.
    const h = 5.6 - v
    const tongue = (x: number, tall: number, w: number): boolean => h > -1 && h < tall && Math.abs(u - x - 0.18 * Math.sin(h * 2)) < w * (1 - (h + 1) / (tall + 1))
    const worked = tongue(0, 2.8, 0.7) || tongue(-0.62, 1.4, 0.36) || tongue(0.62, 1.2, 0.36) || (h < -1.25 && h > -1.7 && Math.abs(u) < 0.95)
    const col = edge > 0.84 ? gold : edge > 0.72 ? dark : worked ? gold : red
    for (let k = i; k < i + 3; k++) c.setXYZ(k, col.r, col.g, col.b)
  }
  // Swallow-tailed at the foot.
  for (let i = 0; i < p.count; i++) if (uv.getY(i) > len - 0.05) p.setY(i, p.getY(i) + 1.7 * (1 - Math.abs(uv.getX(i)) / half))
  return g
}

