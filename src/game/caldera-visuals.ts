// Look plan Step 88: Kagami Caldera's Mirror Shrine island and the four causeways (built from `world.ts` on a map with
// a `lake`). The island: rocks round its beach, the small shrine hall (stone platform, red pillars, plaster back,
// a tiled curved roof with Step 72's tiles), the bronze mirror on its altar, a torii at the south landing and stone
// lanterns. The cedar is `nature.ts` `SHRINE_TREE` (the map's `look.shrineTree`). Each causeway is dressed in its
// city's style along the raised ground `caldera.ts` `lakeGround` makes: Air a light plank bridge on piers with
// rails, Fire black basalt slabs with warm vents, Earth a paved stone causeway with kerbs and lanterns, Water
// stepping stones over the shallow (wading) causeway. Static meshes merged by material; colliders for the hall,
// torii posts and the bridge rails.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BASE_POS, FIELD_LIMIT, ORDER, ROAD_LIST, type ElementId } from './elements.ts'
import { HAZARDS, heightAt } from './terrain.ts'
import { Parts, box, place, roof, tint } from './city-geo.ts'
import { roofLook, woodLook } from './city-look.ts'
import { lanternMesh } from './road-props.ts'
import { risers } from './bases.ts'
import type { MapDef } from './map-defs.ts'
import { smokeMesh } from './smoke-visuals.ts'

type Lake = NonNullable<MapDef['lake']>

/** Every number of the island and causeway dressing. */
export const CALDERA_ART = {
  hall: { x: -4.2, z: 4.6, w: 5.6, d: 4.4, base: 0.6, pillar: 2.5, roofR: 4.4, roofH: 2.3 },
  colors: {
    stone: 0x8d877c,
    darkStone: 0x2d2b2a,
    lacquer: 0xa33424,
    plaster: 0xe7dfcd,
    roof: 0x3c4148,
    wood: 0x8a6a48,
    mirror: 0xd6b56a,
    vent: 0xff7a2a,
    pave: 0x9a948a,
  },
  torii: { r: 10.2, span: 3.6, tall: 3.9 },
  lanterns: { r: 9.6, angles: [45, 135, 225, 315] },
  rocks: 22,
  causeway: {
    /** where the dressing starts and ends along each line (m from the centre) */
    from: 11.5,
    to: 46,
    plank: 0.55,
    pierEvery: 4.2,
    railH: 1.0,
    slab: 0.95,
    vents: 4,
    lanternEvery: 9,
    stoneEvery: 1.35,
  },
  /** Step 90: Ashmark's east side: basalt column clusters (sites tried, kept, columns each, cluster radius, tallest),
   *  and the Ember Vent's plume on the rim behind the city (lit orange from below by its own embers) */
  east: {
    tries: 400,
    sites: 11,
    columns: [7, 15] as [number, number],
    radius: 3.2,
    tall: 5.5,
    roadClear: 14,
    vent: { x: -224, z: 36, h: 78, r: 5, alpha: 0.5 },
    color: 0x26231f,
  },
}

/** Step 91: the Thousand Steps' look and the quarry behind Stoneward. */
export const STEPS_ART = {
  wall: { seg: 2.2, thick: 0.6, color: 0x8a8476, moss: 0x5b6e45 },
  paddy: { color: 0x8eb0b8, opacity: 0.72, inset: 0.9, sideInset: 6 },
  quarry: { x: 0, z: -201, blocks: 16, spread: 16 },
}

/** Step 92: Galehorn's high north rim: granite crags, the Sky Arch, prayer-flag lines, clouds pouring over the rim. */
export const NORTH_ART = {
  crags: { sites: 14, color: 0xb3b0a6, alt: 0x9d9a91 },
  arch: { x: 0, z: 226, r: 15, tube: 3.4, sink: 3, color: 0xa8a497 },
  flags: { lines: 4, perLine: 14, colors: [0x3d6fb4, 0xf2efe6, 0xc8423a, 0x4c9a56, 0xe2b84a] },
  clouds: { cards: 7, from: -0.55, to: 0.55, r: 236, w: 70, h: 46, speed: 0.012, opacity: 0.55 },
}

/** Step 93: Tidecrest's west side: the Spillway through the rim's notch and over its lip, thin falls down the rim,
 *  wet dark stones and mist. Water is a flowing streak texture on ribbons (offset only, one material). */
export const WEST_ART = {
  spill: { from: 198, to: 276, width: 9, drop: 70 },
  falls: [
    { angle: Math.PI / 2 - 0.42, from: 252, to: 204, width: 2.2 },
    { angle: Math.PI / 2 + 0.38, from: 248, to: 203, width: 1.6 },
    { angle: Math.PI / 2 + 0.62, from: 244, to: 202, width: 1.3 },
  ],
  flow: 0.45,
  color: 0xdbeef2,
  opacity: 0.82,
  wetStones: 26,
  mist: 90,
}

