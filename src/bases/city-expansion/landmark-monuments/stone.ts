// Stone: the Colossal Monolith Arch. Two cyclopean piers and one ring of voussoirs, raw monoliths standing on top, and
// the heart of the quarry hung in the opening. One walks through it along z.
import * as THREE from 'three'
import {
  Faces, around, block, boulder, chainAlong, chainLink, crystal, disc, finish, lathe, monolith, paint, shade, type Geo, type P3,
} from './geo.ts'
import { at, type Builder, type Place } from './builder.ts'

const SPRING = 27
const OPEN = 8
const TOP = 43

/** The pier's middle and half sizes at a height. */
function pier(y: number): { x: number; w: number; d: number } {
  const t = Math.min(1, y / SPRING)
  return { x: 13.4 - 0.8 * t, w: 5.3 - 0.7 * t, d: 5.5 - 0.7 * t }
}

/** One wedge of the arch, its middle at angle `a` from straight up. */
function voussoir(a: number, half: number, r0: number, r1: number, d: number): Geo {
  const f = new Faces()
  const c = 0.09
  const P = (t: number, r: number, z: number): P3 => [Math.sin(a + t) * r, SPRING + Math.cos(a + t) * r, z]
  const w = half - 0.006
  const e = c / r1
  // Front and back a little smaller than the body: the joints read as cut edges.
  const F = [P(-w + e, r0 + c, d), P(w - e, r0 + c, d), P(w - e, r1 - c, d), P(-w + e, r1 - c, d)]
  const B = F.map(([x, y]): P3 => [x, y, -d])
  const M = [P(-w, r0, d - c), P(w, r0, d - c), P(w, r1, d - c), P(-w, r1, d - c)]
  const N = M.map(([x, y]): P3 => [x, y, -d + c])
  f.quad(F[3], F[2], F[1], F[0])
  f.quad(B[0], B[1], B[2], B[3])
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    f.quad(M[j], M[i], F[i], F[j])
    f.quad(N[j], N[i], M[i], M[j])
    f.quad(B[j], B[i], N[i], N[j])
  }
  return finish(flip(f.geometry()), { crease: 0 })
}

function flip(g: Geo): Geo {
  const p = g.getAttribute('position')
  const v = new THREE.Vector3(), w = new THREE.Vector3()
  for (let i = 0; i < p.count; i += 3) {
    v.fromBufferAttribute(p, i + 1)
    w.fromBufferAttribute(p, i + 2)
    p.setXYZ(i + 1, w.x, w.y, w.z)
    p.setXYZ(i + 2, v.x, v.y, v.z)
  }
  return g
}

/** A hanging clump of ivy. */
function ivy(b: Builder, length: number): Geo {
  const f = new Faces()
  const n = Math.round(length * 11)
  for (let i = 0; i < n; i++) {
    const t = i / n
    const x = b.span(-0.55, 0.55) * (1 - t * 0.75), y = -t * length, z = b.span(0.03, 0.32) * (1 - t * 0.5)
    const s = b.span(0.13, 0.24), r = b.span(-0.9, 0.9), c = Math.cos(r) * s, q = Math.sin(r) * s
    const tip: P3 = [x + q, y - c, z + 0.09], l: P3 = [x - c * 0.8, y - q * 0.4, z], e: P3 = [x + c * 0.8, y + q * 0.4, z + 0.02], up: P3 = [x - q * 0.4, y + c * 0.4, z + 0.05]
    f.quad(up, l, tip, e)
  }
  const g = finish(f.geometry(), { crease: 0 })
  const col = g.getAttribute('color')
  for (let i = 0; i < col.count; i += 6) {
    const k = b.span(0.6, 1.25)
    for (let j = i; j < i + 6; j++) col.setXYZ(j, 0.075 * k, 0.125 * k, 0.03 * k)
  }
  return g
}

