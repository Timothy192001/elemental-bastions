// What stands inside: the four keeps, and everything a faction puts round its own.
import * as THREE from 'three'
import { WALLS } from '../../../siege/walls/index.ts'
import { createBuilding, type PrefabId } from '../../../city-details/modular-buildings/index.ts'
import type { FactionId } from '../../../core/index.ts'
import type { Block, BlockLook, Destructible, EnemyFortress } from '../types.ts'
import { FIXED } from './batch.ts'
import type { P3 } from './mason.ts'
import { Site, seedOf, type Model } from './site.ts'

interface Place {
  x: number
  z: number
  y: number
  w: number
  d: number
  h: number
}

const placeOf = (b: Block): Place => ({
  x: (b.area.minX + b.area.maxX) / 2, z: (b.area.minZ + b.area.maxZ) / 2, y: b.y,
  w: b.area.maxX - b.area.minX, d: b.area.maxZ - b.area.minZ, h: b.height,
})

const HOUSE: Partial<Record<BlockLook, PrefabId>> = { barracks: 'barracks-lodge', workshop: 'craftsman-guildhall', shrine: 'courtyard-shrine' }

/** One of the city's own buildings, made to fit its plot. */
function house(model: Model, b: Block, prefab: PrefabId): void {
  const p = placeOf(b)
  const quarter = Math.abs(Math.sin(b.yaw)) > 0.5
  const [wide, deep] = quarter ? [p.d, p.w] : [p.w, p.d]
  const made = createBuilding(prefab, { faction: model.fort.faction, seed: seedOf(model.fort.id + b.id), detail: model.detail === 'full' ? 'mid' : 'far' })
  // by its solid ground plan: eaves may hang over
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const s of made.meta.solids) {
    x0 = Math.min(x0, s.minX)
    x1 = Math.max(x1, s.maxX)
    z0 = Math.min(z0, s.minZ)
    z1 = Math.max(z1, s.maxZ)
  }
  const k = Math.min(1, wide / (x1 - x0), deep / (z1 - z0))
  const at = new THREE.Matrix4().makeRotationY(b.yaw).setPosition(p.x, p.y, p.z)
  at.multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-(x0 + x1) / 2, 0, -(z0 + z1) / 2))
  model.batch.addTree(made, at, FIXED, 'court')
  made.dispose()
}

/** Four walls round a yard with a stone deck over it: the body of a keep. */
function hall(s: Site, x: number, y: number, z: number, w: number, d: number, h: number, seed: number, banners = true): void {
  const t = 2
  s.wall(x, y, z + d / 2 - t / 2, 0, w, h, t, seed, 'intact', banners)
  s.wall(x, y, z - d / 2 + t / 2, Math.PI, w, h, t, seed + 1, 'intact', false)
  s.wall(x + w / 2 - t / 2, y, z, Math.PI / 2, d, h, t, seed + 2, 'intact', false)
  s.wall(x - w / 2 + t / 2, y, z, -Math.PI / 2, d, h, t, seed + 3, 'intact', false)
  s.on('dressed').box(x, y + h - 0.35, z, w - 2, 0.4, d - 2)
}

/** The keep's door: a deep pointed or round arch, two leaves, light under it. */
function door(s: Site, x: number, y: number, z: number, half: number, high: number): void {
  s.on('dressed').box(x, y, z + 0.15, half * 2 + 1.7, 0.3, 1.5)
  for (const side of [-1, 1]) s.on('dressed').box(x + side * (half + 0.32), y, z + 0.1, 0.65, high, 0.9, { foot: 0.7 })
  s.on(s.model.fort.faction === 'gale' ? 'masonry' : 'dressed').arch(x, y + high, z + 0.1, half + 0.32, 0.65, 0.9)
  s.on('timber').box(x, y + 0.3, z - 0.05, half * 2, high - 0.3, 0.3, { foot: 0.6 })
  s.on('timber').box(x, y + high, z - 0.05, half * 1.7, half * 0.5, 0.3)
  s.on('timber').box(x, y + high + half * 0.5, z - 0.05, half, half * 0.36, 0.3)
  for (let i = 0; i < 3; i++) s.on('iron').box(x, y + 0.8 + i * high * 0.36, z + 0.12, half * 1.9, 0.14, 0.08)
  s.on('glow').box(x, y + 0.31, z + 0.13, 0.1, high + half * 0.6 - 0.4, 0.04)
}

