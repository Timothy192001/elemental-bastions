// Gale: the Sky-Bell Sanctuary. An open belfry of three tiers on a crag, its great bell swinging in the wind, sails
// turning about the spire and pennants strung to a ring of masts.
import * as THREE from 'three'
import {
  arcade, around, bell, bend, block, boulder, disc, edgeFade, finish, Faces, lathe, noise3, paint, ribbon, shade, sweep, type Geo, type P3,
} from './geo.ts'
import { at, type Builder, type Place } from './builder.ts'

const TAU = Math.PI * 2
const EIGHTH = TAU / 8
const FLOOR = 6.6
const on = (a: number, r: number, y: number): P3 => [Math.sin(a) * r, y, Math.cos(a) * r]
const spot = ([x, y, z]: P3): Place => ({ x, y, z })

/** A roof of eight upturned petals: copper standing seams above, pale boards below, gilt ridges. */
function petalRoof(b: Builder, r: number, y0: number, r1: number, y1: number): void {
  const petal = (a: number): number => Math.pow(0.5 + 0.5 * Math.cos(a * 8 - Math.PI), 0.8)
  const shape = (t: number, a: number): { r: number; y: number } => {
    const k = 1 - t
    const reach = 1 + 0.13 * petal(a) * k * k - 0.05 * k * k
    const y = y0 + (y1 - y0) * (Math.pow(t, 1.45) * 0.72 + t * 0.28) + (0.11 * r * petal(a) + 0.03 * r) * Math.pow(k, 5)
    return { r: r1 + (r * reach - r1) * Math.pow(k, 0.86), y }
  }
  const sides = b.pick(96, 48), rows = b.pick(14, 7)
  const seams = Math.round(sides / 2)
  const f = new Faces()
  const P = (i: number, j: number, lift: number): P3 => {
    const a = (i / sides) * TAU
    const s = shape(j / rows, a)
    return on(a, s.r - lift * 0.3, s.y + lift)
  }
  for (let i = 0; i < sides; i++) for (let j = 0; j < rows; j++) {
    f.quad(P(i, j, 0), P(i + 1, j, 0), P(i + 1, j + 1, 0), P(i, j + 1, 0))
  }
  b.add('roof', finish(f.geometry(), { crease: 0.9 }))
  const u = new Faces()
  for (let i = 0; i < sides; i++) {
    for (let j = 0; j < rows; j++) u.quad(P(i + 1, j, -0.28), P(i, j, -0.28), P(i, j + 1, -0.28), P(i + 1, j + 1, -0.28))
    u.quad(P(i, 0, -0.28), P(i + 1, 0, -0.28), P(i + 1, 0, 0), P(i, 0, 0))
  }
  b.add('ashlar', shade(finish(u.geometry(), { crease: 0.7 }), () => 0.62))
  // Seams, and a heavier gilt ridge down the back of every petal.
  for (let i = 0; i < seams; i++) {
    const a = (i / seams) * TAU
    const ridge = Math.abs(((a / EIGHTH) % 1) - 0.5) < 0.02
    if (!ridge && !b.high && i % 2) continue
    const line = Array.from({ length: 9 }, (_, j) => { const s = shape(j / 8, a); return on(a, s.r + (ridge && j === 0 ? 0.25 : 0), s.y + (ridge ? 0.1 : 0.03)) })
    b.add(ridge ? 'trim' : 'roof', sweep(line, (t) => (ridge ? 0.17 - 0.06 * t : 0.06), { steps: 12, sides: ridge ? 6 : 4 }), undefined, { fine: !ridge, noShadow: !ridge })
  }
}

function column(b: Builder, h: number, r: number): Geo {
  const n = b.pick(40, 24)
  const g = new THREE.LatheGeometry([
    [r * 1.5, 0], [r * 1.5, 0.3], [r * 1.34, 0.36], [r * 1.42, 0.55], [r * 1.3, 0.75], [r * 1.02, 0.85], [r, 1],
    [r * 1.0, h * 0.33], [r * 0.95, h * 0.62], [r * 0.86, h - 1.6], [r * 0.95, h - 1.5], [r * 0.95, h - 1.3], [r * 0.9, h - 1.2], [r * 1.05, h - 0.7], [r * 1.5, h - 0.25], [r * 1.5, h],
  ].map(([x, y]) => new THREE.Vector2(x, y)), n)
  bend(g, (v) => {
    if (v.y < 0.95 || v.y > h - 1.55) return
    const a = Math.atan2(v.x, v.z)
    const k = 1 - 0.055 * (0.5 + 0.5 * Math.cos(a * (n / 2)))
    v.x *= k
    v.z *= k
  })
  return shade(finish(g, { crease: 0.5 }), (_x, y) => 1 - 0.3 * Math.max(0, (y - h + 4) / 4) - 0.25 * Math.max(0, 1 - y / 1.2))
}

