// Look plan Step 88: Kagami Caldera's Mirror Shrine island and the four causeways (built from `world.ts` on a map with
// a `lake`). The island: rocks round its beach, the small shrine hall (stone platform, red pillars, plaster back,
// a tiled curved roof with Step 72's tiles), the bronze mirror on its altar, a torii at the south landing and stone
// lanterns. The cedar is `nature.ts` `SHRINE_TREE` (the map's `look.shrineTree`). Each causeway is dressed in its
// city's style along the raised ground `caldera.ts` `lakeGround` makes: Air a light plank bridge on piers with
// rails, Fire black basalt slabs with warm vents, Earth a paved stone causeway with kerbs and lanterns, Water
// stepping stones over the shallow (wading) causeway. Static meshes merged by material; colliders for the hall,
// torii posts and the bridge rails.
import * as THREE from 'three'
import { BASE_POS, ORDER, type ElementId } from './elements.ts'
import { heightAt } from './terrain.ts'
import { Parts, box, place, roof, tint } from './city-geo.ts'
import { roofLook, woodLook } from './city-look.ts'
import { lanternMesh } from './road-props.ts'
import { risers } from './bases.ts'
import type { MapDef } from './map-defs.ts'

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
}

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

export function buildCaldera(scene: THREE.Scene, lake: Lake): CalderaLooks {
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
    },
  }
}
