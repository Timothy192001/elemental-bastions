// The four landmarks, each facing +Z with its foot at y = 0: Flame's Forge Obelisk, Tide's Glacier Spire, Stone's Bastion
// Colossi, Gale's Wind Bell Tower. Heights follow the tokens (`landmarkToWallHeight`); all keep inside `REACH`.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { Carving, block, gem, prism, turned, type SurfaceId, type V3 } from './carving.ts'
import { REACH } from './place.ts'

/** A part that moves: where it hangs, and where it is at `t` seconds. */
export interface Moving {
  at: V3
  move(o: THREE.Object3D, t: number): void
}

export interface Design {
  carving: Carving
  moving: Readonly<Record<string, Moving>>
}

const TAU = Math.PI * 2
const round = (n: number, put: (a: number, i: number) => void, from = 0): void => {
  for (let i = 0; i < n; i++) put(from + (i / n) * TAU, i)
}

/** Steps every landmark stands on; the top is at 0.62. */
function steps(c: Carving, sides: number, tread: SurfaceId = 'stone'): void {
  c.put('stone', prism(sides, REACH, REACH - 0.05, 0.3), { tone: 0.9 })
  c.put(tread, prism(sides, REACH - 0.38, REACH - 0.42, 0.26), { at: [0, 0.3, 0] })
  c.put('trim', prism(sides, REACH - 0.42, REACH - 0.46, 0.06), { at: [0, 0.56, 0] })
}

/** A square bar from one point to another. */
function beam(c: Carving, surface: SurfaceId, a: V3, b: V3, w: number, d = w, tone = 1): void {
  const from = new THREE.Vector3(...a)
  const to = new THREE.Vector3(...b)
  const way = to.clone().sub(from)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())
  const e = new THREE.Euler().setFromQuaternion(q)
  const mid = from.add(to).multiplyScalar(0.5)
  c.put(surface, block(w, way.length(), d), { at: [mid.x, mid.y, mid.z], turn: [e.x, e.y, e.z], tone })
}

// ---- Flame: a split obelisk with the forge's fire in it, an ember held in iron claws, a chain of links going round