/** Step 94.2: the sea of clouds below the rim (the far peaks are `skyline.ts`'s ridges standing through it). */
export const CLOUD_SEA = { y: 14, from: 262, to: 1300, base: 0xe9dfe3, tops: 0xffffff, repeat: 22, drift: 0.0016, opacity: 0.94 }

export interface CalderaLooks {
  colliders: { x: number; z: number; r: number }[]
  update(time: number): void
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

function rand(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildCaldera(scene: THREE.Scene, lake: Lake, steps: NonNullable<MapDef['steps']> = []): CalderaLooks {
  const A = CALDERA_ART
  const C = A.colors
  const colliders: CalderaLooks['colliders'] = []
  const stone = new Parts()
  const dark = new Parts()
  const wood = new Parts()
  const lacquer = new Parts()
  const plaster = new Parts()
  const roofs = new Parts()
  const glow = new Parts()
  const lanterns: { x: number; y: number; z: number; yaw: number }[] = []
  const r = rand(8811)

  // ---- the island: rocks round the beach ----
  for (let i = 0; i < A.rocks; i++) {
    const a = (i / A.rocks) * Math.PI * 2 + r() * 0.2
    const rr = lake.island - 0.5 + r() * 2.2
    const x = Math.sin(a) * rr
    const z = Math.cos(a) * rr
    // keep the causeway landings clear
    if (ORDER.some((id) => { const b = BASE_POS[id]; const d = Math.hypot(b.x, b.z); return Math.abs(x * (b.z / d) - z * (b.x / d)) < lake.causeway.half + 1 && x * b.x + z * b.z > 0 })) continue
    const s = 0.6 + r() * 1.1
    const g = new THREE.DodecahedronGeometry(s, 0)
    g.scale(1, 0.55 + r() * 0.3, 1 + r() * 0.4)
    g.rotateY(r() * 6)
    stone.add(place(tint(g, r() < 0.5 ? C.stone : 0x7b776e, { color: 0x56704a, y: -9, k: 0.6 }), x, heightAt(x, z) + s * 0.15, z))
  }

  // ---- the shrine hall: faces the centre post ----
  const H = A.hall
  const hy = heightAt(H.x, H.z)
  const yaw = Math.atan2(-H.x, -H.z)
  const hall = (g: THREE.BufferGeometry, lx: number, ly: number, lz: number) => {
    g.rotateY(yaw)
    const cx = Math.cos(yaw)
    const sx = Math.sin(yaw)
    g.translate(H.x + lx * cx + lz * sx, hy + ly, H.z - lx * sx + lz * cx)
    return g
  }
  stone.add(hall(tint(box(H.w + 1.2, H.base + 0.6, H.d + 1.2, 1.2), C.stone, { color: 0x5f7552, y: H.base, k: 0.4 }), 0, H.base / 2 - 0.3, 0))
  stone.add(hall(tint(box(2.2, 0.25, 1.1, 1), C.stone), 0, 0.1, H.d / 2 + 1.1))
  for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lacquer.add(hall(tint(new THREE.CylinderGeometry(0.17, 0.19, H.pillar, 10), C.lacquer), (px * H.w) / 2 - px * 0.3, H.base + H.pillar / 2, (pz * H.d) / 2 - pz * 0.3))
  // plaster back and sides (the front stays open toward the post)
  plaster.add(hall(tint(box(H.w - 0.6, H.pillar, 0.18, 1.2), C.plaster), 0, H.base + H.pillar / 2, -H.d / 2 + 0.3))
  for (const sx of [-1, 1]) plaster.add(hall(tint(box(0.18, H.pillar, H.d - 0.6, 1.2), C.plaster), (sx * H.w) / 2 - sx * 0.3, H.base + H.pillar / 2, 0))
  lacquer.add(hall(tint(box(H.w + 0.3, 0.32, H.d + 0.3, 1), C.lacquer), 0, H.base + H.pillar + 0.12, 0))
  const rf = roof(H.roofR, H.roofH, 0.3)
  rf.scale(1, 1, H.d / H.w)
  roofs.add(hall(tint(rf, C.roof), 0, H.base + H.pillar + 0.25, 0))
  // the altar and its round bronze mirror, facing out
  wood.add(hall(tint(box(1.6, 0.9, 0.7, 0.8), C.wood), 0, H.base + 0.45, -H.d / 2 + 1.1))
  const mirror = new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24).rotateX(Math.PI / 2)
  glow.add(hall(tint(mirror, C.mirror), 0, H.base + 1.45, -H.d / 2 + 1.05))
  colliders.push({ x: H.x, z: H.z, r: Math.max(H.w, H.d) / 2 + 0.3 })

  // ---- a torii at the south landing (Stoneward's causeway comes in here) ----
  const south = BASE_POS.earth
  {
    const d = Math.hypot(south.x, south.z)
    const ux = south.x / d
    const uz = south.z / d
    const tx = ux * A.torii.r
    const tz = uz * A.torii.r
    const ty = heightAt(tx, tz)
    const ty2 = Math.atan2(ux, uz)
    const s = A.torii.span / 2
    for (const sd of [-1, 1]) {
      const px = tx + uz * s * sd
      const pz = tz - ux * s * sd
      lacquer.add(place(tint(new THREE.CylinderGeometry(0.2, 0.24, A.torii.tall, 12), C.lacquer), px, heightAt(px, pz) + A.torii.tall / 2 - 0.1, pz))
      colliders.push({ x: px, z: pz, r: 0.35 })
    }
    lacquer.add(place(tint(box(A.torii.span + 0.9, 0.3, 0.36, 1), C.lacquer), tx, ty + A.torii.tall * 0.78, tz, ty2 + Math.PI / 2))
    dark.add(place(tint(box(A.torii.span + 1.8, 0.28, 0.5, 1), 0x1d1a18), tx, ty + A.torii.tall + 0.1, tz, ty2 + Math.PI / 2))
  }

  // ---- stone lanterns round the island ----
  for (const deg of A.lanterns.angles) {
    const a = (deg * Math.PI) / 180
    const x = Math.sin(a) * A.lanterns.r
    const z = Math.cos(a) * A.lanterns.r
    lanterns.push({ x, y: heightAt(x, z), z, yaw: a })
  }

  // ---- the causeways ----
  const W = A.causeway
  const steam: THREE.Vector3[] = []
  for (const id of ORDER as readonly ElementId[]) {
    const b = BASE_POS[id]
    const d = Math.hypot(b.x, b.z)
    const ux = b.x / d
    const uz = b.z / d
    // across the causeway (right of the way out)
    const ax = uz
    const az = -ux
    const yawOut = Math.atan2(ux, uz)
    const half = lake.causeway.half
    const at = (along: number, side: number) => ({ x: ux * along + ax * side, z: uz * along + az * side })
    const deck = (along: number) => heightAt(ux * along, uz * along)
    if (id === 'air') {
      // a light plank bridge on low piers, with rails
      for (let s = W.from; s < W.to; s += W.plank) {
        const p = at(s, 0)
        wood.add(place(tint(box(half * 2 - 0.4, 0.1, W.plank - 0.06, 1), r() < 0.5 ? C.wood : 0x9a7a55), p.x, deck(s) + 0.07, p.z, yawOut))
      }
      for (let s = W.from; s < W.to; s += W.pierEvery) {
        for (const sd of [-1, 1]) {
          const p = at(s, sd * (half - 0.35))
          const y = deck(s)
          wood.add(place(tint(new THREE.CylinderGeometry(0.13, 0.15, 2.4, 8), 0x5e4a36), p.x, y - 0.1, p.z))
          wood.add(place(tint(box(0.12, W.railH, 0.12, 1), 0x6e563e), p.x, y + W.railH / 2, p.z))
          colliders.push({ x: p.x, z: p.z, r: 0.25 })
        }
      }
      for (const sd of [-1, 1]) {
        const len = W.to - W.from
        const p = at((W.from + W.to) / 2, sd * (half - 0.35))
        wood.add(place(tint(box(0.1, 0.1, len, 1), 0x7e6446), p.x, deck((W.from + W.to) / 2) + W.railH, p.z, yawOut))
      }
    } else if (id === 'fire') {
      // black basalt slabs (hexagonal columns cut flush), warm vents between them
      for (let s = W.from; s < W.to; s += W.slab * 1.5) {
        for (let k = -1; k <= 1; k++) {
          const p = at(s + (k & 1 ? W.slab * 0.75 : 0), k * W.slab * 1.6)
          const hgt = 0.5 + r() * 0.25
          dark.add(place(tint(new THREE.CylinderGeometry(W.slab, W.slab, hgt, 6), r() < 0.5 ? C.darkStone : 0x3a3532), p.x, deck(s) - hgt / 2 + 0.05 + r() * 0.06, p.z))
        }
      }
      for (let i = 0; i < W.vents; i++) {
        const s = W.from + 4 + ((W.to - W.from - 8) * (i + 0.5)) / W.vents
        const p = at(s, (i % 2 ? 1 : -1) * (half - 0.6))
        glow.add(place(tint(new THREE.CircleGeometry(0.32, 10).rotateX(-Math.PI / 2), C.vent), p.x, deck(s) + 0.07, p.z))
        steam.push(v(p.x, deck(s) + 0.2, p.z))
      }
    } else if (id === 'earth') {
      // a paved stone causeway with kerbs and lanterns
      for (let s = W.from; s < W.to; s += 1.2) {
        const p = at(s, 0)
        stone.add(place(tint(box(half * 2 - 0.6, 0.12, 1.14, 1.2), r() < 0.5 ? C.pave : 0x8b857b), p.x, deck(s) + 0.05, p.z, yawOut))
      }
      for (const sd of [-1, 1]) {
        for (let s = W.from; s < W.to; s += 2.4) {
          const p = at(s + 1.2, sd * (half - 0.2))
          stone.add(place(tint(box(0.42, 0.45, 2.3, 1), 0x7d776d, { color: 0x5f7552, y: 0.1, k: 0.5 }), p.x, deck(s + 1.2) + 0.15, p.z, yawOut))
        }
        for (let s = W.from + 4; s < W.to - 2; s += W.lanternEvery) {
          const p = at(s, sd * (half + 0.7))
          lanterns.push({ x: p.x, y: heightAt(p.x, p.z), z: p.z, yaw: yawOut })
        }
      }
    } else {
      // stepping stones through the shallow water, two staggered rows
      const top = lake.surface + 0.16
      let k = 0
      for (let s = W.from; s < W.to; s += W.stoneEvery) {
        const p = at(s, (k++ % 2 ? 0.7 : -0.7) + (r() - 0.5) * 0.4)
        const rr = 0.62 + r() * 0.25
        const g = new THREE.CylinderGeometry(rr, rr * 1.15, 0.7, 9)
        g.rotateY(r() * 6)
        stone.add(place(tint(g, r() < 0.5 ? 0x6f6c66 : 0x7c7870, { color: 0x4d6a46, y: 0.2, k: 0.5 }), p.x, top - 0.35, p.z))
      }
    }
  }

  // ---- Step 90: the east side; Step 91: the Thousand Steps and the quarry ----
  buildEast(scene, colliders)
  buildSteps(scene, steps, stone)
  const north = buildNorth(scene, colliders, stone)
  const west = buildWest(scene, stone)
  const sea = buildCloudSea(scene)

  const meshes: THREE.Mesh[] = []
  const add = (parts: Parts, mat: THREE.Material, shadow = true) => {
    const m = parts.mesh(mat, shadow)
    if (!m) return
    m.userData.onTerrain = true
    m.name = 'caldera'
    scene.add(m)
    meshes.push(m)
  }
  add(stone, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }))
  add(dark, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }))
  add(wood, woodLook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })))
  add(lacquer, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }))
  add(plaster, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
  add(roofs, roofLook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide })))
  add(glow, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.6, emissive: 0xff7a2a, emissiveIntensity: 0.6 }), false)
  if (lanterns.length) lanternMesh(scene, lanterns)
  const wind = { value: 0 }
  if (steam.length) scene.add(risers('vent-steam', steam, 50, 0xd9d2c8, { life: 4.5, rise: 2.6, spread: 0.8, size: 1.6, drift: 1.2 }, wind))
  return {
    colliders,
    update(time: number) {
      wind.value = time
      emberClock.wind.value = time
      north.update(time)
      west.update(time)
      sea.update(time)
    },
  }
}

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)))
  return Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t))
}