const KEEPS: Readonly<Record<FactionId, (s: Site, p: Place, seed: number) => void>> = {
  // A hall of ice-faced stone, tiered round towers, one great spire; crystals grow up its flanks.
  tide(s, p, seed) {
    hall(s, p.x, p.y, p.z, p.w - 1.2, p.d - 1.2, 7.5, seed)
    const face = p.z + p.d / 2
    door(s, p.x, p.y, face - 0.6, 1.5, 2.8)
    for (const sx of [-1, 1]) {
      s.tower(p.x + sx * (p.w / 2 - 2.1), p.y, p.z + p.d / 2 - 2.1, 0, { radius: 2, height: 10.5, seed: seed + 11 })
      s.tower(p.x + sx * (p.w / 2 - 2.1), p.y, p.z - p.d / 2 + 2.1, Math.PI, { radius: 2, height: 13.5, seed: seed + 12 })
    }
    s.tower(p.x, p.y, p.z - 0.4, 0, { radius: 3, height: 17, seed: seed + 13 })
    const ice = s.on('ice')
    for (const [dx, dz, size] of [[-4.6, 0.55, 4.6], [4.6, 0.55, 4.2], [-2.9, 0.75, 2.6], [3, 0.75, 2.8], [-7.4, -2, 3.6], [7.5, -3, 3.8]] as const) {
      ice.crystals(p.x + dx, p.y, face + dz - 0.7, size, 5, s.rnd)
    }
    icicles(s, p.x - p.w / 2 + 4, p.x + p.w / 2 - 4, p.y + 7.2, face - 0.35, 1.1)
  },
  // The great stone: a stepped foot, a leaning five-sided shaft in three drums, lit bands between them.
  stone(s, p) {
    const m = s.on('masonry')
    const cut = s.on('dressed')
    cut.box(p.x, p.y, p.z, p.w, 0.7, p.d, { foot: 0.7 })
    cut.box(p.x, p.y + 0.7, p.z, p.w - 1, 0.6, p.d - 1, { foot: 0.8 })
    s.on('cap').box(p.x, p.y + 1.3, p.z, p.w - 1.7, 0.25, p.d - 1.7)
    const y = p.y + 1.55
    // the shaft is as high as the plan says
    const u = (p.h - 1.55) / 12.6
    const drum = (from: number, line: readonly (readonly [number, number])[], foot: number): void =>
      m.post(p.x, y + from * u, p.z, 6, line.map(([r, h]) => [r, h * u] as const), { foot })
    const band = (at: number, r: number): void => s.on('glow').post(p.x, y + at * u, p.z, 6, [[r, 0], [r, 0.24]], { foot: 1 })
    drum(0, [[2.3, 0], [2.35, 1.2], [2.1, 4.6]], 0.62)
    band(4.6, 1.85)
    drum(4.6 + 0.24 / u, [[2.1, 0], [1.75, 4.1]], 0.8)
    band(8.94, 1.5)
    drum(8.94 + 0.24 / u, [[1.75, 0], [1.4, 2.4], [0.05, 3.4]], 0.85)
    // a carved panel over the way in, with the mountain's three strokes
    cut.box(p.x, y + 0.8, p.z + 2.02, 1.7, 3.6, 0.35, { lean: 0.06 })
    for (let i = 0; i < 3; i++) s.on('glow').box(p.x, y + 1.6 + i * 0.7, p.z + 2.18, 1.1 - i * 0.34, 0.2, 0.08)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      cut.box(p.x + sx * 2.45, p.y + 0.7, p.z + sz * 2.45, 0.8, 1.5, 0.8, { lean: 0.1 })
      s.model.batch.fire(p.x + sx * 2.45, p.y + 2.15, p.z + sz * 2.45, 0.7, FIXED)
    }
  },
  // Black walls in two storeys, horned towers, slits of red light, a fire on the roof.
  flame(s, p, seed) {
    hall(s, p.x, p.y, p.z, p.w - 1, p.d - 1, 8, seed)
    hall(s, p.x, p.y + 7.8, p.z - 0.4, p.w - 5, p.d - 4, 5, seed + 5, false)
    const face = p.z + p.d / 2 - 0.5
    door(s, p.x, p.y, face, 1.4, 2.7)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      s.tower(p.x + sx * (p.w / 2 - 2), p.y, p.z + sz * (p.d / 2 - 2), sz > 0 ? 0 : Math.PI, { radius: 1.9, height: sz > 0 ? 11 : 14, seed: seed + 20 + sz })
    }
    for (const dx of [-3.1, 3.1]) for (let i = 0; i < 2; i++) {
      s.on('iron').box(p.x + dx, p.y + 2.4 + i * 2.6, face - 0.05, 0.62, 1.9, 0.3)
      s.on('glow').box(p.x + dx, p.y + 2.6 + i * 2.6, face + 0.08, 0.26, 1.5, 0.06)
    }
    s.on('iron').post(p.x, p.y + 12.7, p.z - 0.4, 8, [[0.7, 0], [0.5, 0.6], [1.5, 1.7], [1.6, 2]], { foot: 0.8 })
    s.on('glow').post(p.x, p.y + 14.55, p.z - 0.4, 8, [[1.35, 0], [1.2, 0.2]], { foot: 1 })
    s.model.batch.fire(p.x, p.y + 14.6, p.z - 0.4, 2.6, FIXED)
  },
  // A white cloister block under one very high round spire, with arches flying from it to the corners.
  gale(s, p, seed) {
    hall(s, p.x, p.y, p.z, p.w - 0.6, p.d - 0.6, 6, seed)
    // a porch before the wall's middle buttress
    const front = p.z + p.d / 2 - 0.3
    s.on('masonry').box(p.x, p.y, front, 4.4, 4.7, 2.4, { foot: 0.75 })
    s.on('cap').box(p.x, p.y + 4.7, front, 4.7, 1.3, 2.7, { lean: 1.2 })
    door(s, p.x, p.y, front + 1.25, 1.3, 2.5)
    s.tower(p.x, p.y, p.z, 0, { radius: 2.6, height: 20, seed: seed + 3 })
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        s.on('dressed').box(p.x + sx * 3.6, p.y + 5.9, p.z + sz * 3.6, 0.9, 3.4, 0.9, { lean: 0.05 })
        s.on('cap').box(p.x + sx * 3.6, p.y + 9.3, p.z + sz * 3.6, 1.1, 1.3, 1.1, { lean: 0.5 })
      }
      s.on(s.model.fort.faction === 'gale' ? 'masonry' : 'dressed').arch(p.x, p.y + 9.2, p.z + sx * 3.6, 3.6, 0.6, 0.6)
      s.on(s.model.fort.faction === 'gale' ? 'masonry' : 'dressed').arch(p.x + sx * 3.6, p.y + 9.2, p.z, 3.6, 0.6, 0.6, { yaw: Math.PI / 2 })
    }
  },
}