const DYES = [0xf1ead6, 0xd9a441, 0x5b8fa8, 0xf1ead6, 0xb9563f]

function pennants(b: Builder, a: P3, z: P3, sag: number): void {
  const line = (t: number): P3 => [a[0] + (z[0] - a[0]) * t, a[1] + (z[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (z[2] - a[2]) * t]
  b.add('trim', sweep(Array.from({ length: 9 }, (_, i) => line(i / 8)), () => 0.045, { steps: 14, sides: 4 }), undefined, { fine: true, noShadow: true })
  const n = b.pick(11, 8)
  for (let i = 0; i < n; i++) {
    const p = line((i + 0.7) / (n + 0.4)), q = line((i + 1.25) / (n + 0.4))
    const dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1
    const rows = Array.from({ length: 6 }, (_, k): { p: P3; side: P3; half: number } => ({
      p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - k * 0.34, (p[2] + q[2]) / 2], side: [dx / l, (q[1] - p[1]) / l * (1 - k / 5), dz / l], half: 0.46 * (1 - (k / 5) * 0.92),
    }))
    b.add('cloth', paint(ribbon(rows, 2), DYES[(i + Math.floor(b.rnd() * 2)) % DYES.length]), undefined, { fine: true, noShadow: true })
  }
}

export function buildGale(b: Builder): void {
  const full = b.level === 5
  const { rnd } = b
  const seed = rnd() * 60

  // The crag.
  const crag = new THREE.LatheGeometry([[18.6, -0.6], [18.3, 0.5], [16.9, 1.6], [16.6, 2.6], [15, 3.4], [14.5, 4.7], [12.9, 5.5], [12.4, 6.5], [11, 6.6]].map(([r, y]) => new THREE.Vector2(r, y)), b.pick(72, 48))
  bend(crag, (v) => {
    const r = Math.hypot(v.x, v.z)
    const k = v.y > 6.4 ? 0.1 : 1
    const plate = Math.round(noise3(v.x * 0.22 + seed, v.y * 0.3, v.z * 0.22) * 4) / 4
    const out = 1 + (k * (1.3 * plate + 0.5 * noise3(v.x * 0.7, v.y * 0.6 + seed, v.z * 0.7))) / r
    v.x *= Math.min(out, 19.4 / r)
    v.z *= Math.min(out, 19.4 / r)
    // Room for the stair.
    const way = v.z > 9 && Math.abs(v.x) < 4.2
    if (way) v.y = Math.min(v.y, (FLOOR * (19.2 - v.z)) / 8.6 - 1.1)
    else if (v.y > 0 && k === 1) v.y += 0.5 * noise3(v.x * 0.3, seed, v.z * 0.3)
  })
  b.add('rock', shade(finish(crag, { crease: 0.4 }), (_x, y) => 0.72 + 0.045 * Math.max(0, y)))
  for (let k = 0; k < 2; k++) b.many('rock', boulder(1, seed + k * 9, 2, 0.75), Array.from({ length: b.pick(26, 15) }, (): Place => {
    const a = b.span(0.35, TAU - 0.35)
    const r = b.span(13, 18.2)
    return { ...spot(on(a, r, Math.max(0.1, (18.6 - r) * 0.95))), rx: rnd() * 6, ry: rnd() * 6, s: b.span(0.5, 1.9) }
  }), { tone: 0.25 })

  // The stair up its front.
  const steps = 24
  const stair: Place[] = Array.from({ length: steps }, (_, i) => ({ y: (FLOOR * (i + 1)) / steps - 0.6, z: 19.2 - (i * 8.6) / steps }))
  b.many('ashlar', block(5.4, 1.2, 0.95, 0.05), stair, { tone: 0.14 })
  for (const s of [-1, 1]) {
    b.add('ashlar', slope(s * 3.05, 0.75, 19.9, 0.9, 10.4, FLOOR + 0.9))
    for (const [z, y] of [[19.3, 1.5], [10.7, FLOOR + 1.3]] as const) {
      b.add('ashlar', block(1.15, 2.4, 1.15, 0.12), { x: s * 3.05, y: y - 0.5, z: z - 0.1 })
      lantern(b, s * 3.05, y + 0.7, z - 0.1)
    }
  }

  // The terrace and its balustrade, open at the stair.
  b.add('ashlar', lathe([[11.3, 5.6], [11.6, 5.9], [11.6, 6.35], [11.9, 6.5], [11.9, 6.8], [11.7, 6.9], [11, 6.9]], { sides: 64, crease: 0.4 }))
  b.add('pave', disc(11.2, 6.88, 0, 48))
  for (const r of [3.6, 10]) b.add('trim', disc(r + 0.14, 6.9, r - 0.14, 56), undefined, { noShadow: true, fine: true })
  const gap = 0.3
  const rail = { from: gap, sweep: TAU - gap * 2, sides: 56, crease: 0.4 }
  b.add('ashlar', lathe([[11.2, 8], [11.7, 8], [11.75, 8.1], [11.75, 8.25], [11.6, 8.35], [11.3, 8.35], [11.15, 8.25], [11.15, 8.1], [11.2, 8]], rail))
  b.many('ashlar', lathe([[0.17, 0], [0.17, 0.12], [0.1, 0.2], [0.19, 0.48], [0.1, 0.86], [0.16, 0.95], [0.16, 1.12]], { sides: 8 }), around(b.pick(84, 56), (a) => a).filter((a) => a > gap && a < TAU - gap).map((a) => spot(on(a, 11.45, 6.88))), { fine: true, noShadow: true })
  b.many('ashlar', block(0.7, 1.9, 0.7, 0.1), around(16, (a) => a, EIGHTH / 4 + gap * 0.35).filter((a) => a > gap && a < TAU - gap).map((a) => ({ ...spot(on(a, 11.45, 7.8)), ry: a })), {})

  // First tier: eight columns, the great bell among them.
  const turn = EIGHTH / 2
  b.many('ashlar', column(b, 22, 0.95), around(8, (a) => spot(on(a, 8.3, 6.9)), turn), { tone: 0.08 })
  b.add('ashlar', arcade(7.4, 9.2, 8, 28.3, 28.3, 30.4, 31.2, { pier: 0.32, turn, steps: b.pick(12, 8) }))
  b.add('ashlar', lathe([[9.1, 31], [9.5, 31.2], [9.5, 31.7], [9.9, 32], [9.9, 32.5], [6, 32.6]], { sides: 48, crease: 0.4 }))
  b.add('ashlar', shade(lathe([[0.01, 31.6], [7.5, 31.2]], { sides: 32 }), () => 0.4))
  b.add('trim', lathe([[9.22, 31.25], [9.62, 31.3], [9.62, 31.55], [9.22, 31.6]], { sides: 48, crease: 0.4 }), undefined, { noShadow: true })
  petalRoof(b, 12.8, 32, 5.9, 38)

  const hang = 29.6
  b.add('metal', sweep([on(Math.PI / 2, 8, 30.3), [0, 30.3, 0], on(-Math.PI / 2, 8, 30.3)], () => 0.42, { steps: 4, sides: 4, crease: 0 }))
  for (const s of [-1, 1]) b.add('metal', block(0.5, 1.7, 0.9, 0.12), { x: s * 1.5, y: hang + 0.1 })
  const great = b.moving([
    ['metal', bell(3.35, 6, b.pick(56, 36)).applyMatrix4(at({ y: -0.6 }))],
    ['metal', sweep([[-1.7, 0, 0], [0, 0, 0], [1.7, 0, 0]], () => 0.24, { steps: 4, sides: 8 })],
    ['metal', block(0.8, 1.2, 0.8, 0.18).applyMatrix4(at({ y: -0.4 }))],
    // A gilt belt of gusts round its waist.
    ['trim', lathe([[2.5, -3.62], [2.62, -3.6], [2.62, -3.42], [2.48, -3.4]], { sides: 48, crease: 0.4 })],
    ...around(12, (a) => ['trim', gust().applyMatrix4(at({ ...spot(on(a, 2.66, -4.35)), ry: a, rx: 0.2 }))] as const),
  ], { y: hang })
  const clapper = b.moving([
    ['metal', sweep([[0, 0, 0], [0, -3, 0], [0, -5.7, 0]], () => 0.13, { steps: 3, sides: 6 })],
    ['metal', lathe([[0.02, -6.7], [0.4, -6.5], [0.52, -6.1], [0.3, -5.7], [0.1, -5.5]], { sides: 16 })],
  ], { y: hang })
  // It swings along z between the columns; the clapper lags.
  b.movers.push((t) => {
    great.rotation.x = 0.15 * Math.sin(t * 1.05) * (0.75 + 0.25 * Math.sin(t * 0.13))
    clapper.rotation.x = 0.23 * Math.sin(t * 1.05 - 0.75)
  })

  // Second tier.
  b.add('ashlar', lathe([[6.6, 36.9], [6.6, 38.2], [6.2, 38.4], [6.2, 38.8], [4, 38.8]], { sides: 40, crease: 0.4 }))
  b.add('ashlar', shade(arcade(4.6, 5.7, 8, 38.6, 43.5, 46, 47.2, { pier: 0.3, turn, steps: b.pick(10, 6) }), (_x, y) => (y > 45 ? 0.85 : 1)))
  b.add('ashlar', lathe([[5.6, 47], [6, 47.2], [6, 47.6], [6.3, 47.9], [6.3, 48.2], [3, 48.3]], { sides: 40, crease: 0.4 }))
  b.add('glow', shade(lathe([[0.5, 39.4], [1.1, 40.2], [1.2, 42.4], [0.7, 43.6], [0.05, 44]], { sides: 12 }), () => 0.85))
  b.add('metal', lathe([[1.5, 38.8], [1.4, 39.3], [0.6, 39.5]], { sides: 12, crease: 0.3 }))
  petalRoof(b, 8.7, 48, 3.5, 52.4)
  // Third.
  b.many('ashlar', column(b, 5.6, 0.36), around(8, (a) => spot(on(a, 3, 52.2)), turn), { tone: 0.08 })
  b.add('ashlar', lathe([[3.9, 51.6], [3.9, 52.3], [0.5, 52.4]], { sides: 32, crease: 0.4 }))
  b.add('ashlar', lathe([[3.4, 57.6], [3.7, 57.8], [3.7, 58.3], [1, 58.4]], { sides: 32, crease: 0.4 }))
  petalRoof(b, 5.3, 58.1, 0.7, 62)

  // The spire.
  const top = full ? 80 : 66
  b.add('trim', lathe([[1, 61.6], [1.15, 62], [0.7, 62.5], [0.8, 63], [0.42, 63.4], [0.3, top - 3.2], [0.42, top - 3], [0.62, top - 2.5], [0.42, top - 2], [0.14, top - 1.7], [0.02, top]], { sides: 16, crease: 0.6 }))
  if (full) {
    const sails: (readonly ['cloth' | 'trim', Geo])[] = []
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU
      sails.push(['cloth', sail(a, i % 2 ? 0xf3ecd9 : 0xe2b75a)])
      sails.push(['trim', sweep([on(a, 0.3, 65), on(a, 3.6, 64.5), on(a, 7, 65.5)], (t) => 0.13 - 0.06 * t, { steps: 8, sides: 6 })])
      sails.push(['trim', sweep([on(a, 0.35, 76.2), on(a + 0.12, 3.9, 72.6), on(a, 6.9, 65.5)], () => 0.05, { steps: 10, sides: 4 })])
    }
    const wheel = b.moving(sails, {})
    wheel.add(new THREE.Object3D())
    let turned = 0
    b.movers.push((t, dt) => {
      turned += dt * (0.3 + 0.12 * Math.sin(t * 0.21) + 0.06 * Math.sin(t * 0.57))
      wheel.rotation.y = turned
    })
  }

  // Small bells under every petal, each with its own swing.
  const small: Place[] = []
  for (const [r, y, s] of [[13.2, 33.1, 1], [9, 48.7, 0.75], [5.5, 58.4, 0.5]] as const) for (const a of around(8, (v) => v, turn)) small.push({ ...spot(on(a, r, y)), ry: a, s })
  const chime = bell(0.48, 0.85, 16)
  chime.translate(0, -0.5, 0)
  const bells = b.many('trim', chime, small, { noShadow: true })
  const cords = b.many('metal', block(0.05, 0.55, 0.05, 0.01).translate(0, -0.25, 0), small, { fine: true, noShadow: true })
  const luck = small.map(() => rnd() * TAU)
  b.movers.push((t) => {
    small.forEach((p, i) => {
      const m = at({ ...p, rx: 0.2 * Math.sin(t * 2.3 + luck[i]) + 0.05, rz: 0.12 * Math.sin(t * 1.7 + luck[i] * 2) })
      bells?.setMatrixAt(i, m)
      cords?.setMatrixAt(i, m)
    })
    if (bells) bells.instanceMatrix.needsUpdate = true
    if (cords) cords.instanceMatrix.needsUpdate = true
  })

  // Masts, their long flags, and pennants up to the eaves.
  const masts = around(8, (a) => a, turn)
  b.many('trim', lathe([[0.45, -1], [0.45, 0.5], [0.24, 0.8], [0.17, 13.4], [0.3, 13.6], [0.3, 13.9], [0.02, 14.8]], { sides: 16, crease: 0.6 }), masts.map((a) => spot(on(a, 18.4, 0.4))))
  masts.forEach((a, i) => {
    const p = on(a, 18.4, 13.6)
    pennants(b, on(a, 13.4, 33), p, 2.4)
    const side: P3 = [Math.cos(a), 0, -Math.sin(a)]
    const rows = Array.from({ length: 13 }, (_, k): { p: P3; side: P3; half: number } => {
      const t = k / 12
      return { p: [p[0] + side[0] * (0.3 + t * 5.6), p[1] - 1 - t * t * 0.7, p[2] + side[2] * (0.3 + t * 5.6)], side: [0, 1, 0], half: 0.62 * (1 - 0.7 * t) }
    })
    b.add('cloth', paint(ribbon(rows, 3), i % 2 ? 0xe9e2cf : 0xc8902f), undefined, { noShadow: true })
    b.round(p[0], p[2], 0.5, 14, 6)
  })

  // The wind made visible, cloud on the crag, seeds and leaves.
  for (let i = 0; i < 3; i++) {
    const a0 = (i / 3) * TAU + rnd()
    const n = b.pick(60, 36)
    const rows = Array.from({ length: n + 1 }, (_, k) => {
      const t = k / n
      const a = a0 + t * TAU * 1.35
      const r = 15.5 - 5.5 * t + 1.6 * Math.sin(t * 9 + i)
      return { p: on(a, r, 9 + t * (full ? 62 : 48)), side: [Math.sin(a) * 0.35, 0.94, Math.cos(a) * 0.35] as const, half: 1.1 + 0.9 * Math.sin(t * Math.PI) }
    })
    const len = 150
    b.add('wind', edgeFade(ribbon(rows, 4), 2, (y) => Math.sin(Math.PI * Math.min(1, y / len))))
  }
  b.puffs({ count: 44, ring: [11, 20], y: 2.2, tall: 2.6, rise: 0.8, life: 12, size: [3, 6.5], turn: 0.12, colors: [0xffffff, 0xf0f4f7, 0xe3eaef], alpha: 0.17, look: 0, drift: 4 })
  b.puffs({ count: 26, ring: [9, 15], y: 44, tall: 10, rise: 1, life: 14, size: [3.5, 8], turn: 0.18, colors: [0xffffff, 0xf4f7f9, 0xe8eef2], alpha: 0.1, look: 0, drift: 6 })
  b.puffs({ count: 110, ring: [7, 18], y: 12, tall: 14, rise: 26, life: 10, size: [0.13, 0.11], turn: 0.7, wander: 1.6, colors: [0xf3d9a0, 0xe8b65a, 0xd9dcc4], alpha: 0.95, look: 2, drift: 4 }, { fine: true })

  // Grass in the cracks.
  b.many('leaf', tuft(b), Array.from({ length: b.pick(150, 60) }, (): Place => {
    const a = b.span(0.25, TAU - 0.25), r = b.span(12.2, 18)
    return { ...spot(on(a, r, Math.max(0, (18.6 - r) * 1.0) - 0.15)), ry: rnd() * TAU, s: b.span(0.7, 1.7) }
  }), { fine: true, noShadow: true })

  b.light(0, 41.5, 0, 0xffe6b0, 22)
  b.round(0, 0, 18.3, FLOOR, 20)
  b.solids.push({ kind: 'box', minX: -3.7, maxX: 3.7, minZ: 10, maxZ: 19.8, height: FLOOR })
}