/** Step 90: basalt column clusters over Ashmark's slopes (and up the rim), and the Ember Vent. */
function buildEast(scene: THREE.Scene, colliders: CalderaLooks['colliders']): void {
  const E = CALDERA_ART.east
  const r = rand(9090)
  const fire = BASE_POS.fire
  const sites: { x: number; z: number }[] = []
  for (let i = 0; i < E.tries && sites.length < E.sites; i++) {
    // on Ashmark's side: within 60 deg of the line out to the city, between the shore and the rim's lower slope
    const a = Math.atan2(fire.x, fire.z) + (r() - 0.5) * 2.1
    const d = 66 + r() * 160
    const x = Math.sin(a) * d
    const z = Math.cos(a) * d
    if (Math.hypot(x - fire.x, z - fire.z) < 44 + 8) continue
    if (ROAD_LIST.some((rd) => segDist(x, z, rd.x1, rd.z1, rd.x2, rd.z2) < E.roadClear)) continue
    if (HAZARDS.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + 7)) continue
    if (sites.some((s) => Math.hypot(x - s.x, z - s.z) < 18)) continue
    if (d > FIELD_LIMIT - 8 && d < FIELD_LIMIT + 10) continue
    sites.push({ x, z })
  }
  const geo = new THREE.CylinderGeometry(0.55, 0.6, 1, 6)
  geo.translate(0, 0.5, 0)
  const mats: THREE.Matrix4[] = []
  const cols: THREE.Color[] = []
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  for (const s of sites) {
    const n = E.columns[0] + Math.floor(r() * (E.columns[1] - E.columns[0]))
    for (let k = 0; k < n; k++) {
      const a = r() * Math.PI * 2
      const rr = Math.sqrt(r()) * E.radius
      const x = s.x + Math.sin(a) * rr
      const z = s.z + Math.cos(a) * rr
      // tallest in the middle, broken tops
      const tall = E.tall * (0.35 + 0.65 * (1 - rr / E.radius)) * (0.6 + r() * 0.5)
      q.setFromAxisAngle(up, r() * 1.05)
      mats.push(new THREE.Matrix4().compose(v(x, heightAt(x, z) - 0.4, z), q, v(1 + r() * 0.3, tall + 0.4, 1 + r() * 0.3)))
      cols.push(new THREE.Color(E.color).offsetHSL(0, 0, (r() - 0.5) * 0.06))
    }
    if (Math.hypot(s.x, s.z) < FIELD_LIMIT) colliders.push({ x: s.x, z: s.z, r: E.radius * 0.8 })
  }
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.05, flatShading: true }), mats.length)
  mats.forEach((m, i) => {
    mesh.setMatrixAt(i, m)
    mesh.setColorAt(i, cols[i])
  })
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.userData.onTerrain = true
  mesh.name = 'caldera-basalt'
  scene.add(mesh)
  // the Ember Vent: a tall pale steam plume on the rim, with orange embers lighting its foot
  const V = E.vent
  const vy = heightAt(V.x, V.z)
  const plume = smokeMesh([{ x: V.x, y: vy, z: V.z, h: V.h, r: V.r, dark: 0.02, alpha: V.alpha }])
  if (plume) {
    plume.userData.onTerrain = true
    plume.name = 'ember-vent'
    scene.add(plume)
  }
  const foot = Array.from({ length: 10 }, (_, i) => v(V.x + Math.sin(i * 2.4) * V.r * 0.6, vy + 0.5, V.z + Math.cos(i * 2.4) * V.r * 0.6))
  emberClock.mesh = risers('ember-vent-glow', foot, 140, 0xff6a24, { life: 3.2, rise: 9, spread: 2.4, size: 0.9, drift: 1.4 }, emberClock.wind)
  scene.add(emberClock.mesh)
}