/** A row of icicles hanging from a ledge that runs along x. */
function icicles(s: Site, x0: number, x1: number, y: number, z: number, long: number): void {
  const n = Math.round((x1 - x0) / 0.42)
  for (let i = 0; i < n; i++) {
    const h = long * (0.35 + s.rnd() * 0.75)
    const r = 0.06 + h * 0.07
    const x = x0 + ((i + 0.5) / n) * (x1 - x0) + (s.rnd() - 0.5) * 0.2
    const ring = (rr: number, yy: number): P3[] => Array.from({ length: 5 }, (_, k) => [x + Math.sin((k / 5) * 6.283) * rr, yy, z + Math.cos((k / 5) * 6.283) * rr])
    s.on('ice').loft([ring(0.005, y - h), ring(r, y)], { foot: 1, lid: false })
  }
}

/** A round-bellied boat, stuck where the ice took it. */
function boat(s: Site, x: number, y: number, z: number, yaw: number, long: number): void {
  const sn = Math.sin(yaw)
  const cs = Math.cos(yaw)
  const roll = 0.09
  const at = (u: number, v: number, h: number): P3 => {
    const vv = v + h * roll
    return [x + u * cs + vv * sn, y + h - v * roll, z - u * sn + vv * cs]
  }
  const n = 10
  const rib = (i: number, inn: number): P3[] => {
    const t = (i / n) * 2 - 1
    const w = long * 0.17 * Math.pow(1 - Math.min(1, Math.abs(t)) ** 2.4, 0.7) + 0.05 - inn
    const sheer = 1.05 + Math.abs(t) ** 2.2 * 0.8
    const u = t * long * 0.5
    return [at(u, -w, sheer), at(u, -w * 0.8, 0.35), at(u, -w * 0.25, -0.25 + inn), at(u, w * 0.25, -0.25 + inn), at(u, w * 0.8, 0.35), at(u, w, sheer)]
  }
  const wood = s.on('timber')
  for (let i = 0; i < n; i++) {
    const [a, b] = [rib(i, 0), rib(i + 1, 0)]
    const [c, d] = [rib(i, 0.12), rib(i + 1, 0.12)]
    for (let k = 0; k < 5; k++) {
      const tone = k === 0 || k === 4 ? 0xffffff : 0xb8b0a8
      wood.face([a[k], a[k + 1], b[k + 1], b[k]], tone)
      wood.face([c[k], d[k], d[k + 1], c[k + 1]], 0x8a8078)
    }
    for (const k of [0, 5]) wood.face(k ? [a[k], c[k], d[k], b[k]].reverse() : [a[k], c[k], d[k], b[k]], 0xdad2c8)
    for (const k of [0, 5]) wood.face(k ? [a[k], c[k], d[k], b[k]] : [a[k], c[k], d[k], b[k]].reverse(), 0xdad2c8)
  }
  const foot = at(0.4, 0, 0)
  const head = at(0.4, 0, long * 0.75)
  wood.post(foot[0], foot[1], foot[2], 6, [[0.14, 0], [0.07, long * 0.75]], { tipX: head[0] - foot[0], tipZ: head[2] - foot[2] })
  const spar = at(0.4, 0, long * 0.56)
  wood.box(spar[0], spar[1], spar[2], 0.1, 0.1, long * 0.44, { yaw })
  s.on('cloth').box(spar[0], spar[1] - 0.42, spar[2], 0.26, 0.4, long * 0.4, { yaw, lean: 0.02 })
}