function forgeObelisk(H: number): Design {
  const c = new Carving('flame')
  steps(c, 8)
  c.put('stone', prism(4, 1.72, 1.52, 0.85), { at: [0, 0.6, 0] })
  c.put('metal', prism(4, 1.6, 1.6, 0.14), { at: [0, 1.4, 0] })
  const foot = 1.5
  const shaft = H - 3.5
  const [r0, r1] = [1.2, 0.68]
  c.put('stone', prism(4, r0, r1, shaft), { at: [0, foot, 0] })
  // the seams: on each face, leaning with it
  const side = Math.SQRT1_2
  const lean = Math.atan(((r0 - r1) * side) / shaft)
  round(4, (a) => {
    const seam = (y: number, len: number, w: number, off: number, tilt: number): void => {
      const out = (r0 + (r1 - r0) * (y / shaft)) * side
      const p = new THREE.Vector3(off, foot + y, out).applyAxisAngle(new THREE.Vector3(0, 1, 0), a)
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a)
        .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean, 0, tilt))))
      c.put('glow', block(w, len, 0.07, 0.02), { at: [p.x, p.y, p.z], turn: [e.x, e.y, e.z] })
    }
    seam(shaft * 0.5, shaft * 0.74, 0.1, 0, 0)
    for (const [y, s] of [[0.24, 1], [0.36, -1], [0.5, 1], [0.62, -1], [0.74, 1]] as const) seam(shaft * y, 0.5, 0.065, s * 0.17 * (1.25 - y), -s * 0.75)
  })
  for (const y of [0.13, 0.87]) {
    const r = r0 + (r1 - r0) * y
    c.put('metal', prism(4, r + 0.09, r + 0.07, 0.24), { at: [0, foot + shaft * y - 0.12, 0] })
    round(4, (a) => c.put('trim', block(0.2, 0.2, 0.07), { at: [Math.sin(a) * (r + 0.1) * side, foot + shaft * y, Math.cos(a) * (r + 0.1) * side], turn: [0, a, Math.PI / 4] }))
  }
  // the crown: four claws round the ember
  const top = foot + shaft
  c.put('metal', prism(8, r1 * 0.9, r1 * 1.1, 0.26), { at: [0, top, 0] })
  round(4, (a) => {
    const at = (r: number, y: number): V3 => [Math.sin(a) * r, top + y, Math.cos(a) * r]
    beam(c, 'metal', at(0.55, 0.15), at(0.8, 0.95), 0.17)
    beam(c, 'metal', at(0.8, 0.9), at(0.4, 1.95), 0.13)
  }, Math.PI / 4)
  c.put('glow', gem(0.44, 1.5, 7), { part: 'ember' })
  // four fire bowls on the steps, and the anvil before it
  round(4, (a) => {
    const [x, z] = [Math.sin(a) * 1.6, Math.cos(a) * 1.6]
    c.put('metal', prism(6, 0.13, 0.08, 0.55), { at: [x, 0.6, z] })
    c.put('metal', turned([[0.06, 0], [0.27, 0.14], [0.31, 0.3], [0.23, 0.27], [0, 0.2]], 10), { at: [x, 1.1, z] })
    c.put('glow', gem(0.17, 0.42, 5), { at: [x, 1.45, z] })
  }, Math.PI / 4)
  c.put('metal', block(0.42, 0.24, 0.26), { at: [0, 0.74, 1.5] }).put('metal', block(0.26, 0.2, 0.2), { at: [0, 0.94, 1.5] })
    .put('metal', block(0.62, 0.17, 0.3), { at: [0, 1.11, 1.5] }).put('metal', prism(4, 0.13, 0.02, 0.32), { at: [0.3, 1.11, 1.5], turn: [0, 0, -Math.PI / 2] })
  // the links
  round(12, (a, i) => {
    c.put('metal', new THREE.TorusGeometry(0.24, 0.055, 5, 10), { part: 'links', at: [Math.sin(a) * 1.34, 0, Math.cos(a) * 1.34], turn: [i % 2 ? Math.PI / 2 : 0, a, 0], smooth: true })
  })
  return {
    carving: c,
    moving: {
      ember: { at: [0, top + 1.05, 0], move: (o, t) => { o.rotation.y = t * 0.5; o.position.y = top + 1.05 + 0.07 * Math.sin(t * 1.3) } },
      links: { at: [0, foot + shaft * 0.56, 0], move: (o, t) => { o.rotation.set(0.09 * Math.sin(t * 0.5), -t * 0.22, 0) } },
    },
  }
}

// ---- Tide: ice grown out of a basin, shards that circle it

function glacierSpire(H: number): Design {
  const c = new Carving('tide')
  steps(c, 8)
  c.put('trim', turned([[1.62, 0], [1.72, 0.12], [1.68, 0.36], [1.5, 0.38], [1.46, 0.12]], 24), { at: [0, 0.6, 0] })
  c.put('glow', new THREE.CircleGeometry(1.5, 24).rotateX(-Math.PI / 2), { at: [0, 0.86, 0] })
  round(8, (a) => c.put('metal', block(0.2, 0.32, 0.1), { at: [Math.sin(a) * 1.72, 0.8, Math.cos(a) * 1.72], turn: [0, a, 0] }))
  /** A six-sided crystal: its length, how far out it stands and how it leans. */
  const crystal = (r: number, h: number, out: number, a: number, lean: number, surface: SurfaceId = 'ice', tone = 1): void => {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), lean)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a * 1.7))
    const e = new THREE.Euler().setFromQuaternion(q)
    const point = Math.min(h * 0.34, r * 3.4)
    c.put(surface, turned([[r * 0.86, 0], [r, h * 0.2], [r * 0.84, h - point], [0, h]], 6), { at: [Math.sin(a) * out, 0.55, Math.cos(a) * out], turn: [e.x, e.y, e.z], tone })
  }
  crystal(0.72, H - 0.55, 0, 0.3, 0)
  const ring = [[0.4, 0.63], [0.32, 0.44], [0.42, 0.55], [0.3, 0.36], [0.38, 0.68], [0.33, 0.41], [0.36, 0.5]] as const
  round(ring.length, (a, i) => crystal(ring[i][0], (H - 0.55) * ring[i][1], 0.62, a, 0.1 + (i % 3) * 0.045, 'ice', 0.93))
  round(9, (a, i) => crystal(0.17 + (i % 2) * 0.05, 1.15 + (i % 4) * 0.42, 1.12, a, 0.34 + (i % 3) * 0.08, i % 3 ? 'ice' : 'glow'), 0.35)
  // light that rises through the heart of it
  round(6, (a) => {
    const [x, z] = [Math.sin(a) * 0.66, Math.cos(a) * 0.66]
    c.put('glow', block(0.05, H * 0.36, 0.05, 0.01), { at: [x, H * 0.6, z], turn: [Math.cos(a) * -0.012, a, Math.sin(a) * 0.012] })
  }, 0.3)
  round(7, (a, i) => c.put(i % 2 ? 'ice' : 'glow', gem(0.1 + (i % 3) * 0.035, 0.62 + (i % 3) * 0.2), { part: 'shards', at: [Math.sin(a) * 1.5, Math.sin(i * 2.4) * 0.5, Math.cos(a) * 1.5], turn: [0.25 * Math.sin(i * 3), 0, 0.25 * Math.cos(i * 5)] }))
  return { carving: c, moving: { shards: { at: [0, H * 0.68, 0], move: (o, t) => { o.rotation.y = t * 0.2; o.position.y = H * 0.68 + 0.12 * Math.sin(t * 0.8) } } } }
}