function lantern(b: Builder, x: number, y: number, z: number): void {
  b.add('glow', shade(block(0.42, 0.62, 0.42, 0.08), () => 0.9), { x, y: y + 0.42, z })
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.add('metal', block(0.09, 0.8, 0.09, 0.02), { x: x + sx * 0.27, y: y + 0.42, z: z + sz * 0.27 }, { fine: true })
  b.add('roof', lathe([[0.62, 0], [0.6, 0.06], [0.3, 0.28], [0.04, 0.6]], { sides: 4, turn: Math.PI / 4, crease: 0.3 }), { x, y: y + 0.82, z })
  b.light(x, y + 0.6, z, 0xffe6b0, 8)
}

/** The stair's side wall: a box whose top runs from (z0, y0) up to (z1, y1). */
function slope(x: number, w: number, z0: number, y0: number, z1: number, y1: number): Geo {
  const f = new Faces()
  const h = w / 2
  const A: P3[] = [[x - h, -0.5, z0], [x + h, -0.5, z0], [x + h, y0, z0], [x - h, y0, z0]]
  const B: P3[] = [[x - h, -0.5, z1], [x + h, -0.5, z1], [x + h, y1, z1], [x - h, y1, z1]]
  f.quad(A[0], A[1], A[2], A[3])
  f.quad(B[1], B[0], B[3], B[2])
  f.quad(A[1], B[1], B[2], A[2])
  f.quad(B[0], A[0], A[3], B[3])
  f.quad(A[3], A[2], B[2], B[3])
  return finish(f.geometry(), { crease: 0 })
}