export function buildStone(b: Builder): void {
  const full = b.level === 5
  const { rnd } = b

  // The court.
  b.add('pave', disc(20.4, 0.14, 0, 56))
  b.add('ashlar', lathe([[20.5, 0], [20.5, 0.16], [20.3, 0.22], [19.5, 0.22], [19.4, 0.1]], { sides: 56, crease: 0.3 }), undefined, { noShadow: true })
  for (const s of [-1, 1]) b.add('ashlar', block(0.7, 0.2, 36, 0.06), { x: s * 6.6, y: 0.14 }, { noShadow: true })

  // Piers: a solid core, faced with great blocks, course on course.
  const unit = { w: 3.5, h: 2.3, d: 1.7 }
  const facing: Place[] = []
  const rough: Place[] = []
  const rows = 11
  for (const s of [-1, 1]) {
    const f = new Faces()
    const lo = pier(0), hi = pier(SPRING)
    const c = (o: typeof lo, x: number, z: number, y: number): P3 => [s * o.x + x * (o.w - 0.5), y, z * (o.d - 0.5)]
    const ring = [[1, 1], [1, -1], [-1, -1], [-1, 1]]
    ring.forEach(([x, z], i) => {
      const [u, w] = ring[(i + 1) % 4]
      f.quad(c(lo, x, z, 0), c(lo, u, w, 0), c(hi, u, w, SPRING + 1), c(hi, x, z, SPRING + 1))
    })
    b.add('wall', shade(finish(f.geometry(), { crease: 0 }), () => 0.42))
    b.add('ashlar', block(12.6, 1.5, 13, 0.3), { x: s * 13.4, y: 0.7 })
    for (let row = 0; row < rows; row++) {
      const y = 1.35 + (row + 0.5) * ((SPRING - 1.6) / rows)
      const o = pier(y)
      const h = (SPRING - 1.6) / rows / unit.h - 0.012
      const off = row % 2
      const list = row < 4 ? rough : facing
      // Along each face: three blocks, the corners bonded by turns.
      for (const face of [0, 1, 2, 3]) {
        const along = face % 2 ? o.d : o.w
        const out = face % 2 ? o.w : o.d
        const long = along - ((face + off) % 2 ? 0 : unit.d * 0.86)
        const cut = [0, 0.3 + rnd() * 0.08, 0.63 + rnd() * 0.08, 1]
        for (let k = 0; k < 3; k++) {
          const mid = (cut[k] + cut[k + 1]) - 1
          const w = ((cut[k + 1] - cut[k]) * 2 * long) / unit.w - 0.012
          const push = out - unit.d / 2 + b.span(-0.06, 0.09)
          const a = (face * Math.PI) / 2
          list.push({
            x: s * o.x + Math.sin(a) * push + Math.cos(a) * mid * long, y, z: Math.cos(a) * push - Math.sin(a) * mid * long,
            ry: a, s: [w, h, 1],
          })
        }
      }
    }
    b.add('ashlar', block(10.3, 0.7, 10.6, 0.2), { x: s * pier(SPRING).x, y: SPRING - 0.1 })
    b.add('ashlar', block(11, 0.75, 11.2, 0.26), { x: s * pier(SPRING).x, y: SPRING + 0.55 })
  }
  b.many('ashlar', monolithBlock(unit, 3), rough, { tone: 0.32 })
  b.many('ashlar', block(unit.w, unit.h, unit.d, 0.13), facing, { tone: 0.3 })

  // The mass over the arch, its opening cut out.
  const mass = new THREE.Shape()
  mass.moveTo(-16.6, SPRING + 0.6)
  mass.lineTo(-OPEN - 0.6, SPRING + 0.6)
  mass.absarc(0, SPRING + 0.6, OPEN + 0.6, Math.PI, 0, true)
  mass.lineTo(16.6, SPRING + 0.6)
  mass.lineTo(16.1, TOP)
  mass.lineTo(-16.1, TOP)
  mass.closePath()
  const body = new THREE.ExtrudeGeometry(mass, { depth: 9.4, bevelEnabled: false, curveSegments: 28 })
  body.translate(0, 0, -4.7)
  b.add('wall', finish(body, { crease: 0.4 }))
  const stones = 17
  for (let i = 0; i < stones; i++) {
    const a = (i - (stones - 1) / 2) * (Math.PI / stones)
    const key = i === (stones - 1) / 2
    b.add('ashlar', paint(voussoir(a, Math.PI / stones / 2, key ? OPEN - 0.55 : OPEN, key ? 12.6 : 10.9 + (i % 2 ? 0 : 0.35), key ? 5.75 : 5.3), 0xffffff, b.span(0.86, 1.1)))
  }
  // Great blocks in the spandrels, clear of the ring.
  const spandrel: Place[] = []
  for (let row = 0; row < 4; row++) for (const z of [-1, 1]) for (let k = -5; k < 5; k++) {
    const y = SPRING + 2.15 + row * 2.3
    const x = (k + 0.5 + (row % 2 ? 0.25 : -0.2)) * 3.52
    if (Math.abs(x) > 14.9) continue
    const nearX = Math.max(0, Math.abs(x) - 1.75), nearY = y - 1.15 - SPRING
    if (Math.hypot(nearX, nearY) < 11.35) continue
    spandrel.push({ x, y, z: z * (4.35 + rnd() * 0.12), ry: z < 0 ? Math.PI : 0, s: [0.99, 0.985, 1] })
  }
  for (const s of [-1, 1]) for (let row = 0; row < 4; row++) for (let k = -1; k <= 1; k++) {
    spandrel.push({ x: s * (16 - row * 0.06), y: SPRING + 2.15 + row * 2.3, z: k * 3.2 + (row % 2 ? 0.25 : -0.25), ry: (s * Math.PI) / 2, s: [0.9, 0.985, 1] })
  }
  b.many('ashlar', block(unit.w, unit.h, unit.d, 0.13), spandrel, { tone: 0.3 })

  // String course, a fret in relief with light behind it, and the great cornice.
  const band = (y: number, h: number, w: number, d: number, bevel: number): void => b.add('ashlar', block(w, h, d, bevel), { y })
  band(37.6, 0.8, 34, 11.2, 0.22)
  band(TOP - 1.2, 0.7, 34.2, 11.4, 0.18)
  band(TOP - 0.3, 1.2, 36.2, 13.2, 0.4)
  band(TOP + 0.55, 0.7, 34.4, 11.6, 0.2)
  const fret: Place[] = []
  const bars: Place[] = []
  const lit: Place[] = []
  for (const z of [-1, 1]) {
    const ry = z < 0 ? Math.PI : 0
    for (let k = -6; k <= 6; k++) {
      if (Math.abs(k) < 2) continue
      const x = k * 2.45
      const zz = z * 4.82
      // A squared spiral of five bars.
      fret.push({ x: x - 0.95 * z, y: 39.6, z: zz, ry }, { x: x + 0.62 * z, y: 39.35, z: zz, ry, s: [1, 0.78, 1] }, { x: x - 0.32 * z, y: 39.65, z: zz, ry, s: [1, 0.42, 1] })
      bars.push({ x: x - 0.16 * z, y: 40.85, z: zz, ry, s: [1.95, 1, 1] }, { x: x + 0.14 * z, y: 38.4, z: zz, ry, s: [1.2, 1, 1] })
      lit.push({ x: x + 0.1 * z, y: 39.5, z: z * 4.74, ry })
    }
  }
  b.many('ashlar', block(0.34, 2.8, 0.5, 0.07), fret, { fine: true, tone: 0.12 })
  b.many('ashlar', block(1, 0.34, 0.5, 0.07), bars, { fine: true, tone: 0.12 })
  b.many('glow', shade(block(0.12, 1.5, 0.1, 0.02), () => 0.8), lit, { fine: true })
  b.many('ashlar', block(0.8, 0.75, 1, 0.1), [-1, 1].flatMap((z) => Array.from({ length: 21 }, (_, i): Place => ({ x: (i - 10) * 1.62, y: TOP - 1.05, z: z * 5.95 }))), { fine: true, tone: 0.18 })

  // The seal over the keystone: a bronze ring, three peaks of light.
  for (const z of [-1, 1]) {
    const turn = at({ y: 39.9, z: z * 5, rx: Math.PI / 2, ry: z < 0 ? Math.PI : 0 })
    b.add('ashlar', lathe([[0.01, 0.9], [2.7, 0.9]].reverse() as [number, number][], { sides: 40 }), turn.clone())
    b.add('ashlar', lathe([[3.3, 0], [3.3, 0.7], [3.1, 1.05], [2.7, 1.05], [2.6, 0.8]], { sides: 40, crease: 0.4 }), turn.clone())
    b.add('metal', lathe([[2.72, 0.85], [2.72, 1.2], [2.5, 1.3], [2.3, 1.2], [2.3, 0.85]], { sides: 40, crease: 0.4 }), turn.clone())
    for (const [x, h] of [[-1.25, 1.35], [0, 2.7], [1.25, 1.1]] as const) for (const s of [-1, 1]) {
      const m = at({ x: (x + s * h * 0.21) * z, y: 39 + h / 2, z: z * 6, rz: s * 0.4 * z })
      b.add('glow', shade(block(0.2, h * 1.02, 0.14, 0.03), () => 1.1), m)
    }
  }

  // Raw slabs leaned on the piers, each with a dressed tablet of old signs.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const h = b.span(19, 23.5)
    const x = sx * (13.5 + b.span(-0.4, 0.4))
    b.add('rock', monolith(7, h, 3, { seed: rnd() * 90, taper: 0.3, rough: 0.6, peak: 2.4, detail: b.pick(1.5, 1) }), { x, z: sz * 6.9, rx: -sz * 0.05, ry: b.span(-0.06, 0.06) })
    const tilt = at({ x, y: 0, z: sz * 8.4, rx: -sz * 0.07, ry: sz < 0 ? Math.PI : 0 })
    if (sz < 0) tilt.copy(at({ x, z: sz * 8.4, rx: 0.07 * 1 })).multiply(at({ ry: Math.PI }))
    b.add('ashlar', shade(block(2.7, 11.4, 1.1, 0.16), () => 0.86), at({ y: 7.6, z: 0 }).premultiply(tilt))
    for (let k = 0; k < 8; k++) {
      const y = 3.2 + k * 1.24
      const kind = Math.floor(rnd() * 4)
      const bar = (px: number, py: number, w: number, hh: number, rz = 0): void =>
        b.add('glow', shade(block(w, hh, 0.12, 0.03), () => 0.75), at({ x: px, y: y + py, z: 0.56, rz }).premultiply(tilt), { fine: true })
      if (kind === 0) { bar(0, 0.22, 1.3, 0.13); bar(-0.3, -0.16, 0.13, 0.62); bar(0.4, -0.16, 0.13, 0.62) }
      else if (kind === 1) { bar(-0.3, 0, 0.13, 0.95, -0.5); bar(0.3, 0, 0.13, 0.95, 0.5); bar(0, -0.42, 1.1, 0.13) }
      else if (kind === 2) { bar(0, 0.34, 0.9, 0.13); bar(0, -0.34, 0.9, 0.13); bar(0, 0, 0.13, 0.6) }
      else { bar(-0.42, 0, 0.13, 0.85); bar(0.1, 0.16, 0.9, 0.13); bar(0.42, -0.2, 0.13, 0.5) }
    }
    b.solids.push({ kind: 'box', minX: x - 3.6, maxX: x + 3.6, minZ: Math.min(sz * 5, sz * 9.1), maxZ: Math.max(sz * 5, sz * 9.1), height: h })
  }

  // The crown.
  const crown: readonly (readonly [number, number, number, number, number, number])[] = full
    ? [[0, 9.6, 26, 7.4, 0, 0], [-8.6, 7.6, 17.4, 6.6, 0.05, 0.25], [8.3, 7.2, 14.2, 6.4, -0.07, -0.2], [-14, 4.6, 8, 5, 0.1, 0.4], [13.7, 5, 6.6, 5.2, -0.08, 0.1]]
    : [[0, 8, 3.4, 6.6, 0, 0], [-9, 7, 2.6, 6, 0, 0.1], [9, 7, 2.2, 6, 0, -0.1]]
  for (const [x, w, h, d, rz, ry] of crown) {
    b.add('rock', monolith(w, h, d, { seed: rnd() * 90, taper: 0.42, rough: full ? 0.95 : 0.4, peak: full ? 3 : 0.3, detail: b.pick(1.35, 0.9) }), { x, y: TOP + 0.75, rz, ry })
  }

  // The heart stone, hung in the opening.
  const heartY = full ? 20 : 21
  const size = full ? 2.5 : 1.8
  const links: THREE.Matrix4[] = []
  for (const a of around(4, (v) => v, Math.PI / 4)) links.push(...chainAlong([Math.sin(a) * 2.6, SPRING + 7.8, Math.cos(a) * 3.4], [Math.sin(a) * 1.9, heartY + 3.7, Math.cos(a) * 1.9], 0.62))
  b.many('metal', chainLink(0.62), links)
  b.add('metal', lathe([[1.9, -0.22], [2.25, -0.2], [2.25, 0.2], [1.9, 0.22], [1.75, 0], [1.9, -0.22]], { sides: 32, crease: 0.4 }), { y: heartY + 3.55 })
  const heart = b.moving([
    ['rock', boulder(size, rnd() * 50, b.pick(4, 3), 1.12)],
    // Green crystal grown out through it.
    ...around(9, (a, i) => ['glass', crystal(b.span(0.34, 0.55), size + b.span(1, 1.7), rnd, 3).applyMatrix4(at({ rx: b.span(0.35, 2.7), ry: a + (i % 2) * 0.4 }))] as const),
  ], { y: heartY })
  const orbit = (r: number, studs: number): THREE.Group => b.moving([
    ['metal', lathe([[r, -0.26], [r + 0.2, -0.22], [r + 0.2, 0.22], [r, 0.26], [r - 0.1, 0], [r, -0.26]], { sides: 48, crease: 0.4 })],
    ...around(studs, (a) => ['trim', block(0.36, 0.72, 0.3, 0.1).applyMatrix4(at({ x: Math.sin(a) * (r + 0.2), z: Math.cos(a) * (r + 0.2), ry: a }))] as const),
    ...around(studs * 2, (a) => ['glow', block(0.26, 0.1, 0.06, 0.02).applyMatrix4(at({ x: Math.sin(a) * (r + 0.21), z: Math.cos(a) * (r + 0.21), ry: a }))] as const, 0.2),
  ], { y: heartY })
  const outer = orbit(size + 1.35, 12)
  const inner = orbit(size + 0.75, 8)
  b.movers.push((t) => {
    heart.rotation.y = t * 0.09
    heart.position.y = heartY + 0.14 * Math.sin(t * 0.6)
    outer.rotation.set(0.32 + 0.08 * Math.sin(t * 0.3), t * 0.16, 0, 'YXZ')
    inner.rotation.set(-0.5, -t * 0.23, 0.35, 'YXZ')
  })
  b.light(0, heartY, 0, 0x8dff78, 20)

  // What has fallen, what grows.
  b.many('rock', boulder(1, 3 + rnd() * 20, 2), Array.from({ length: b.pick(46, 26) }, (): Place => {
    const s = rnd() < 0.5 ? -1 : 1, z = rnd() < 0.5 ? -1 : 1
    return { x: s * b.span(8.4, 19), y: 0.15, z: z * b.span(7.2, 11), rx: rnd() * 6, ry: rnd() * 6, s: b.span(0.18, 0.75) }
  }).filter((p) => Math.hypot(p.x!, p.z!) < 19.6), { tone: 0.3, fine: true })
  const clumps = [ivy(b, 2.2), ivy(b, 3.8)]
  clumps.forEach((g, i) => b.many('leaf', g, Array.from({ length: b.pick(64, 30) }, (): Place => {
    const z = rnd() < 0.5 ? -1 : 1
    const ry = z < 0 ? Math.PI : 0
    const w = rnd()
    if (w < 0.45) return { x: b.span(4.4, 17.6) * (rnd() < 0.5 ? -1 : 1), y: TOP + 0.35, z: z * 6.66, ry, s: b.span(0.7, 1.3) }
    if (w < 0.7) { const x = b.span(3.4, 16.4) * (rnd() < 0.5 ? -1 : 1); return { x, y: 38.05, z: z * 5.66, ry, s: b.span(0.6, 1.1) } }
    const s = rnd() < 0.5 ? -1 : 1
    if (w < 0.88) return { x: s * 18.15, y: SPRING + 0.95, z: b.span(-5, 5), ry: (s * Math.PI) / 2, s: b.span(0.7, 1.3) }
    return { x: s * b.span(8, 17.4), y: SPRING + 0.95, z: z * 5.66, ry, s: b.span(0.7, 1.4) }
  }), { fine: i === 0, noShadow: true }))

  // Standing stones round the court.
  const outerStones = full ? [26, 53, -26, -53, 154, 127, -154, -127] : [35, -35, 145, -145]
  for (const deg of outerStones) {
    const a = (deg / 180) * Math.PI
    const h = b.span(3.4, 6.4)
    const x = Math.sin(a) * 18.4, z = Math.cos(a) * 18.4
    b.add('rock', monolith(1.9, h, 1.3, { seed: rnd() * 90, taper: 0.3, rough: 0.28, peak: 0.6, detail: 1.6 }), { x, z, ry: a + b.span(-0.2, 0.2), rx: b.span(-0.05, 0.05) })
    b.round(x, z, 1.1, h, 8)
  }

  b.puffs({ count: 60, ring: [1, 15], y: 17, tall: 30, rise: -9, life: 11, size: [0.05, 0.05], wander: 2, colors: [0xd9ff9e, 0xb4e86e, 0x8dbf58], bright: 1.5, alpha: 0.7, look: 2, drift: 3 }, { fine: true })
  b.puffs({ count: 26, ring: [6, 18], y: 1.2, tall: 1, rise: 1.4, life: 9, size: [2.2, 4.6], colors: [0xb9b39c, 0xb1ab95, 0xa8a28d], alpha: 0.07, look: 0, drift: 4 })

  for (const s of [-1, 1]) b.solids.push({ kind: 'box', minX: s * 13.4 - 6.3, maxX: s * 13.4 + 6.3, minZ: -6.5, maxZ: 6.5, height: TOP })
}

/** A block left rough by the quarry. */
function monolithBlock(u: { w: number; h: number; d: number }, seed: number): Geo {
  const g = monolith(u.w * 1.02, u.h, u.d * 1.12, { seed, taper: 0.02, rough: 0.16, detail: 1.7 })
  g.translate(0, -u.h / 2, 0)
  return g
}