// ---- Stone: two giants shoulder to shoulder, each a hand to the keystone between them, a hammer in the other

function bastionColossi(H: number): Design {
  const c = new Carving('stone')
  steps(c, 8)
  c.put('stone', prism(4, 1.05, 0.8, H - 0.62), { at: [0, 0.6, -0.62], tone: 0.62 })
  c.put('trim', prism(4, 0.98, 0.98, 0.2), { at: [0, H - 0.85, -0.62] })
  for (const [i, y] of [0.68, 0.76, 0.84].entries()) c.put('glow', block(0.36 - (i % 2) * 0.16, 0.13, 0.08, 0.02), { at: [0, H * y, 0.02 - y * 0.04] })
  c.put('glow', block(0.1, H * 0.2, 0.08, 0.02), { at: [0, H * 0.76, 0] })
  const k = (H - 1.5) / 6.1
  for (const s of [-1, 1]) {
    const cx = s
    const p = (x: number, y: number, z: number): V3 => [cx + s * x * k, 0.6 + y * k, z * k]
    const b = (surface: SurfaceId, w: number, h: number, d: number, at: V3, tone = 1, turn: V3 = [0, 0, 0]): void => void c.put(surface, block(w * k, h * k, d * k, 0.07), { at, tone, turn })
    // legs: `x` runs outward from the giant's own middle
    for (const x of [-0.29, 0.29]) {
      b('stone', 0.44, 0.3, 0.78, p(x, 0.15, 0.12))
      b('stone', 0.38, 1.0, 0.44, p(x, 0.78, 0.02))
      b('trim', 0.44, 0.3, 0.52, p(x, 1.34, 0.05))
      b('stone', 0.44, 0.85, 0.5, p(x, 1.85, 0))
    }
    // skirt of plates, belt, trunk
    for (const x of [-0.36, 0, 0.36]) b('trim', 0.33, 0.82, 0.1, p(x, 2.12, 0.36), 1, [-0.1, 0, 0])
    b('stone', 1.06, 0.62, 0.66, p(0, 2.35, 0))
    b('metal', 1.12, 0.2, 0.74, p(0, 2.68, 0))
    b('metal', 0.3, 0.3, 0.1, p(0, 2.68, 0.38), 1, [0, 0, Math.PI / 4])
    b('stone', 0.94, 0.55, 0.6, p(0, 3.0, 0))
    b('stone', 1.24, 1.1, 0.82, p(0, 3.72, 0.02))
    for (const x of [-0.29, 0.29]) b('stone', 0.52, 0.5, 0.14, p(x, 3.86, 0.44), 1.06)
    b('trim', 0.72, 0.24, 0.62, p(0, 4.3, 0))
    // shoulders
    for (const x of [-0.74, 0.74]) {
      b('trim', 0.56, 0.5, 0.86, p(x, 4.06, 0), 1, [0, 0, -s * Math.sign(x) * 0.22])
      b('metal', 0.6, 0.1, 0.9, p(x * 1.03, 3.84, 0), 1, [0, 0, -s * Math.sign(x) * 0.22])
    }
    // the head under its helm
    b('stone', 0.5, 0.56, 0.52, p(0, 4.72, 0.06))
    b('trim', 0.62, 0.3, 0.64, p(0, 5.0, 0.03))
    b('trim', 0.14, 0.5, 0.74, p(0, 5.18, -0.02))
    b('trim', 0.12, 0.46, 0.14, p(-0.25, 4.7, 0.3))
    b('trim', 0.12, 0.46, 0.14, p(0.25, 4.7, 0.3))
    b('glow', 0.34, 0.07, 0.06, p(0, 4.78, 0.33))
    // the outer arm rests on the hammer, the inner one is held to the keystone
    beam(c, 'stone', p(0.82, 3.9, 0.05), p(0.92, 2.95, 0.2), 0.34 * k)
    beam(c, 'stone', p(0.92, 3.0, 0.18), p(0.64, 2.55, 0.66), 0.32 * k)
    b('metal', 0.34, 0.3, 0.34, p(0.62, 2.52, 0.74))
    c.put('metal', prism(8, 0.085 * k, 0.085 * k, 2.15 * k), { at: p(0.62, 0.5, 0.74) })
    b('stone', 0.62, 0.46, 0.46, p(0.45, 0.28, 0.74), 0.9)
    b('metal', 0.14, 0.52, 0.52, p(0.45, 0.28, 0.74))
    beam(c, 'stone', p(-0.76, 3.9, 0.1), p(-0.72, 3.1, 0.56), 0.33 * k)
    beam(c, 'stone', p(-0.72, 3.14, 0.52), p(-0.62, 3.42, 1.22), 0.3 * k)
    b('stone', 0.36, 0.14, 0.42, p(-0.66, 3.46, 1.34), 1.05)
  }
  const heart = 0.6 + 4.12 * k
  c.put('glow', gem(0.27, 0.66, 4), { part: 'keystone' }).put('trim', new THREE.TorusGeometry(0.42, 0.06, 4, 8), { part: 'keystone' })
  return { carving: c, moving: { keystone: { at: [0, heart, 1.36 * k], move: (o, t) => { o.rotation.y = t * 0.45; o.position.y = heart + 0.06 * Math.sin(t * 0.9) } } } }
}