function basin(s: Site, p: Place): void {
  const kerb = 0.8
  for (const [x, z, w, d] of [
    [p.x, p.z + p.d / 2 - kerb / 2, p.w, kerb], [p.x, p.z - p.d / 2 + kerb / 2, p.w, kerb],
    [p.x - p.w / 2 + kerb / 2, p.z, kerb, p.d - kerb * 2], [p.x + p.w / 2 - kerb / 2, p.z, kerb, p.d - kerb * 2],
  ] as const) {
    s.on('masonry').box(x, p.y - 0.6, z, w, 1, d, { foot: 0.7 })
    s.on('cap').box(x, p.y + 0.4, z, w + 0.1, 0.14, d + 0.1)
  }
  const [w, d] = [p.w - kerb * 2, p.d - kerb * 2]
  const y = p.y + 0.12
  const ice = s.on('ice')
  const cells = 10
  for (let i = 0; i < cells; i++) for (let k = 0; k < cells; k++) {
    const x0 = p.x - w / 2 + (w * i) / cells
    const z0 = p.z - d / 2 + (d * k) / cells
    const tone = 0.62 + s.rnd() * 0.12
    ice.face([[x0, y, z0 + d / cells], [x0 + w / cells, y, z0 + d / cells], [x0 + w / cells, y, z0], [x0, y, z0]], 0x9cc8dc, [tone, tone, tone, tone])
  }
  // plates the frost pushed up, and boats it caught
  for (let i = 0; i < 16; i++) {
    const [px, pz] = [p.x + (s.rnd() - 0.5) * (w - 3), p.z + (s.rnd() - 0.5) * (d - 3)]
    const r = 0.6 + s.rnd() * 1.1
    ice.post(px, y - 0.12, pz, 5, [[r, 0], [r * 0.92, 0.2 + s.rnd() * 0.25]], { yaw: s.rnd() * 6, foot: 0.8, tipX: (s.rnd() - 0.5) * 0.5, tipZ: (s.rnd() - 0.5) * 0.5 })
  }
  const side = Math.sign(p.x)
  boat(s, p.x + side * 3.4, y + 0.1, p.z + 2.2, 0.35 * side + Math.PI / 2, 8)
  boat(s, p.x - side * 4.6, y + 0.05, p.z - 4, 1.1 * side, 5.6)
  ice.crystals(p.x + side * 7, y, p.z - 6.4, 2.6, 5, s.rnd)
  for (const k of [-1, 1]) {
    const px = p.x - side * (p.w / 2 - 0.4)
    s.on('dressed').box(px, p.y + 0.5, p.z + k * (p.d / 2 - 0.4), 0.8, 1.5, 0.8, { lean: 0.08 })
    s.on('glow').box(px, p.y + 2, p.z + k * (p.d / 2 - 0.4), 0.42, 0.5, 0.42, { lean: 0.06 })
    s.on('cap').box(px, p.y + 2.5, p.z + k * (p.d / 2 - 0.4), 0.8, 0.35, 0.8, { lean: 0.3 })
  }
}