const emberClock: { wind: { value: number }; mesh: THREE.Mesh | null } = { wind: { value: 0 }, mesh: null }

/** Step 91: stone retaining walls along each step of the paddy terraces, water on each band, the quarry. */
function buildSteps(scene: THREE.Scene, steps: NonNullable<MapDef['steps']>, stone: Parts): void {
  const S = STEPS_ART
  const r = rand(9191)
  const water: THREE.BufferGeometry[] = []
  for (const t of steps) {
    const n = Math.floor((t.r1 - t.r0) / t.band)
    for (let b = 0; b < n; b++) {
      const rr = t.r0 + b * t.band
      // the riser at the band's inner edge (from the band below up to this one)
      if (b > 0) {
        const len = 2 * t.half * rr
        const segs = Math.max(2, Math.round(len / S.wall.seg))
        for (let k = 0; k < segs; k++) {
          const a = t.angle - t.half + ((k + 0.5) / segs) * 2 * t.half
          const x = Math.sin(a) * rr
          const z = Math.cos(a) * rr
          const lo = heightAt(Math.sin(a) * (rr - 1.2), Math.cos(a) * (rr - 1.2))
          const hi = heightAt(Math.sin(a) * (rr + 1.2), Math.cos(a) * (rr + 1.2))
          const hgt = Math.max(0.3, hi - lo) + 0.5
          const g = box((len / segs) * 1.04, hgt, S.wall.thick, 1.1)
          stone.add(place(tint(g, r() < 0.5 ? S.wall.color : 0x7c776b, { color: S.wall.moss, y: hgt * 0.5 - 0.2, k: 0.7 }), x, lo + hgt / 2 - 0.35, z, a))
        }
      }
      // the paddy's water, inset from its walls and the sector's blended sides
      const inner = rr + S.paddy.inset
      const outer = rr + t.band - S.paddy.inset
      const side = S.paddy.sideInset / rr
      const g = new THREE.RingGeometry(inner, outer, 24, 1, t.angle - t.half + side - Math.PI / 2, 2 * (t.half - side))
      g.rotateX(-Math.PI / 2)
      const y = heightAt(Math.sin(t.angle) * (rr + t.band / 2), Math.cos(t.angle) * (rr + t.band / 2)) + 0.07
      g.translate(0, y, 0)
      water.push(g.toNonIndexed())
    }
  }
  if (water.length) {
    const mesh = new THREE.Mesh(
      mergeGeometries(water) as THREE.BufferGeometry,
      new THREE.MeshStandardMaterial({ color: S.paddy.color, roughness: 0.06, metalness: 0.1, transparent: true, opacity: S.paddy.opacity, depthWrite: false }),
    )
    mesh.receiveShadow = true
    mesh.renderOrder = 1
    mesh.userData.onTerrain = true
    mesh.userData.noAO = true
    mesh.name = 'paddies'
    scene.add(mesh)
  }
  // the quarry behind Stoneward: cut blocks and a timber crane at the rim foot (outside the field)
  const Q = S.quarry
  for (let i = 0; i < Q.blocks; i++) {
    const x = Q.x + (r() - 0.5) * Q.spread * 2
    const z = Q.z + (r() - 0.5) * Q.spread * 0.6
    const w = 1 + r() * 1.6
    const h = 0.7 + r() * 1.1
    stone.add(place(tint(box(w, h, 0.8 + r(), 1), r() < 0.5 ? 0xa39b8a : 0x948c7c), x, heightAt(x, z) + h / 2 - 0.1, z, r() * 0.6))
  }
  const cy = heightAt(Q.x + 4, Q.z + 2)
  stone.add(place(tint(box(0.3, 7, 0.3, 1), 0x6b5236), Q.x + 4, cy + 3.4, Q.z + 2))
  stone.add(place(tint(box(5.5, 0.26, 0.26, 1), 0x6b5236), Q.x + 2, cy + 6.6, Q.z + 2, 0.3))
}