/** A curling gust in relief. */
function gust(): Geo {
  return sweep([[-0.5, -0.1, 0], [-0.1, 0.12, 0], [0.32, 0.02, 0], [0.3, -0.24, 0], [0.08, -0.2, 0]], (t) => 0.075 * (1 - 0.6 * t), { steps: 12, sides: 5 })
}

/** One of the spire's turning sails, full of wind. */
function sail(a: number, color: number): Geo {
  const n = 14
  const rows = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const r0 = 0.45, r1 = 0.6 + 6.2 * Math.pow(t, 0.8)
    const y = 76 - 10.6 * t
    const back = a - 0.0
    const mid = (r0 + r1) / 2
    return { p: on(back, mid, y), side: [Math.sin(a), 0, Math.cos(a)] as const, half: (r1 - r0) / 2 }
  })
  const g = ribbon(rows, 8)
  const p = g.getAttribute('position')
  const c = g.getAttribute('color')
  const base = new THREE.Color(color)
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), r = Math.hypot(p.getX(i), p.getZ(i))
    const t = (76 - y) / 10.6
    const full = Math.sin(Math.min(1, r / 6.8) * Math.PI) * Math.sin(Math.min(1, t) * Math.PI) * 1.5
    p.setX(i, p.getX(i) + Math.cos(a) * full)
    p.setZ(i, p.getZ(i) - Math.sin(a) * full)
    const seam = Math.abs((((y * 0.75) % 1) + 1) % 1 - 0.5) < 0.06 ? 0.7 : 1
    c.setXYZ(i, base.r * seam, base.g * seam, base.b * seam)
  }
  g.computeVertexNormals()
  // Held at the mast and the boom: only a breath of movement.
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 0.35)
  return g
}

function tuft(b: Builder): Geo {
  const f = new Faces()
  for (let i = 0; i < 9; i++) {
    const a = rndA(b), h = b.span(0.35, 0.7), l = b.span(0.1, 0.35), w = 0.035
    const x = Math.sin(a) * 0.1, z = Math.cos(a) * 0.1
    const c = Math.cos(a) * w, s = Math.sin(a) * w
    f.tri([x - c, 0, z + s], [x + c, 0, z - s], [x + Math.sin(a) * l, h, z + Math.cos(a) * l])
  }
  const g = finish(f.geometry(), { crease: 0 })
  return paint(g, 0x77803c)
}
const rndA = (b: Builder): number => b.rnd() * TAU