function lava(s: Site, p: Place): void {
  const n = Math.max(1, Math.round(p.w / 2))
  const m = Math.max(1, Math.round(p.d / 2))
  const y = p.y + 0.16
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
    const x0 = p.x - p.w / 2 + (p.w * i) / n
    const z0 = p.z - p.d / 2 + (p.d * k) / m
    s.on('lava').face([[x0, y, z0 + p.d / m], [x0 + p.w / n, y, z0 + p.d / m], [x0 + p.w / n, y, z0], [x0, y, z0]])
  }
  // a kerb of black stone on the outer bank
  const kerb = (x: number, z: number, w: number, d: number): void => {
    s.on('masonry').box(x, p.y - 0.3, z, w, 0.8, d, { foot: 0.8, lean: 0.04 })
  }
  if (p.w > p.d) kerb(p.x, p.z + p.d / 2 - 0.22, p.w, 0.45)
  if (p.w <= p.d || Math.abs(p.x) > 10) kerb(Math.sign(p.x) * (Math.max(Math.abs(p.x - p.w / 2), Math.abs(p.x + p.w / 2)) - 0.22), p.z, 0.45, p.d)
  for (let i = 0; i < (p.w * p.d) / 7; i++) {
    s.on('masonry').rubble(p.x + (s.rnd() - 0.5) * (p.w - 1), y - 0.05, p.z + (s.rnd() - 0.5) * (p.d - 1), 0.1, 0.1, 1, 0.7, s.rnd, 0x6a5a58)
  }
}