function cloudTexture(seed: number, fadeSides = true): THREE.Texture {
  const size = 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const r = rand(seed)
  for (let k = 0; k < 90; k++) {
    const x = r() * size
    const y = r() * size
    const rad = size * (0.05 + r() * 0.12)
    for (const dx of [-size, 0, size]) {
      // tile across so the texture can scroll
      const grad = g.createRadialGradient(x + dx, y, 0, x + dx, y, rad)
      grad.addColorStop(0, `rgba(255,255,255,${(0.18 + r() * 0.2).toFixed(3)})`)
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.fillRect(x + dx - rad, y - rad, rad * 2, rad * 2)
    }
  }
  if (!fadeSides) {
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    return t
  }
  // fade the card's left and right edges
  g.globalCompositeOperation = 'destination-in'
  const fade = g.createLinearGradient(0, 0, size, 0)
  fade.addColorStop(0, 'rgba(0,0,0,0)')
  fade.addColorStop(0.2, 'rgba(0,0,0,1)')
  fade.addColorStop(0.8, 'rgba(0,0,0,1)')
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = fade
  g.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapT = THREE.RepeatWrapping
  return t
}

/** Step 92: Galehorn's north side. */
function buildNorth(scene: THREE.Scene, colliders: CalderaLooks['colliders'], stone: Parts): { update(time: number): void } {
  const N = NORTH_ART
  const r = rand(9292)
  const air = BASE_POS.air
  // granite crags: on the upper north slope and the rim, off the roads and the city
  const rocks: { x: number; z: number; s: number }[] = []
  for (let i = 0; i < 300 && rocks.length < N.crags.sites; i++) {
    const a = Math.atan2(air.x, air.z) + (r() - 0.5) * 1.9
    const d = 120 + r() * 130
    const x = Math.sin(a) * d
    const z = Math.cos(a) * d
    if (Math.hypot(x - air.x, z - air.z) < 44 + 7) continue
    if (ROAD_LIST.some((rd) => segDist(x, z, rd.x1, rd.z1, rd.x2, rd.z2) < 12)) continue
    if (rocks.some((o) => Math.hypot(x - o.x, z - o.z) < 14)) continue
    if (Math.hypot(x, z) > FIELD_LIMIT - 8 && Math.hypot(x, z) < FIELD_LIMIT + 8) continue
    rocks.push({ x, z, s: 2 + r() * 3.5 })
  }
  for (const k of rocks) {
    const y = heightAt(k.x, k.z)
    for (let j = 0; j < 3; j++) {
      const g = new THREE.DodecahedronGeometry(k.s * (1 - j * 0.25), 0)
      g.scale(0.8 + r() * 0.4, 1.1 + r() * 0.8, 0.7 + r() * 0.4)
      g.rotateY(r() * 6)
      g.rotateZ((r() - 0.5) * 0.3)
      const ox = (r() - 0.5) * k.s
      const oz = (r() - 0.5) * k.s
      stone.add(place(tint(g, r() < 0.5 ? N.crags.color : N.crags.alt, { color: 0x7d8a6c, y: 0, k: 0.35 }), k.x + ox, y + k.s * 0.3, k.z + oz))
    }
    if (Math.hypot(k.x, k.z) < FIELD_LIMIT) colliders.push({ x: k.x, z: k.z, r: k.s * 0.9 })
  }
  // the Sky Arch: a weathered stone arch on the rim behind the city, facing the lake
  const A = N.arch
  const ay = Math.min(heightAt(A.x - A.r, A.z), heightAt(A.x + A.r, A.z)) - A.sink
  const arch = new THREE.TorusGeometry(A.r, A.tube, 9, 30, Math.PI)
  const pos = arch.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    // lumpy weathering, thicker at the feet
    const x = pos.getX(i)
    const y = pos.getY(i)
    const n = Math.sin(x * 0.9 + y * 1.3) * 0.35 + Math.sin(x * 2.3 - y * 1.7) * 0.18
    const k = 1 + n * 0.25 + (1 - Math.min(1, y / A.r)) * 0.3
    pos.setXYZ(i, x * (1 + (k - 1) * 0.15), y, pos.getZ(i) * k)
  }
  arch.computeVertexNormals()
  stone.add(place(tint(arch, A.color, { color: 0x6f7d60, y: A.r * 0.6, k: 0.3 }), A.x, ay, A.z))
  // prayer-flag lines between poles down the slope toward the city
  const F = N.flags
  const flagGeo: THREE.BufferGeometry[] = []
  for (let l = 0; l < F.lines; l++) {
    const a = Math.atan2(air.x, air.z) + (l - (F.lines - 1) / 2) * 0.32
    const d0 = 190
    const d1 = 214
    const p0 = { x: Math.sin(a) * d0, z: Math.cos(a) * d0 }
    const p1 = { x: Math.sin(a + 0.1) * d1, z: Math.cos(a + 0.1) * d1 }
    const y0 = heightAt(p0.x, p0.z) + 5
    const y1 = heightAt(p1.x, p1.z) + 5
    for (const [p, y] of [[p0, y0], [p1, y1]] as const) stone.add(place(tint(new THREE.CylinderGeometry(0.09, 0.11, 5.4, 6), 0x5a4632), p.x, y - 2.6, p.z))
    const len = Math.hypot(p1.x - p0.x, p1.z - p0.z)
    const yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z)
    for (let i = 0; i < F.perLine; i++) {
      const t = (i + 0.5) / F.perLine
      const sag = Math.sin(t * Math.PI) * 1.4
      const g = new THREE.PlaneGeometry(0.5, 0.62)
      g.translate(0, -0.33, 0)
      g.rotateY(yaw + Math.PI / 2)
      g.rotateZ((r() - 0.5) * 0.2)
      g.translate(p0.x + (p1.x - p0.x) * t, y0 + (y1 - y0) * t - sag, p0.z + (p1.z - p0.z) * t)
      flagGeo.push(tint(g.toNonIndexed(), F.colors[i % F.colors.length]))
    }
    const rope = new THREE.CylinderGeometry(0.02, 0.02, len, 4)
    rope.rotateX(Math.PI / 2)
    rope.rotateY(yaw)
    rope.translate((p0.x + p1.x) / 2, (y0 + y1) / 2 - 0.9, (p0.z + p1.z) / 2)
    stone.add(tint(rope, 0x3a3027))
  }
  if (flagGeo.length) {
    const flags = new THREE.Mesh(mergeGeometries(flagGeo) as THREE.BufferGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }))
    flags.userData.onTerrain = true
    flags.name = 'prayer-flags'
    scene.add(flags)
  }
  // clouds pouring over the rim behind the arch: cards lying down the outer rim slope, the texture flowing down
  const Cc = N.clouds
  const tex = cloudTexture(77)
  const cards: THREE.MeshBasicMaterial[] = []
  for (let i = 0; i < Cc.cards; i++) {
    const a = Math.atan2(air.x, air.z) + Cc.from + ((Cc.to - Cc.from) * i) / Math.max(1, Cc.cards - 1)
    const x = Math.sin(a) * Cc.r
    const z = Math.cos(a) * Cc.r
    const t = tex.clone()
    t.needsUpdate = true
    t.offset.y = r()
    const m = new THREE.MeshBasicMaterial({ map: t, color: 0xf3ece8, transparent: true, depthWrite: false, opacity: Cc.opacity, side: THREE.DoubleSide })
    const card = new THREE.Mesh(new THREE.PlaneGeometry(Cc.w, Cc.h), m)
    card.position.set(x, heightAt(x, z) + Cc.h * 0.25, z)
    card.rotation.order = 'YXZ'
    card.rotation.y = a
    card.rotation.x = -0.55
    card.renderOrder = 2
    card.name = 'rim-cloud'
    scene.add(card)
    cards.push(m)
  }
  return {
    update(time: number) {
      for (let i = 0; i < cards.length; i++) (cards[i].map as THREE.Texture).offset.y = (time * Cc.speed + i * 0.37) % 1
    },
  }
}