// ---- Gale: an open tower of two roofs, the great bell in it, small ones and streamers at its corners, a vane on top

/** A square roof, its eaves swept up at the foot. */
const roof = (r: number, h: number): THREE.BufferGeometry =>
  turned([[r * 0.9, -0.05], [r, 0.06], [r * 0.97, 0.13], [r * 0.72, h * 0.26], [r * 0.44, h * 0.56], [r * 0.2, h]], 4)
const bell = (r: number, h: number): THREE.BufferGeometry =>
  turned([[r * 0.9, 0], [r, 0], [r * 0.93, h * 0.08], [r * 0.74, h * 0.3], [r * 0.64, h * 0.66], [r * 0.5, h * 0.88], [r * 0.2, h], [0, h]], 18)

/** A strip of cloth that hangs in folds, narrower to its end. */
function streamer(): THREE.BufferGeometry {
  const L = 1.75
  const g = new THREE.BoxGeometry(0.24, L, 0.02, 1, 14, 1).translate(0, -L / 2, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const d = -p.getY(i) / L
    p.setX(i, p.getX(i) * (1 - 0.45 * d))
    p.setZ(i, p.getZ(i) + 0.12 * d * Math.sin(d * 7.5))
  }
  return g
}

function windBellTower(H: number): Design {
  const c = new Carving('gale')
  steps(c, 8)
  c.put('stone', prism(4, 1.62, 1.55, 0.3), { at: [0, 0.6, 0] })
  const [eave, upper] = [H * 0.5, H * 0.72]
  const columns = (r: number, y: number, h: number, w: number): void => round(4, (a) => {
    const at = (up: number): V3 => [Math.sin(a) * r, y + up, Math.cos(a) * r]
    c.put('stone', new THREE.CylinderGeometry(w * 0.82, w, h, 12, 1).translate(0, h / 2, 0), { at: at(0), smooth: true })
    c.put('trim', prism(4, w * 1.9, w * 1.7, 0.16), { at: at(0) }).put('trim', prism(4, w * 1.4, w * 2.1, 0.2), { at: at(h - 0.2) })
  }, Math.PI / 4)
  const frame = (r: number, y: number, w: number): void => round(4, (a) => {
    const s = r * Math.SQRT1_2
    c.put('trim', block(s * 2 + 0.5, w, w * 0.8), { at: [Math.sin(a) * s, y, Math.cos(a) * s], turn: [0, a, 0] })
  })
  columns(1.36, 0.88, eave - 0.88, 0.17)
  frame(1.36, eave - 0.05, 0.22)
  c.put('trim', roof(2.12, 1.15), { at: [0, eave + 0.05, 0] })
  c.put('metal', prism(4, 2.02, 2.02, 0.05), { at: [0, eave + 0.06, 0] })
  columns(0.72, eave + 0.55, upper - eave - 0.55, 0.1)
  frame(0.72, upper - 0.04, 0.15)
  c.put('trim', roof(1.36, 1.25), { at: [0, upper + 0.04, 0] })
  c.put('metal', prism(4, 1.28, 1.28, 0.05), { at: [0, upper + 0.05, 0] })
  c.put('metal', turned([[0.24, 0], [0.12, 0.2], [0.2, 0.36], [0.05, 0.55], [0.045, H - upper - 1.35]], 10), { at: [0, upper + 1.2, 0] })
  // the beam and the great bell
  const hang = eave - 0.25
  c.put('metal', prism(8, 0.05, 0.05, 0.3), { part: 'bell', at: [0, -0.3, 0] })
  c.put('metal', bell(0.72, 1.4), { part: 'bell', at: [0, -1.65, 0], smooth: true })
  c.put('glow', new THREE.TorusGeometry(0.555, 0.035, 5, 24).rotateX(Math.PI / 2), { part: 'bell', at: [0, -1.12, 0] })
  c.put('trim', gem(0.13, 0.4, 8), { part: 'bell', at: [0, -1.78, 0] })
  c.put('glow', gem(0.2, 0.62, 6), { at: [0, upper - 0.7, 0] })
  // corners: small bells, and streamers in the faction's teal
  const moving: Record<string, Moving> = {
    bell: { at: [0, hang, 0], move: (o, t) => { o.rotation.x = 0.13 * Math.sin(t * 1.5) } },
    vane: { at: [0, H - 0.3, 0], move: (o, t) => { o.rotation.y = 0.9 + 0.5 * Math.sin(t * 0.33) + 0.16 * Math.sin(t * 1.1) } },
    wind: { at: [0, H * 0.27, 0], move: (o, t) => { o.rotation.y = t * 0.7; o.position.y = H * 0.27 + 0.14 * Math.sin(t * 0.6) } },
  }
  round(4, (a, i) => {
    const part = `corner-${i}`
    c.put('metal', bell(0.13, 0.26), { part, at: [0, -0.42, 0], smooth: true })
    c.put('cloth', streamer(), { part, at: [0, -0.44, 0] })
    moving[part] = { at: [Math.sin(a) * 1.98, eave + 0.1, Math.cos(a) * 1.98], move: (o, t) => { o.rotation.set(0.13 * Math.sin(t * 1.9 + i * 1.7) - 0.06, a, 0.1 * Math.sin(t * 1.3 + i)) } }
  }, Math.PI / 4)
  c.put('metal', block(0.05, 0.05, 1.3, 0.01), { part: 'vane' }).put('metal', prism(4, 0.16, 0, 0.34), { part: 'vane', at: [0, 0, 0.62], turn: [Math.PI / 2, 0, 0] })
  c.put('cloth', block(0.03, 0.42, 0.55, 0.01), { part: 'vane', at: [0, 0.02, -0.5] })
  for (const [r, y, from] of [[0.98, 0, 0], [1.08, 0.5, 2.3]] as const) {
    c.put('glow', new THREE.TorusGeometry(r, 0.022, 4, 30, 2.5).rotateX(Math.PI / 2).rotateY(from), { part: 'wind', at: [0, y, 0] })
  }
  return { carving: c, moving }
}

export const DESIGNS: Readonly<Record<FactionId, (height: number) => Design>> = {
  flame: forgeObelisk, tide: glacierSpire, stone: bastionColossi, gale: windBellTower,
}