function bank(s: Site, p: Place): void {
  const long = p.w > p.d
  const [w, d] = [p.w, p.d]
  s.on('masonry').box(p.x, p.y - 0.2, p.z, w, 0.85, d, { lean: 0.12, foot: 0.6 })
  s.on('ground').box(p.x, p.y + 0.6, p.z, w - 0.3, p.h - 0.6, d - 0.3, { lean: Math.min(w, d) * 0.29, color: 0x67713f, foot: 0.75 })
  // stakes along the crest, leaning toward the gate
  const n = Math.round((long ? w - 3 : d - 2) / 0.75)
  for (let i = 0; i < n; i++) {
    const k = ((i + 0.5) / n - 0.5) * (long ? w - 3.4 : d - 2.6)
    const [x, z] = long ? [p.x + k, p.z + 0.5] : [p.x, p.z + k]
    s.on('timber').post(x, p.y + p.h - 0.4, z, 5, [[0.13, 0], [0.12, 1.2 + s.rnd() * 0.3], [0.01, 1.75]], { tipZ: 0.75, yaw: s.rnd() * 6 })
  }
  s.on('masonry').rubble(p.x, p.y + p.h * 0.5, p.z + (long ? d * 0.33 : 0), w * 0.8, d * 0.2, 7, 0.7, s.rnd)
}

function forgeTower(s: Site, p: Place): void {
  const r = Math.min(p.w, p.d) / 2 - 0.2
  const { x, y, z, h } = p
  s.on('dressed').box(x, y - 0.1, z, p.w, 0.9, p.d, { foot: 0.7 })
  s.on('masonry').post(x, y + 0.8, z, 8, [[r, 0], [r * 0.94, 2.4], [r * 0.7, h * 0.55], [r * 0.56, h - 1.8]], { foot: 0.6 })
  for (const k of [0.3, 0.52, 0.74]) {
    const rr = r * (0.98 - k * 0.52)
    s.on('iron').post(x, y + h * k, z, 8, [[rr + 0.1, 0], [rr + 0.1, 0.34]], { foot: 0.9 })
  }
  s.on('cap').post(x, y + h - 1.1, z, 8, [[r * 0.5, 0], [r * 0.82, 0.7], [r * 0.82, 1.1]], { foot: 0.8 })
  s.on('glow').post(x, y + h - 0.35, z, 8, [[r * 0.72, 0], [r * 0.7, 0.05]], { foot: 1 })
  s.model.batch.fire(x, y + h - 0.35, z, r * 0.95, FIXED)
  // furnace mouths on all four sides
  for (let i = 0; i < 4; i++) {
    const yaw = (i * Math.PI) / 2
    const [ox, oz] = [Math.sin(yaw), Math.cos(yaw)]
    const at = r * 0.95
    s.on('iron').box(x + ox * at, y + 0.7, z + oz * at, 1.7, 2, 0.5, { yaw, lean: 0.06 })
    s.on('glow').box(x + ox * (at + 0.24), y + 0.95, z + oz * (at + 0.24), 1.05, 1.2, 0.08, { yaw })
    for (const k of [-0.28, 0, 0.28]) s.on('iron').box(x + ox * (at + 0.32) + oz * k, y + 0.9, z + oz * (at + 0.32) - ox * k, 0.08, 1.35, 0.06, { yaw })
  }
}

function monolith(s: Site, p: Place, yaw: number): void {
  s.on('dressed').box(p.x, p.y - 0.1, p.z, 1.6, 0.45, 1.6, { foot: 0.7 })
  s.on('masonry').box(p.x, p.y + 0.3, p.z, 1.35, p.h * 0.86, 0.95, { yaw, lean: 0.1, foot: 0.58 })
  s.on('masonry').box(p.x, p.y + 0.3 + p.h * 0.86, p.z, 1.15, p.h * 0.1, 0.75, { yaw, lean: 0.26 })
  // a lit sign on the side that looks at the middle
  const [ox, oz] = [-Math.sin(yaw), -Math.cos(yaw)]
  for (let i = 0; i < 3; i++) s.on('glow').box(p.x + ox * 0.46, p.y + p.h * 0.42 + i * 0.4, p.z + oz * 0.46, 0.75 - i * 0.22, 0.14, 0.1, { yaw })
}