function streakTexture(): THREE.Texture {
  const w = 64
  const h = 256
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.fillStyle = 'rgba(255,255,255,0.35)'
  g.fillRect(0, 0, w, h)
  const r = rand(9393)
  for (let k = 0; k < 120; k++) {
    const x = r() * w
    const y = r() * h
    const len = 20 + r() * 80
    g.fillStyle = `rgba(255,255,255,${(0.3 + r() * 0.6).toFixed(2)})`
    g.fillRect(x, y, 1 + r() * 2, len)
    g.fillRect(x, y - h, 1 + r() * 2, len)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** A strip `width` wide along points (each with its own up, `lift` m over the ground unless `free`). */
function ribbon(pts: THREE.Vector3[], width: number): THREE.BufferGeometry {
  const pos: number[] = []
  const uv: number[] = []
  let run = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[Math.min(pts.length - 1, i + 1)]
    const o = pts[Math.max(0, i - 1)]
    const dx = q.x - o.x
    const dz = q.z - o.z
    const l = Math.hypot(dx, dz) || 1
    // across the flow, level
    const ax = dz / l
    const az = -dx / l
    if (i > 0) run += p.distanceTo(pts[i - 1])
    pos.push(p.x - ax * width * 0.5, p.y, p.z - az * width * 0.5, p.x + ax * width * 0.5, p.y, p.z + az * width * 0.5)
    uv.push(0, run / 8, 1, run / 8)
  }
  const idx: number[] = []
  for (let i = 0; i < pts.length - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Step 93: Tidecrest's west side. */
function buildWest(scene: THREE.Scene, stone: Parts): { update(time: number): void } {
  const W = WEST_ART
  const r = rand(9393)
  const parts: THREE.BufferGeometry[] = []
  const notch = Math.PI / 2
  const ox = Math.sin(notch)
  const oz = Math.cos(notch)
  // the Spillway: down the notch floor, then over the lip and down out of sight
  const spill: THREE.Vector3[] = []
  for (let d = W.spill.from; d <= W.spill.to; d += 3) spill.push(v(ox * d, heightAt(ox * d, oz * d) + 0.12, oz * d))
  const lip = spill[spill.length - 1]
  parts.push(ribbon(spill, W.spill.width).toNonIndexed())
  const fall: THREE.Vector3[] = []
  for (let k = 0; k <= 10; k++) {
    const t = k / 10
    fall.push(v(lip.x + ox * (2 + t * 10), lip.y - t * t * W.spill.drop, lip.z + oz * (2 + t * 10)))
  }
  const fg = ribbon(fall, W.spill.width * 1.1)
  parts.push(fg.toNonIndexed())
  // thin falls down the inner rim face
  for (const f of W.falls) {
    const pts: THREE.Vector3[] = []
    for (let d = f.from; d >= f.to; d -= 2) pts.push(v(Math.sin(f.angle) * d, heightAt(Math.sin(f.angle) * d, Math.cos(f.angle) * d) + 0.15, Math.cos(f.angle) * d))
    parts.push(ribbon(pts, f.width).toNonIndexed())
  }
  const tex = streakTexture()
  const mat = new THREE.MeshStandardMaterial({ map: tex, color: W.color, roughness: 0.15, transparent: true, opacity: W.opacity, depthWrite: false, side: THREE.DoubleSide })
  const water = new THREE.Mesh(mergeGeometries(parts) as THREE.BufferGeometry, mat)
  water.renderOrder = 2
  water.userData.onTerrain = true
  water.userData.noAO = true
  water.name = 'spillway'
  scene.add(water)
  // wet dark stones round the west slopes, mist at the lip and the falls' feet
  for (let i = 0; i < W.wetStones; i++) {
    const a = notch + (r() - 0.5) * 1.6
    const d = 150 + r() * 60
    const x = Math.sin(a) * d
    const z = Math.cos(a) * d
    if (Math.hypot(x - BASE_POS.water.x, z - BASE_POS.water.z) < 50) continue
    if (ROAD_LIST.some((rd) => segDist(x, z, rd.x1, rd.z1, rd.x2, rd.z2) < 6)) continue
    const s = 0.5 + r() * 1.3
    const g = new THREE.DodecahedronGeometry(s, 0)
    g.scale(1, 0.6, 1.2)
    stone.add(place(tint(g, 0x3d4340, { color: 0x3f6a3c, y: -9, k: 0.8 }), x, heightAt(x, z) + s * 0.2, z))
  }
  const mistAt = [lip, ...W.falls.map((f) => v(Math.sin(f.angle) * f.to, heightAt(Math.sin(f.angle) * f.to, Math.cos(f.angle) * f.to) + 0.4, Math.cos(f.angle) * f.to))]
  const clock = { value: 0 }
  scene.add(risers('spill-mist', mistAt, W.mist, 0xcfe0e4, { life: 4, rise: 3.2, spread: 3.2, size: 2.6, drift: 1.4 }, clock))
  return {
    update(time: number) {
      clock.value = time
      tex.offset.y = -((time * W.flow) % 1)
    },
  }
}

/** Step 94.2: a sea of clouds round the caldera, below the rim (one ring, a tiled cloud texture drifting). */
function buildCloudSea(scene: THREE.Scene): { update(time: number): void } {
  const S = CLOUD_SEA
  const tex = cloudTexture(4242, false)
  tex.repeat.set(S.repeat, S.repeat)
  const g = new THREE.RingGeometry(S.from, S.to, 96, 3)
  g.rotateX(-Math.PI / 2)
  // planar uvs from world x / z so the tiles are square everywhere on the ring
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / (2 * S.to) + 0.5, pos.getZ(i) / (2 * S.to) + 0.5)
  const m = new THREE.MeshBasicMaterial({ color: S.base, map: tex, transparent: true, opacity: S.opacity, depthWrite: false })
  // under the clouds' own puffs, a solid pale floor (no void showing through)
  const floor = new THREE.Mesh(g.clone(), new THREE.MeshBasicMaterial({ color: S.base }))
  floor.position.y = S.y - 3
  floor.name = 'cloud-floor'
  scene.add(floor)
  const sea = new THREE.Mesh(g, m)
  sea.position.y = S.y
  sea.renderOrder = 1
  sea.name = 'cloud-sea'
  scene.add(sea)
  return {
    update(time: number) {
      tex.offset.set(time * S.drift, time * S.drift * 0.4)
    },
  }
}