/** Two piers and the arch between them, with a cedar beam and streamers. Drawn once, from the second pier. */
function windArch(s: Site, a: Place, b: Place): void {
  const x = (a.x + b.x) / 2
  const half = Math.abs(b.x - a.x) / 2
  for (const p of [a, b]) {
    s.on('dressed').box(p.x, p.y - 0.1, p.z, p.w, 0.7, p.d, { foot: 0.7 })
    s.on('masonry').box(p.x, p.y + 0.6, p.z, p.w - 0.25, p.h - 1.1, p.d - 0.25, { lean: 0.06, foot: 0.7 })
    s.on('cap').box(p.x, p.y + p.h - 0.5, p.z, p.w, 0.3, p.d)
  }
  const y = a.y + a.h - 0.2
  s.on(s.model.fort.faction === 'gale' ? 'masonry' : 'dressed').arch(x, y, a.z, half, 0.75, 0.95, { stones: 17 })
  s.on('timber').box(x, y - 0.55, a.z, half * 2 + 2.4, 0.34, 0.34)
  const n = Math.round(half * 2)
  for (let i = 0; i < n; i++) {
    const k = ((i + 0.5) / n - 0.5) * (half * 2 - 1.4)
    s.on('cloth').box(x + k, y - 1.35 - (i % 2) * 0.3, a.z, 0.34, 0.8 + (i % 2) * 0.3, 0.03, { color: i % 2 ? 0xffffff : 0xe8b070 })
  }
}

/** Every block of a fortress. */
export function buildBlocks(model: Model): void {
  const { fort } = model
  const site = new Site(model, 'blocks', 'court')
  const heart = new Site(model, 'keep', 'inner')
  for (const b of fort.blocks) {
    const prefab = HOUSE[b.look]
    const p = placeOf(b)
    if (prefab) house(model, b, prefab)
    else if (b.look === 'keep') KEEPS[fort.faction](heart, p, seedOf(b.id + fort.id))
    else if (b.look === 'harbor-basin') basin(site, p)
    else if (b.look === 'lava-channel') lava(site, p)
    else if (b.look === 'earth-bank') bank(site, p)
    else if (b.look === 'forge-tower') forgeTower(site, p)
    else if (b.look === 'monolith') monolith(heart, p, b.yaw)
    else if (b.look === 'spire') heart.tower(p.x, p.y, p.z, 0, { radius: 1.8, height: b.height, seed: seedOf(b.id) })
    else if (b.look === 'frost-pylon') {
      heart.on('dressed').box(p.x, p.y - 0.1, p.z, p.w, 0.7, p.d, { foot: 0.7 })
      heart.on('ice').crystals(p.x, p.y + 0.5, p.z, b.height * 0.8, 6, heart.rnd)
    } else if (b.look === 'arch-pier' && b.id.endsWith('-b')) {
      const other = fort.blocks.find((q) => q.id === `${b.id.slice(0, -1)}a`)!
      windArch(site, placeOf(other), p)
    }
  }
  site.done()
  heart.done()
}

/** What a faction adds to a gatehouse of its own. */
export function dressGate(model: Model, gate: Destructible, fort: EnemyFortress): void {
  const s = new Site(model, `dress-${gate.id}`, gate.ring === 'outer' ? 'front' : 'inner')
  const half = (gate.box.maxX - gate.box.minX) / 2
  const thick = gate.box.maxZ - gate.box.minZ
  const face = gate.box.maxZ
  const deck = gate.height * 1.5
  const { y } = gate
  const outer = gate.ring === 'outer'
  if (fort.faction === 'tide') {
    icicles(s, -half * 0.94, half * 0.94, y + deck - 0.7, face + 0.92, outer ? 1.6 : 1)
    icicles(s, -half * 0.9, half * 0.9, y + gate.height * 0.96, face + 0.86, 0.7)
    for (const side of [-1, 1]) {
      s.on('ice').crystals(side * (half + thick * 1.75), y, face + (outer ? 1.6 : 2.3), outer ? 4.6 : 2.4, 6, s.rnd)
      if (outer) s.on('ice').crystals(side * (half + thick * 0.35), y, face + 3.1, 1.9, 4, s.rnd)
    }
  } else if (fort.faction === 'flame') {
    for (const side of [-1, 1]) {
      const x = side * (half + 0.24)
      s.on('iron').box(x, y, face + 0.78, 0.62, gate.height * 0.62, 0.3)
      s.on('glow').box(x, y + 0.4, face + 0.95, 0.2, gate.height * 0.54, 0.05)
    }
    s.on('glow').box(0, y + deck - 0.62, face + 0.84, half * 1.86, 0.16, 0.06)
    for (let i = 0; i < 9; i++) s.on('iron').post(((i - 4) / 4) * half * 0.9, y + deck - 0.9, face + 0.72, 4, [[0.12, 0], [0.01, 1.1]], { tipZ: 1.1, foot: 0.8 })
  } else if (fort.faction === 'gale') {
    const at = y + deck + 1.4
    const r = half * 0.72
    for (const side of [-1, 1]) s.on('dressed').box(side * r, y + deck - 0.1, gate.z, 0.95, 1.6, 0.95, { foot: 0.8 })
    s.on(s.model.fort.faction === 'gale' ? 'masonry' : 'dressed').arch(0, at, gate.z, r, 0.85, 0.9, { stones: 19 })
    s.on(s.model.fort.faction === 'gale' ? 'masonry' : 'dressed').arch(0, at, gate.z, r * 0.62, 0.35, 0.5, { stones: 13 })
    s.on('timber').box(0, at - 0.15, gate.z, r * 2 + 2, 0.32, 0.36)
    for (let i = -2; i <= 2; i++) s.on('iron').post(i * r * 0.24, at - 0.95, gate.z, 6, [[0.2, 0], [0.16, 0.45], [0.04, 0.8]], { foot: 0.8 })
  } else {
    for (const side of [-1, 1]) {
      const x = side * (half + thick * 1.95)
      const z = face + (outer ? 1.5 : 1.9)
      const h = gate.height * (outer ? 0.95 : 0.55)
      if (!outer) continue
      s.on('dressed').box(x, y - 0.1, z, 2.1, 0.6, 2.1, { foot: 0.7 })
      s.on('masonry').box(x, y + 0.5, z, 1.7, h, 1.5, { lean: 0.18, foot: 0.58 })
      for (let i = 0; i < 3; i++) s.on('glow').box(x, y + h * 0.5 + i * 0.5, z + 0.68, 0.95 - i * 0.28, 0.16, 0.12)
    }
  }
  s.done()
}

/** Frost on the tide's walls, embers on the flame's: small things along the outer ring. */
export function dressRing(model: Model, fort: EnemyFortress): void {
  if (fort.faction !== 'tide') return
  for (const w of fort.walls) {
    if (w.ring !== 'outer' || w.outZ <= 0) continue
    const s = new Site(model, `frost-${w.id}`, 'front', w.id)
    const inn = WALLS.gateHalf + 5
    const x0 = w.box.minX > 0 ? Math.max(w.box.minX, inn) : w.box.minX
    const x1 = w.box.maxX < 0 ? Math.min(w.box.maxX, -inn) : w.box.maxX
    icicles(s, x0 + 0.4, x1 - 0.4, w.height - 0.05, w.box.maxZ + 0.42, 1.2)
    s.on('ice').crystals(x0 + (x1 - x0) * (0.25 + s.rnd() * 0.5), 0, w.box.maxZ + 0.6, 2.4, 5, s.rnd)
    s.done()
  }
}
