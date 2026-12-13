// The Long Road's small bases (Fortress Siege 10.18, docs/fortress-siege-plan.md "The Long Road"), drawn only from
// the features `outposts.ts` adds to `fortressFeatures`, by kind and id: the Border Tower (a stone watchtower, the
// guardhouse, the yard's stores), the Ford (the stream's water, the plank bridge, stones and reeds), the Twin Hill
// Forts (a ring of stakes round each hill, log steps up to the gate), the Walled Village (a stone-footed plaster
// wall under a tiled cap, roofed gates, corner watchtowers, thatched farmhouses, the square's well and stalls), the
// Legion Vanguard Camp (dark wall tents, the signal tower and its fire, a horse pen, drums and banners) and the
// wayside of the road (stone lanterns, markers, wrecked carts). The fences, the wooden forts and your camp are the
// outworks' (outworks-visuals.ts draws every `palisade`, `fort` and `camp`).
//
// Called from `buildFortress` with the castle's kit: each base is its own chunk `road-<base>` (a LOD: near, a merged
// far copy past `FORT_ART.far`, nothing past `FORT_ART.roadCull`), the wayside goes in `road-way-<n>` chunks. Glow is
// emissive only; fires are near only. Nothing here may run at module load (fortress-visuals.ts imports this file
// and this file imports it back), so the colour lists below are plain numbers.

import * as THREE from 'three'
import { LOOK, Sink, banner, brazier, bx, cyl, featureBlocker, frame, gable, hash, pick, rod, slateRoof, solid, solidLine, solidRect, tower } from './fortress-visuals.ts'
import { CANVAS, CHAR, EMBER, EMBER_CORE, RAW, ROPE, STONE_BALL, WOOD, campFire, cart, gy, nearOnly, type F, type WorksKit } from './outworks-visuals.ts'
import type { FortFeature, Pt } from './fortress.ts'
import { outsideValley, roadX, valleyWalls } from './outposts.ts'
import { heightAt, naturalHeight } from './terrain.ts'
import { smokeMesh, type Plume } from './smoke-visuals.ts'

const THATCH = [0x8b7650, 0x7d6a48, 0x96805a, 0x85704b]
const EARTH_WALL = [0xa89478, 0x9e8a6e, 0xb09c80]
const VILLAGE_PLASTER = [0xc9bea6, 0xbfb49b, 0xd2c8b1]
const TIMBER = [0x3e3024, 0x473628, 0x35291f]
const TENT = [0x2e2a33, 0x35303b, 0x2a2730]
const STREAM = 0x1d302d
const REED = [0x6f7a3e, 0x7f8446, 0x66703a, 0x8b844f]
const LANTERN_STONE = [0x8a8780, 0x7f7c76, 0x938f87]
const CLIFF_ROCK = [0x7a7264, 0x6d675c, 0x857c6c, 0x74695a, 0x8a8172]
const PADDY_WATER = 0x3a4a3c
const RICE = [0x7d8f3e, 0x8e9a46, 0x6f8238]
const BUND = [0x6a6040, 0x635a3c]

/** Which base a road feature belongs to (by id), for its chunk. */
function baseOf(id: string): string | null {
  if (id.startsWith('border')) return 'border'
  if (id.startsWith('ford')) return 'ford'
  if (id.startsWith('hill')) return 'hills'
  if (id.startsWith('village')) return 'village'
  if (id.startsWith('vanguard') || id === 'signal-tower') return 'vanguard'
  return null
}
const chunkOf = (base: string) => `road-${base}`

/** A frame at ground level under (x, z) facing (ox, oz), and how far to bury a footprint `w` x `d` on a slope. */
/** smoke columns found while drawing (world coordinates), made into one mesh at the end of `buildOutposts` */
let plumes: Plume[] = []
const _sv = new THREE.Vector3()
function plumeAt(m: THREE.Matrix4, x: number, y: number, z: number, p: Omit<Plume, 'x' | 'y' | 'z'>): void {
  _sv.set(x, y, z).applyMatrix4(m)
  plumes.push({ x: _sv.x, y: _sv.y, z: _sv.z, ...p })
}

function seat(x: number, z: number, w: number, d: number, ox: number, oz: number): { y: number; bury: number; m: THREE.Matrix4 } {
  const y = gy(x, z)
  let low = y
  const ux = oz
  const uz = -ox
  for (const a of [-1, 1]) for (const b of [-1, 1]) low = Math.min(low, gy(x + ux * a * w * 0.5 + ox * b * d * 0.5, z + uz * a * w * 0.5 + oz * b * d * 0.5))
  return { y, bury: y - low + 0.4, m: frame(x, y, z, ox, oz) }
}

/** A hipped roof (a pyramid squashed to w x d at the eaves), `H` tall, base at y = 0. */
function hipRoof(w: number, d: number, H: number, courses = 6): THREE.BufferGeometry {
  const R = (w / 2) * Math.SQRT2
  return slateRoof(R, H, 4, courses).scale(1, 1, d / w)
}

// ---------- 1. the Border Tower ----------

function guardhouse(s: Sink, ft: F<'building'>, seed: number): void {
  const ox = Math.sin(ft.yaw + Math.PI)
  const oz = Math.cos(ft.yaw + Math.PI)
  const { w, d, h } = ft
  const st = seat(ft.x, ft.z, w, d, ox, oz)
  s.at(st.m)
  const col = pick(LOOK.stone, seed)
  // a stone footing, timber-framed walls of dark plaster, a slate gable roof with a bone ridge
  s.add('stone', bx(w, 1.1 + st.bury, d).translate(0, (1.1 - st.bury) / 2, 0), col)
  s.add('plain', new THREE.BoxGeometry(w - 0.3, h - 1.1, d - 0.3).translate(0, 1.1 + (h - 1.1) / 2, 0), LOOK.plaster)
  for (let x = -w / 2 + 0.15; x <= w / 2; x += 2.45) {
    for (const z of [d / 2 - 0.1, -d / 2 + 0.1]) s.add('plain', new THREE.BoxGeometry(0.28, h - 1.1, 0.2).translate(x, 1.1 + (h - 1.1) / 2, z), pick(TIMBER, seed + x), false)
  }
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) s.add('plain', new THREE.BoxGeometry(0.2, h - 1.1, d - 0.2).translate(x, 1.1 + (h - 1.1) / 2, 0), pick(TIMBER, seed + x * 3), false)
  s.add('plain', new THREE.BoxGeometry(w + 0.1, 0.3, d + 0.1).translate(0, h - 0.15, 0), pick(TIMBER, seed + 2))
  // windows (some lit violet), the door
  for (const x of [-w * 0.3, w * 0.3]) {
    for (const [z, sd] of [[d / 2 - 0.12, 1], [-d / 2 + 0.12, -1]] as const) {
      const g = new THREE.BoxGeometry(1, 0.9, 0.1).translate(x, 2.6, z + sd * 0.05)
      if (hash(seed + x + sd) < 0.5) s.add('glow', g, LOOK.glow, true, 0.8)
      else s.add('plain', g, LOOK.slit, false)
    }
  }
  s.add('plain', new THREE.BoxGeometry(1.5, 2.3, 0.16).translate(0, 1.15 + 0.4, d / 2 + 0.05), pick(LOOK.wood, seed))
  s.add('plain', new THREE.BoxGeometry(1.9, 0.25, 0.3).translate(0, 2.75, d / 2 + 0.08), LOOK.boneDim, false)
  // two stone steps up to the door
  for (let i = 0; i < 2; i++) s.add('stone', bx(2.2, 0.4, 0.6).translate(0, 0.2 + i * 0.4 - 0.4, d / 2 + 0.9 - i * 0.5), col, false)
  const rh = d * 0.42
  s.add('plain', gable(w + 1.2, d + 1.5, rh).translate(0, h, 0), pick(LOOK.slate, seed))
  s.add('plain', new THREE.BoxGeometry(w + 1.3, 0.22, 0.3).translate(0, h + rh, 0), LOOK.boneDim, false)
  // a chimney at one end
  s.add('stone', bx(0.9, 2.4, 0.9).translate(w * 0.32, h + rh * 0.7, -d * 0.12), col)
  // a bench and a rack of spears by the door
  s.add('plain', new THREE.BoxGeometry(2.4, 0.12, 0.5).translate(-w * 0.3, 0.55, d / 2 + 0.6), pick(WOOD, seed + 1), false)
  for (const x of [-w * 0.3 - 1, -w * 0.3 + 1]) s.add('plain', new THREE.BoxGeometry(0.12, 0.55, 0.45).translate(x, 0.27, d / 2 + 0.6), pick(WOOD, seed + 2), false)
  for (let q = 0; q < 5; q++) {
    const x = w * 0.22 + q * 0.35
    s.add('plain', rod(x, 0, d / 2 + 0.25, x, 3.1, d / 2 + 0.55, 0.025, 4), 0x2b231d, false)
    s.add('plain', new THREE.ConeGeometry(0.04, 0.3, 4).translate(x, 3.25, d / 2 + 0.56), 0xb9bcc4, false)
  }
  s.add('plain', new THREE.BoxGeometry(2, 0.1, 0.1).translate(w * 0.22 + 0.7, 1.4, d / 2 + 0.4), pick(WOOD, seed + 4), false)
  s.world()
}

function borderTower(s: Sink, ft: F<'tower'>, yard: Pt, seed: number): void {
  // the castle's round tower, smaller, under a slate cone; a door and a banner facing the yard
  tower(s, ft.x, ft.z, ft.r, ft.h, true, seed)
  let ox = yard.x - ft.x
  let oz = yard.z - ft.z
  const l = Math.hypot(ox, oz) || 1
  ox /= l
  oz /= l
  const y = gy(ft.x + ox * ft.r, ft.z + oz * ft.r)
  s.at(frame(ft.x + ox * (ft.r * 1.1), y, ft.z + oz * (ft.r * 1.1), ox, oz))
  s.add('plain', new THREE.BoxGeometry(1.6, 2.6, 0.3).translate(0, 1.3, 0.05), pick(LOOK.wood, seed))
  s.add('plain', new THREE.BoxGeometry(2.1, 0.35, 0.4).translate(0, 2.75, 0.05), LOOK.bone, false)
  for (const x of [-0.95, 0.95]) s.add('plain', new THREE.BoxGeometry(0.3, 2.6, 0.4).translate(x, 1.3, 0.05), LOOK.boneDim, false)
  s.at(frame(ft.x + ox * (ft.r + 0.05), 0, ft.z + oz * (ft.r + 0.05), ox, oz))
  banner(s, 0, gy(ft.x, ft.z) + ft.h - 1.5, 0, 6, 2.2)
  s.world()
}

function borderYard(s: Sink, fs: readonly FortFeature[], seed: number): Pt | null {
  const fence = fs.filter((f) => f.k === 'palisade' && f.id.startsWith('border-fence')) as F<'palisade'>[]
  if (!fence.length) return null
  let x0 = Infinity
  let x1 = -Infinity
  let z0 = Infinity
  let z1 = -Infinity
  for (const f of fence) {
    for (const p of f.pts) {
      x0 = Math.min(x0, p.x)
      x1 = Math.max(x1, p.x)
      z0 = Math.min(z0, p.z)
      z1 = Math.max(z1, p.z)
    }
  }
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  s.world()
  // braziers either side of the south gap, a stack of stores, straw targets for the archers, a water trough
  nearOnly(s, (n) => {
    for (const side of [-1, 1]) {
      n.at(frame(cx + side * 6, 0, z0 + 1.6, 0, -1))
      brazier(n, 0, gy(cx + side * 6, z0 + 1.6), 0, 0.7)
    }
    n.world()
  })
  solidRect(x0 + 3.45, cz - 2.5, 1.5, 1, 0)
  for (let i = 0; i < 6; i++) {
    const x = x0 + 2.5 + (i % 3) * 0.95
    const z = cz - 3 + Math.floor(i / 3) * 1
    const y = gy(x, z)
    if (i % 2) s.add('plain', cyl(0.42, 0.38, 1.0, 10).translate(x, y + 0.5, z), pick(WOOD, seed + i * 3))
    else s.add('plain', bx(0.9, 0.8, 0.9).rotateY(hash(seed + i)).translate(x, y + 0.4, z), pick(RAW, seed + i))
  }
  for (let i = 0; i < 3; i++) {
    const x = x0 + 4 + i * 2.6
    const z = z1 - 3
    const y = gy(x, z)
    s.add('plain', rod(x, y - 0.3, z, x, y + 1.3, z, 0.08, 5), pick(WOOD, seed + i))
    s.add('plain', cyl(0.5, 0.5, 0.35, 12).rotateX(Math.PI / 2).translate(x, y + 1.45, z - 0.1), 0xc6ad6c)
    s.add('plain', new THREE.RingGeometry(0.16, 0.24, 14).translate(x, y + 1.45, z - 0.28), 0x8a2a20, false)
  }
  const tx = cx + 6
  const tz = cz + 6
  solidRect(tx, tz, 1.3, 0.45, 0)
  s.add('plain', bx(2.6, 0.5, 0.8).translate(tx, gy(tx, tz) + 0.25, tz), pick(WOOD, seed + 9))
  s.add('plain', new THREE.BoxGeometry(2.4, 0.05, 0.6).translate(tx, gy(tx, tz) + 0.46, tz), STREAM, false)
  return { x: cx, z: cz }
}

// ---------- 2. the Ford ----------

/** The stream's water: a strip along its line, a little below the banks, under the bridge too (hidden by its deck). */
function streamWater(ft: F<'stream'>): THREE.Mesh {
  const pos: number[] = []
  // wider than the floor: the water laps a little way up the cut's sides
  const hw = ft.w / 2 + 1.6
  for (let i = 0; i + 1 < ft.pts.length; i++) {
    const a = ft.pts[i]
    const b = ft.pts[i + 1]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.ceil(len / 4))
    const nx = -(b.z - a.z) / len
    const nz = (b.x - a.x) / len
    for (let j = 0; j < n; j++) {
      const p = [j / n, (j + 1) / n].map((t) => {
        const x = a.x + (b.x - a.x) * t
        const z = a.z + (b.z - a.z) * t
        // the cut is `depth` + 0.4 deep: the water stands `depth` deep over its floor
        const y = Math.min(naturalHeight(x + nx * hw, z + nz * hw), naturalHeight(x - nx * hw, z - nz * hw)) - 0.45
        return { x, z, y }
      })
      const A = [p[0].x + nx * hw, p[0].y, p[0].z + nz * hw]
      const B = [p[0].x - nx * hw, p[0].y, p[0].z - nz * hw]
      const C = [p[1].x + nx * hw, p[1].y, p[1].z + nz * hw]
      const D = [p[1].x - nx * hw, p[1].y, p[1].z - nz * hw]
      pos.push(...A, ...C, ...B, ...B, ...C, ...D)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute
  if (nrm.getY(0) < 0) {
    for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) [pos[i + 3 + k], pos[i + 6 + k]] = [pos[i + 6 + k], pos[i + 3 + k]]
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.computeVertexNormals()
  }
  g.computeBoundingSphere()
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: STREAM, roughness: 0.55, metalness: 0, envMapIntensity: 0.22 }))
  mesh.name = 'stream-water'
  mesh.receiveShadow = true
  return mesh
}

function fordBanks(s: Sink, ft: F<'stream'>, bridge: F<'bridge'> | undefined, seed: number): void {
  s.world()
  let n = seed
  for (let i = 0; i + 1 < ft.pts.length; i++) {
    const a = ft.pts[i]
    const b = ft.pts[i + 1]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const nx = -(b.z - a.z) / len
    const nz = (b.x - a.x) / len
    for (let d = 0; d < len; d += 2.2) {
      n += 1.13
      const x = a.x + ((b.x - a.x) * d) / len
      const z = a.z + ((b.z - a.z) * d) / len
      if (bridge && Math.abs(x - bridge.x) < bridge.w / 2 + 3) continue
      // reeds in tufts on both banks, a stone now and then in the water
      for (const side of [-1, 1]) {
        if (hash(n * side) < 0.45) continue
        const off = ft.w / 2 + 0.6 + hash(n * 3 + side) * 1.6
        const rx = x + nx * off * side
        const rz = z + nz * off * side
        const y = gy(rx, rz)
        const tuft = 3 + Math.floor(hash(n * 5 + side) * 4)
        for (let q = 0; q < tuft; q++) {
          const h = 0.8 + hash(n * 7 + q + side) * 0.9
          const dx = (hash(n * 11 + q) - 0.5) * 0.7
          const dz = (hash(n * 13 + q) - 0.5) * 0.7
          s.add('plain', new THREE.ConeGeometry(0.05, h, 3).translate(rx + dx, y + h / 2 - 0.1, rz + dz), pick(REED, n + q), false)
        }
      }
      if (hash(n * 17) < 0.22) {
        const off = (hash(n * 19) - 0.5) * ft.w * 0.8
        const sx = x + nx * off
        const sz = z + nz * off
        const r = 0.35 + hash(n * 23) * 0.5
        s.add('plain', new THREE.DodecahedronGeometry(r, 0).scale(1.3, 0.7, 1).translate(sx, naturalHeight(sx, sz) - 0.95 + r * 0.6, sz), pick(STONE_BALL, n), true)
      }
    }
  }
}

function fordBridge(s: Sink, ft: F<'bridge'>, seed: number): void {
  // along z (yaw 0): planks laid across, a gentle hump, two stringers under it, posts into the stream, rails. The
  // hump is the ground's own (fortress.ts `deckLift`, in heightAt), so the planks lie where everyone walks.
  const along = ft.len
  const count = Math.round(along / 0.42)
  const top = (z: number) => heightAt(ft.x, Math.max(ft.z - along / 2, Math.min(ft.z + along / 2, z))) + 0.03
  s.world()
  for (let i = 0; i < count; i++) {
    const z = ft.z - along / 2 + (i + 0.5) * (along / count)
    s.add('plain', bx(ft.w + (hash(seed + i) - 0.5) * 0.3, 0.12, 0.38).translate(ft.x + (hash(seed * 2 + i) - 0.5) * 0.15, top(z), z), pick(WOOD, seed + i * 1.7), i % 2 === 0)
  }
  const z0 = ft.z - along / 2
  const z1 = ft.z + along / 2
  const zm = ft.z
  for (const side of [-1, 1]) {
    const x = ft.x + side * (ft.w / 2 - 0.4)
    // stringers in two pieces (over the hump)
    s.add('plain', rod(x, top(z0) - 0.25, z0, x, top(zm) - 0.25, zm, 0.16, 6), pick(TIMBER, seed + side))
    s.add('plain', rod(x, top(zm) - 0.25, zm, x, top(z1) - 0.25, z1, 0.16, 6), pick(TIMBER, seed + side * 2))
    // posts down into the stream bed, and the rail posts with a rail
    for (const z of [ft.z - along * 0.2, ft.z + along * 0.2]) s.add('plain', rod(x, naturalHeight(x, z) - 1.6, z, x, top(z) - 0.2, z, 0.18, 6), pick(TIMBER, seed + z))
    const xr = ft.x + side * (ft.w / 2 - 0.1)
    const posts = 6
    let prev: { z: number; y: number } | null = null
    for (let q = 0; q < posts; q++) {
      const z = z0 + 0.3 + (q / (posts - 1)) * (along - 0.6)
      const y = top(z)
      s.add('plain', rod(xr, y - 0.1, z, xr, y + 1.05, z, 0.09, 5), pick(WOOD, seed + q + side))
      if (prev) s.add('plain', rod(xr, prev.y + 1, prev.z, xr, y + 1, z, 0.06, 5), pick(RAW, seed + q * 2 + side), false)
      prev = { z, y }
    }
  }
}

// ---------- 3. the Twin Hill Forts ----------

function hillStakes(s: Sink, hill: F<'hill'>, gateX: number, seed: number): void {
  s.world()
  const r = hill.r * 0.62
  const count = Math.round((Math.PI * 2 * r) / 1.1)
  let n = seed
  for (let i = 0; i < count; i++) {
    n += 1.7
    const a = (i / count) * Math.PI * 2 + (hash(n) - 0.5) * 0.04
    const ox = Math.sin(a)
    const oz = Math.cos(a)
    const x = hill.x + ox * r
    const z = hill.z + oz * r
    // the way up to the gate (south) stays open
    if (oz < 0 && Math.abs(x - gateX) < 4) continue
    // the ring is solid: a circle where the stakes lean out over the slope
    solid(x + ox * 0.7, z + oz * 0.7, 0.85)
    const y = gy(x, z)
    // crossed stakes leaning out and down the slope: a cheval-de-frise of sharpened poles
    for (const k of [-1, 1]) {
      const lean = 1.6 + hash(n * 3 + k) * 0.5
      const tx = x + ox * lean + oz * k * 0.6
      const tz = z + oz * lean - ox * k * 0.6
      const ty = y + 1.2 + hash(n * 5 + k) * 0.4
      s.add('plain', rod(x - ox * 0.4, y - 0.3, z - oz * 0.4, tx, ty, tz, 0.09, 5), pick(WOOD, n + k), k > 0)
      s.add('plain', new THREE.ConeGeometry(0.09, 0.35, 5).rotateX(Math.PI / 2).lookAt(new THREE.Vector3(ox, 0.35, oz)).translate(tx, ty, tz), pick(RAW, n), false)
    }
  }
}

function hillSteps(s: Sink, hill: F<'hill'>, fort: F<'fort'>, seed: number): void {
  s.world()
  const zTop = fort.z - fort.size / 2 - 1
  const zFoot = hill.z - hill.r - 2
  const x = fort.x
  for (let z = zFoot; z < zTop; z += 1.4) {
    const y = gy(x, z)
    s.add('plain', rod(x - 1.6, y + 0.1, z, x + 1.6, y + 0.1, z, 0.16, 6), pick(WOOD, seed + z), (Math.round(z) & 1) === 0)
    for (const side of [-1, 1]) s.add('plain', rod(x + side * 1.4, y - 0.3, z + 0.2, x + side * 1.4, y + 0.35, z + 0.2, 0.07, 4), pick(RAW, seed + z + side), false)
  }
}

// ---------- 4. the Walled Village ----------

function villageWall(s: Sink, gate: (sec: { ax: number; az: number; bx: number; bz: number }, ox: number, oz: number) => void, ft: F<'wall'>, seed: number): void {
  let cx = 0
  let cz = 0
  for (const sec of ft.sections) {
    cx += (sec.ax + sec.bx) / 2
    cz += (sec.az + sec.bz) / 2
  }
  cx /= ft.sections.length
  cz /= ft.sections.length
  const base = 1.8
  for (const sec of ft.sections) {
    const mx = (sec.ax + sec.bx) / 2
    const mz = (sec.az + sec.bz) / 2
    let ox = -(sec.bz - sec.az)
    let oz = sec.bx - sec.ax
    const l = Math.hypot(ox, oz)
    ox /= l
    oz /= l
    if (ox * (mx - cx) + oz * (mz - cz) < 0) {
      ox = -ox
      oz = -oz
    }
    if (sec.kind === 'opening') {
      gate(sec, ox, oz)
      continue
    }
    const len = Math.hypot(sec.bx - sec.ax, sec.bz - sec.az)
    const n = Math.max(1, Math.ceil(len / 6))
    const L = len / n
    const ux = (sec.bx - sec.ax) / len
    const uz = (sec.bz - sec.az) / len
    for (let i = 0; i < n; i++) {
      const px = sec.ax + ux * L * (i + 0.5)
      const pz = sec.az + uz * L * (i + 0.5)
      const st = seat(px, pz, L, ft.th + 1, ox, oz)
      s.at(st.m)
      const col = pick(LOOK.stone, seed + i * 1.3)
      const th = ft.th
      // a battered stone footing, plaster over it between timber posts, a tiled cap
      s.add('stone', bx(L + 0.02, base + st.bury, th + 0.7).translate(0, (base - st.bury) / 2, 0), col)
      const up = ft.h - base - 0.5
      s.add('plain', new THREE.BoxGeometry(L + 0.02, up, th).translate(0, base + up / 2, 0), pick(VILLAGE_PLASTER, seed + i))
      s.add('plain', new THREE.BoxGeometry(L + 0.02, 0.25, th + 0.12).translate(0, base + 0.12, 0), pick(TIMBER, seed + i), false)
      for (let x = -L / 2; x < L / 2 - 0.1; x += 2) {
        for (const z of [th / 2 + 0.04, -th / 2 - 0.04]) s.add('plain', new THREE.BoxGeometry(0.22, up, 0.1).translate(x, base + up / 2, z), pick(TIMBER, seed + x), false)
      }
      // loopholes (square and triangle) on the outside
      for (let x = -L / 2 + 1; x < L / 2; x += 2) {
        const tri = (Math.round(x + i) & 1) === 0
        const g = tri ? new THREE.CircleGeometry(0.22, 3).rotateZ(Math.PI / 2).translate(x, base + up * 0.55, th / 2 + 0.05) : new THREE.PlaneGeometry(0.34, 0.34).translate(x, base + up * 0.55, th / 2 + 0.05)
        s.add('plain', g, LOOK.slit, false)
      }
      s.add('plain', gable(L + 0.3, th + 1.3, 0.65).translate(0, ft.h - 0.5, 0), pick(LOOK.slate, seed + i))
      s.add('plain', new THREE.BoxGeometry(L + 0.32, 0.18, 0.3).translate(0, ft.h + 0.15, 0), LOOK.boneDim, false)
    }
  }
  s.world()
}

/** A roofed gate (a yakuimon) across an opening: two great posts, a tie beam, a small tiled roof, leaves open inward. */
function villageGate(s: Sink, sec: { ax: number; az: number; bx: number; bz: number }, ox: number, oz: number, h: number, seed: number): void {
  const mx = (sec.ax + sec.bx) / 2
  const mz = (sec.az + sec.bz) / 2
  const W = Math.hypot(sec.bx - sec.ax, sec.bz - sec.az)
  const y = Math.min(gy(sec.ax, sec.az), gy(sec.bx, sec.bz), gy(mx, mz))
  s.at(frame(mx, y, mz, ox, oz))
  const H = h + 1.4
  for (const side of [-1, 1]) {
    const x = side * (W / 2 + 0.1)
    s.add('plain', new THREE.BoxGeometry(0.6, H + 1, 0.6).translate(x, (H - 1) / 2, 0), pick(TIMBER, seed + side))
    // the back posts (a yakuimon has them inside) and the cross pieces to them
    s.add('plain', new THREE.BoxGeometry(0.35, H - 1.2 + 1, 0.35).translate(x, (H - 1.2 - 1) / 2, -1.6), pick(TIMBER, seed + side * 2), false)
    s.add('plain', new THREE.BoxGeometry(0.25, 0.3, 1.7).translate(x, H - 1.4, -0.8), pick(TIMBER, seed + side * 3), false)
    // an iron-strapped leaf swung back inside against the wall
    const lw = W / 2 - 0.2
    const hx = x - side * 0.35
    const m = new THREE.Matrix4().makeRotationY(side * -1.35)
    const leaf = new THREE.BoxGeometry(lw, H - 1.4, 0.16).translate((-side * lw) / 2, (H - 1.4) / 2, 0).applyMatrix4(m).translate(hx, 0, -0.35)
    s.add('plain', leaf, pick(LOOK.wood, seed + side))
    for (const hy of [0.8, H - 2.4]) {
      const band = new THREE.BoxGeometry(lw - 0.2, 0.16, 0.2).translate((-side * lw) / 2, hy, 0).applyMatrix4(m).translate(hx, 0, -0.35)
      s.add('plain', band, LOOK.iron, false)
    }
  }
  s.add('plain', new THREE.BoxGeometry(W + 1.6, 0.5, 0.5).translate(0, H - 0.25, 0), pick(TIMBER, seed + 7))
  s.add('plain', new THREE.BoxGeometry(W + 1.2, 0.35, 0.4).translate(0, H - 1.3, 0), pick(TIMBER, seed + 8), false)
  s.add('plain', gable(W + 3, 3.6, 1.2).translate(0, H, -0.6), pick(LOOK.slate, seed))
  s.add('plain', new THREE.BoxGeometry(W + 3.1, 0.22, 0.35).translate(0, H + 1.25, -0.6), LOOK.boneDim, false)
  // the Legion's banner hung from the tie beam on the outside, braziers at the posts
  banner(s, 0, H - 0.6, 0.3, 3, 1.8)
  nearOnly(s, (n) => {
    for (const side of [-1, 1]) {
      n.at(frame(mx + oz * side * (W / 2 + 1.6) + ox * 1.4, 0, mz - ox * side * (W / 2 + 1.6) + oz * 1.4, ox, oz))
      brazier(n, 0, y, 0, 0.6)
    }
  })
  s.world()
}

/** A square corner watchtower: stone base, timber body with plaster panels, a railed gallery, a hipped slate roof. */
function villageTower(s: Sink, ft: F<'tower'>, ox: number, oz: number, seed: number): void {
  const side = ft.r * 2
  const st = seat(ft.x, ft.z, side, side, ox, oz)
  s.at(st.m)
  const col = pick(LOOK.stone, seed)
  const sb = 3
  s.add('stone', bx(side + 0.6, sb + st.bury, side + 0.6).translate(0, (sb - st.bury) / 2, 0), col)
  const body = ft.h - sb
  s.add('plain', new THREE.BoxGeometry(side - 0.2, body, side - 0.2).translate(0, sb + body / 2, 0), pick(VILLAGE_PLASTER, seed))
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s.add('plain', new THREE.BoxGeometry(0.35, body, 0.35).translate((x * side) / 2 - x * 0.1, sb + body / 2, (z * side) / 2 - z * 0.1), pick(TIMBER, seed + x + z * 2))
  // the gallery round the top storey: floor, posts, a rail
  const gy0 = ft.h - 2.4
  s.add('plain', new THREE.BoxGeometry(side + 1.6, 0.2, side + 1.6).translate(0, gy0, 0), pick(TIMBER, seed + 3))
  for (let k = 0; k < 4; k++) {
    const rot = (k * Math.PI) / 2
    s.add('plain', new THREE.BoxGeometry(side + 1.6, 0.12, 0.12).translate(0, gy0 + 1, side / 2 + 0.75).rotateY(rot), pick(WOOD, seed + k), false)
    for (const x of [-side / 2 - 0.75, 0, side / 2 + 0.75]) s.add('plain', new THREE.BoxGeometry(0.12, 1, 0.12).translate(x, gy0 + 0.5, side / 2 + 0.75).rotateY(rot), pick(WOOD, seed + k + x), false)
    // a dark window each side, lit now and then
    const g = new THREE.BoxGeometry(0.9, 0.7, 0.1).translate(0, gy0 + 1.1, side / 2 - 0.05).rotateY(rot)
    if (hash(seed * 3 + k) < 0.4) s.add('glow', g, LOOK.glow, true, 0.8)
    else s.add('plain', g, LOOK.slit, false)
  }
  s.add('plain', hipRoof(side + 2.4, side + 2.4, 2.2, 5).translate(0, ft.h, 0), pick(LOOK.slate, seed))
  s.add('plain', cyl(0.05, 0.1, 1.4, 5).translate(0, ft.h + 2.6, 0), LOOK.iron, false)
  s.world()
}

/** A farmhouse (a minka): low walls of earth plaster in a dark timber frame under a deep thatched hip roof. */
function farmhouse(s: Sink, ft: F<'building'>, face: { x: number; z: number }, seed: number): void {
  const { w, d } = ft
  // a little turn from the feature's yaw, the front to `face`
  const a = Math.atan2(face.x, face.z) + ft.yaw
  const ox = Math.sin(a)
  const oz = Math.cos(a)
  const st = seat(ft.x, ft.z, w, d, ox, oz)
  s.at(st.m)
  const burnt = hash(seed * 7.7) < 0.25
  const wallH = ft.h * 0.5
  // the stone footing, then the walls
  s.add('stone', bx(w + 0.2, 0.5 + st.bury, d + 0.2).translate(0, (0.5 - st.bury) / 2, 0), pick(LOOK.stone, seed))
  s.add('plain', new THREE.BoxGeometry(w - 0.2, wallH, d - 0.2).translate(0, 0.5 + wallH / 2, 0), burnt ? pick(CHAR, seed) : pick(EARTH_WALL, seed))
  for (let x = -w / 2 + 0.1; x <= w / 2; x += 1.9) {
    for (const z of [d / 2 - 0.05, -d / 2 + 0.05]) s.add('plain', new THREE.BoxGeometry(0.24, wallH, 0.14).translate(x, 0.5 + wallH / 2, z), pick(TIMBER, seed + x), false)
  }
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) s.add('plain', new THREE.BoxGeometry(0.14, wallH, d - 0.1).translate(x, 0.5 + wallH / 2, 0), pick(TIMBER, seed + x * 3), false)
  s.add('plain', new THREE.BoxGeometry(w + 0.05, 0.26, d + 0.05).translate(0, 0.5 + wallH, 0), pick(TIMBER, seed + 2), false)
  // the door: a wide dark opening with a sliding panel half open; a window with bars, lit by a hearth (or not)
  s.add('plain', new THREE.BoxGeometry(1.8, 1.9, 0.1).translate(-w * 0.18, 0.5 + 0.95, d / 2 + 0.02), 0x1e1915, false)
  s.add('plain', new THREE.BoxGeometry(0.95, 1.9, 0.08).translate(-w * 0.18 - 0.5, 0.5 + 0.95, d / 2 + 0.09), pick(WOOD, seed), false)
  const win = new THREE.BoxGeometry(1.1, 0.6, 0.08).translate(w * 0.24, 0.5 + wallH * 0.6, d / 2 + 0.03)
  if (!burnt && hash(seed * 3.1) < 0.45) {
    s.add('glow', win, EMBER, true, 0.55)
    // a lit hearth: thin pale smoke from the smoke gable
    plumeAt(st.m, 0, 0.5 + wallH + 0.1 + ft.h * 0.85 * 0.72 + 0.7, 0, { h: 12, r: 0.35, dark: 0.1, alpha: 0.32 })
  }
  else s.add('plain', win, 0x1e1915, false)
  for (let q = 0; q < 4; q++) s.add('plain', new THREE.BoxGeometry(0.05, 0.6, 0.05).translate(w * 0.24 - 0.42 + q * 0.28, 0.5 + wallH * 0.6, d / 2 + 0.09), pick(TIMBER, seed + q), false)
  // the thatch: thick, its eaves low and deep; a smoke gable on top; a ridge of dark board
  const roofY = 0.5 + wallH + 0.1
  const H = ft.h * 0.85
  const thatch = burnt ? pick(CHAR, seed + 1) : pick(THATCH, seed)
  s.add('plain', hipRoof(w + 2.6, d + 2.6, H, 4).translate(0, roofY - 0.25, 0), thatch)
  s.add('plain', gable(w * 0.42, 1.4, 0.7).translate(0, roofY + H * 0.72, 0), burnt ? pick(CHAR, seed + 2) : pick(THATCH, seed + 2))
  s.add('plain', new THREE.BoxGeometry(w * 0.44, 0.16, 0.24).translate(0, roofY + H * 0.72 + 0.72, 0), pick(TIMBER, seed + 4), false)
  if (burnt) {
    // still smouldering: a dark column out of the fallen-in roof
    plumeAt(st.m, w * 0.1, roofY + H * 0.3, 0, { h: 26 + hash(seed * 5.3) * 14, r: 1.1, dark: 0.85, alpha: 0.6 })
    // a fallen beam and charred timber by the door
    s.add('plain', rod(w * 0.1, 0.1, d / 2 + 1.2, w * 0.5, 0.6, d / 2 + 0.3, 0.13, 5), pick(CHAR, seed + 5), false)
    s.add('plain', rod(-w * 0.45, 0.05, d / 2 + 1.6, -w * 0.05, 0.12, d / 2 + 2.2, 0.11, 5), pick(CHAR, seed + 6), false)
  } else {
    // a rain barrel and firewood stacked under the eaves
    s.add('plain', cyl(0.38, 0.34, 0.9, 10).translate(w / 2 + 0.4, 0.45, d / 2 - 0.6), pick(WOOD, seed + 3))
    for (let q = 0; q < 6; q++) s.add('plain', cyl(0.09, 0.09, 1, 5).rotateZ(Math.PI / 2).translate(-w / 2 - 0.55, 0.12 + Math.floor(q / 3) * 0.17, -d / 2 + 0.8 + (q % 3) * 0.2).rotateY(Math.PI / 2), pick(RAW, seed + q), false)
  }
  s.world()
}

function villageSquare(s: Sink, cx: number, cz: number, seed: number): void {
  s.world()
  // a well: a stone ring, a little roof on two posts, a bucket
  const wx = cx - 9
  const wz = cz + 6
  const wyy = gy(wx, wz)
  solid(wx, wz, 1.35)
  s.add('stone', cyl(1.1, 1.2, 1, 14).translate(wx, wyy + 0.3, wz), pick(LOOK.stone, seed))
  s.add('plain', new THREE.CircleGeometry(0.85, 14).rotateX(-Math.PI / 2).translate(wx, wyy + 0.55, wz), 0x0f1312, false)
  for (const side of [-1, 1]) s.add('plain', rod(wx + side * 1.05, wyy + 0.6, wz, wx + side * 1.05, wyy + 2.6, wz, 0.08, 5), pick(TIMBER, seed + side))
  s.add('plain', gable(2.8, 1.8, 0.6).translate(wx, wyy + 2.6, wz), pick(THATCH, seed))
  s.add('plain', rod(wx - 1.05, wyy + 2.2, wz, wx + 1.05, wyy + 2.2, wz, 0.07, 6), pick(WOOD, seed + 2), false)
  s.add('plain', cyl(0.18, 0.15, 0.3, 8).translate(wx + 0.6, wyy + 0.75, wz + 0.7), pick(WOOD, seed + 3), false)
  // market stalls along the south side of the square, abandoned: awnings on posts, baskets and bales
  for (let i = 0; i < 3; i++) {
    const x = cx + 9 + i * 4.2
    const z = cz - 8.5
    const y = gy(x, z)
    solidRect(x, z, 1.65, 1, 0)
    for (const [dx, dz] of [[-1.5, -0.8], [1.5, -0.8], [-1.5, 0.8], [1.5, 0.8]]) s.add('plain', rod(x + dx, y - 0.2, z + dz, x + dx, y + 2.2 - (dz > 0 ? 0.3 : 0), z + dz, 0.05, 4), pick(WOOD, seed + i + dx), false)
    s.add('plain', new THREE.BoxGeometry(3.3, 0.06, 2).rotateX(-0.15).translate(x, y + 2.05, z), pick(CANVAS, seed + i))
    s.add('plain', bx(3, 0.1, 1.2).translate(x, y + 0.85, z - 0.2), pick(WOOD, seed + i * 2), false)
    for (let q = 0; q < 3; q++) s.add('plain', cyl(0.28, 0.2, 0.3, 8).translate(x - 1 + q, y + 1.05, z - 0.2), pick(RAW, seed + q + i), false)
  }
  // rice bales stacked by the east wall of the square
  solidRect(cx + 5.6, cz + 9, 2, 0.45, 0)
  for (let i = 0; i < 7; i++) {
    const x = cx + 4 + (i % 4) * 0.95 - (i >= 4 ? -0.45 : 0)
    const z = cz + 9
    const y = gy(x, z) + 0.3 + (i >= 4 ? 0.55 : 0)
    s.add('plain', cyl(0.32, 0.32, 0.85, 8).rotateX(Math.PI / 2).translate(x, y, z), 0xc2a86e, i < 4)
  }
  // the Legion holds it: two banner poles either side of the road, a brazier
  for (const side of [-1, 1]) {
    const x = cx + side * 5
    const z = cz - 2
    const y = gy(x, z)
    s.add('plain', rod(x, y - 0.3, z, x, y + 7.5, z, 0.09, 6), LOOK.iron)
    s.add('plain', rod(x - 1.4, y + 7.3, z, x + 1.4, y + 7.3, z, 0.05, 4), LOOK.iron, false)
    s.at(frame(x, 0, z, 0, -1))
    banner(s, 0, y + 7.25, 0.08, 4.2, 2.4)
    s.world()
  }
  nearOnly(s, (n) => {
    n.at(frame(cx + 3, 0, cz + 3, 0, -1))
    brazier(n, 0, gy(cx + 3, cz + 3), 0, 0.8)
  })
  s.world()
}

// ---------- 5. the Legion Vanguard Camp ----------

/** A Legion wall tent: low cloth walls and a pitched roof of dark canvas on a bone-pale ridge pole, its door to `face`. */
function legionTent(s: Sink, ft: F<'building'>, seed: number): void {
  const ox = Math.sin(ft.yaw)
  const oz = Math.cos(ft.yaw)
  const { w, d, h } = ft
  // the ridge runs front to back: local z
  const st = seat(ft.x, ft.z, w, d, ox, oz)
  s.at(st.m)
  const wallH = h * 0.4
  const cloth = pick(TENT, seed)
  s.add('plain', new THREE.BoxGeometry(w, wallH + 0.3, d).translate(0, (wallH - 0.3) / 2, 0), cloth)
  const sh = new THREE.Shape()
  sh.moveTo(-w / 2 - 0.3, 0)
  sh.lineTo(w / 2 + 0.3, 0)
  sh.lineTo(0, h - wallH)
  sh.closePath()
  s.add('plain', new THREE.ExtrudeGeometry(sh, { depth: d + 0.4, bevelEnabled: false }).translate(0, wallH, -d / 2 - 0.2), pick(TENT, seed + 1))
  s.add('plain', rod(0, h + 0.02, -d / 2 - 0.5, 0, h + 0.02, d / 2 + 0.5, 0.07, 5), LOOK.boneDim, false)
  for (const z of [-d / 2 - 0.4, d / 2 + 0.4]) s.add('plain', rod(0, -0.2, z, 0, h + 0.3, z, 0.07, 5), LOOK.boneDim, false)
  // a band of bone cloth under the eaves, the door, the Hollow's ring over it
  s.add('plain', new THREE.BoxGeometry(w + 0.04, 0.22, d + 0.04).translate(0, wallH - 0.05, 0), LOOK.boneDim, false)
  s.add('plain', new THREE.PlaneGeometry(1.3, Math.min(2, wallH + 0.9)).translate(0, Math.min(2, wallH + 0.9) / 2, d / 2 + 0.03), 0x14111a, false)
  s.add('plain', new THREE.RingGeometry(0.28, 0.42, 16).translate(0, wallH + 0.55, d / 2 + 0.25), LOOK.bone, false)
  // guy ropes to pegs at the sides
  for (const side of [-1, 1]) for (const z of [-d / 3, d / 3]) s.add('plain', rod(side * (w / 2 + 0.3), wallH, z, side * (w / 2 + 1.5), -0.05, z, 0.015, 3), ROPE, false)
  s.world()
}

function signalTower(s: Sink, ft: F<'tower'>, seed: number): void {
  // four tall leaning posts, braces every few metres, a platform with a breastwork, the fire basket on top
  const base = gy(ft.x, ft.z)
  const top = base + ft.h - 1.5
  const P = ft.r * 0.7
  s.world()
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s.add('plain', rod(ft.x + dx * P * 1.4, base - 0.4, ft.z + dz * P * 1.4, ft.x + dx * P, top + 1.3, ft.z + dz * P, 0.18, 6), pick(WOOD, seed + dx * 3 + dz))
  const at = (dx: number, dz: number, t: number) => {
    const k = 1.4 - 0.4 * t
    return [ft.x + dx * P * k, base + (top - base) * t, ft.z + dz * P * k] as const
  }
  const sides: [number, number, number, number][] = [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]
  for (let lv = 0; lv < 3; lv++) {
    const t0 = lv / 3
    const t1 = (lv + 1) / 3
    for (const [ax, az, bx2, bz2] of sides) {
      const a = at(ax, az, t0)
      const b = at(bx2, bz2, t1)
      s.add('plain', rod(a[0], a[1], a[2], b[0], b[1], b[2], 0.06, 4), pick(RAW, seed + lv + ax), false)
      const c = at(ax, az, t1)
      s.add('plain', rod(c[0], c[1], c[2], b[0], b[1], b[2], 0.07, 4), pick(RAW, seed + lv * 2 + az), false)
    }
  }
  s.add('plain', bx(2 * P + 1, 0.2, 2 * P + 1).translate(ft.x, top - 0.1, ft.z), pick(WOOD, seed + 5))
  for (const [ox, oz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    s.at(frame(ft.x + ox * (P + 0.45), 0, ft.z + oz * (P + 0.45), ox, oz))
    s.add('plain', bx(2 * P + 1, 1, 0.12).translate(0, top + 0.5, 0), pick(WOOD, seed + ox + oz * 2))
  }
  s.world()
  // a ladder up the south face
  const lz = ft.z - P * 1.4 - 0.3
  for (const dx of [-0.3, 0.3]) s.add('plain', rod(ft.x + dx, base, lz - 0.6, ft.x + dx, top + 0.9, lz + 0.35, 0.05, 4), pick(RAW, seed + dx))
  for (let i = 1; i < 14; i++) {
    const t = i / 14
    const y = base + (top + 0.9 - base) * t
    const z = lz - 0.6 + 0.95 * t
    s.add('plain', rod(ft.x - 0.3, y, z, ft.x + 0.3, y, z, 0.035, 4), pick(RAW, seed + i), false)
  }
  // the fire basket: an iron cage on a stone hearth, a tall flame (it is the Legion's signal: violet heart, orange edge)
  s.add('plain', bx(1.6, 0.3, 1.6).translate(ft.x, top + 0.15, ft.z), pick(STONE_BALL, seed))
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    s.add('plain', rod(ft.x + Math.sin(a) * 0.55, top + 0.3, ft.z + Math.cos(a) * 0.55, ft.x + Math.sin(a) * 0.85, top + 1.3, ft.z + Math.cos(a) * 0.85, 0.04, 4), LOOK.iron, false)
  }
  s.add('plain', cyl(0.88, 0.88, 0.08, 12, true).translate(ft.x, top + 1.3, ft.z), LOOK.iron, false)
  plumes.push({ x: ft.x, y: top + 2.6, z: ft.z, h: 44, r: 1.2, dark: 1, alpha: 0.62 })
  s.add('glow', new THREE.ConeGeometry(0.85, 2.8, 8).translate(ft.x, top + 1.9, ft.z), EMBER, true, 1.4)
  s.add('glow', new THREE.ConeGeometry(0.5, 2.0, 7).translate(ft.x, top + 1.6, ft.z), LOOK.flame, true, 1.6)
  s.add('glow', new THREE.ConeGeometry(0.25, 1.1, 6).translate(ft.x, top + 1.25, ft.z), EMBER_CORE, false, 1.7)
}

function horsePen(s: Sink, x: number, z: number, seed: number): void {
  s.world()
  const hx = 3
  const hz = 4
  const corners: Pt[] = [{ x: x - hx, z: z - hz }, { x: x + hx, z: z - hz }, { x: x + hx, z: z + hz }, { x: x - hx, z: z + hz }]
  for (let i = 0; i < 4; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % 4]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.ceil(len / 2)
    for (let q = 0; q <= n; q++) {
      const px = a.x + ((b.x - a.x) * q) / n
      const pz = a.z + ((b.z - a.z) * q) / n
      s.add('plain', rod(px, gy(px, pz) - 0.3, pz, px, gy(px, pz) + 1.3, pz, 0.08, 5), pick(WOOD, seed + q + i), q % 2 === 0)
    }
    // the west side has a gap (the way in) in its rails; the rest of the fence is solid
    if (i === 3) solidLine(a.x, a.z, (a.x + b.x) / 2, (a.z + b.z) / 2 + 1, 0.3)
    else solidLine(a.x, a.z, b.x, b.z, 0.3)
    for (const hy of [0.55, 1.15]) {
      if (i === 3) {
        const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
        s.add('plain', rod(a.x, gy(a.x, a.z) + hy, a.z, m.x, gy(m.x, m.z) + hy, m.z + 1, 0.05, 4), pick(RAW, seed + hy), false)
      } else s.add('plain', rod(a.x, gy(a.x, a.z) + hy, a.z, b.x, gy(b.x, b.z) + hy, b.z, 0.05, 4), pick(RAW, seed + hy + i), false)
    }
  }
  // hay piles, a trough, a saddle on the rail
  for (let i = 0; i < 3; i++) {
    const px = x + 1.4 - i * 1.3
    const pz = z + 2.6
    s.add('plain', new THREE.SphereGeometry(0.8, 8, 5).scale(1, 0.55, 1).translate(px, gy(px, pz) + 0.15, pz), 0xb79a5a)
  }
  s.add('plain', bx(2.4, 0.45, 0.7).translate(x - 1.6, gy(x - 1.6, z - 2.5) + 0.22, z - 2.5), pick(WOOD, seed + 7))
  s.add('plain', new THREE.BoxGeometry(2.2, 0.04, 0.5).translate(x - 1.6, gy(x - 1.6, z - 2.5) + 0.43, z - 2.5), STREAM, false)
  s.add('plain', new THREE.BoxGeometry(0.6, 0.25, 0.7).translate(x + hx, gy(x + hx, z) + 1.25, z), 0x4a2e22, false)
}

function vanguardCamp(s: Sink, cx: number, cz: number, seed: number): void {
  s.world()
  campFire(s, cx - 7, cz + 4, seed + 1)
  campFire(s, cx + 6, cz - 8, seed + 2)
  // war drums on their stands by the zone, spear racks, the Legion's banners on tall poles at the way in
  for (const [dx, dz] of [[-4, -2], [-3, 1]]) {
    const x = cx + dx
    const z = cz + dz
    const y = gy(x, z)
    solid(x, z, 0.9)
    s.add('plain', cyl(0.75, 0.75, 1.1, 14).rotateZ(Math.PI / 2).translate(x, y + 1.1, z), 0x5a2a1e)
    for (const e of [-0.56, 0.56]) s.add('plain', new THREE.CircleGeometry(0.72, 14).rotateY((e * Math.PI) / 1.12).translate(x + e, y + 1.1, z), LOOK.bone, false)
    for (const e of [-0.4, 0.4]) s.add('plain', rod(x + e, y, z - 0.5, x + e, y + 0.8, z, 0.05, 4), pick(TIMBER, seed + e), false)
  }
  for (const [rx, rz, ry] of [[-10, -3, 0.4], [10, 4, -0.6]]) {
    const x = cx + rx
    const z = cz + rz
    const y = gy(x, z)
    solidRect(x, z, 1.45, 0.4, ry)
    s.at(frame(x, 0, z, Math.sin(ry), Math.cos(ry)))
    for (const lx of [-1.3, 1.3]) s.add('plain', bx(0.12, 1.4, 0.12).translate(lx, y + 0.7, 0), pick(TIMBER, seed + lx), false)
    s.add('plain', bx(2.8, 0.1, 0.1).translate(0, y + 1.25, 0), pick(TIMBER, seed + 4), false)
    for (let q = 0; q < 7; q++) {
      const lx = -1.15 + q * 0.38
      s.add('plain', rod(lx, y, -0.35, lx, y + 3.3, 0.08, 0.025, 4), 0x1d1a21, false)
      s.add('plain', new THREE.ConeGeometry(0.04, 0.3, 4).translate(lx, y + 3.45, 0.12), 0xb9bcc4, false)
    }
    s.world()
  }
  for (const side of [-1, 1]) {
    const x = cx + side * 4.5
    const z = cz - 26
    const y = gy(x, z)
    s.add('plain', rod(x, y - 0.3, z, x, y + 8, z, 0.09, 6), LOOK.iron)
    s.add('plain', rod(x - 1.4, y + 7.8, z, x + 1.4, y + 7.8, z, 0.05, 4), LOOK.iron, false)
    s.at(frame(x, 0, z, 0, -1))
    banner(s, 0, y + 7.75, 0.08, 4.6, 2.4)
    s.world()
  }
  // the commander's stores
  solidRect(cx - 12.05, cz + 10.5, 1.5, 1, 0)
  for (let i = 0; i < 6; i++) {
    const x = cx - 13 + (i % 3) * 0.95
    const z = cz + 10 + Math.floor(i / 3)
    const y = gy(x, z)
    if (i % 2) s.add('plain', cyl(0.42, 0.38, 1.0, 10).translate(x, y + 0.5, z), pick(WOOD, seed + i * 4))
    else s.add('plain', bx(0.9, 0.75, 0.9).rotateY(hash(seed + i * 9)).translate(x, y + 0.37, z), pick(RAW, seed + i * 4))
  }
}

// ---------- the wayside ----------

/** A stone lantern (a tōrō) by the road at world (x, z). */
function stoneLantern(s: Sink, x: number, z: number, seed: number): void {
  const y = gy(x, z)
  solid(x, z, 0.55)
  const c = pick(LANTERN_STONE, seed)
  s.add('plain', cyl(0.42, 0.5, 0.3, 6).translate(x, y + 0.1, z), c)
  s.add('plain', cyl(0.15, 0.18, 1.0, 8).translate(x, y + 0.75, z), c)
  s.add('plain', cyl(0.38, 0.3, 0.18, 6).translate(x, y + 1.33, z), c)
  s.add('plain', bx(0.46, 0.46, 0.46).translate(x, y + 1.65, z), c)
  s.add('plain', new THREE.BoxGeometry(0.2, 0.22, 0.5).translate(x, y + 1.66, z), 0x18161a, false)
  s.add('plain', new THREE.ConeGeometry(0.55, 0.4, 6).translate(x, y + 2.08, z), c)
  s.add('plain', new THREE.SphereGeometry(0.1, 6, 4).translate(x, y + 2.35, z), c, false)
}

/** A wooden road marker: a square post with a little roof, leaning a bit. */
function marker(s: Sink, x: number, z: number, seed: number): void {
  const y = gy(x, z)
  solid(x, z, 0.25)
  const lean = (hash(seed) - 0.5) * 0.25
  s.add('plain', rod(x, y - 0.4, z, x + lean, y + 1.9, z, 0.12, 4), pick(TIMBER, seed))
  s.add('plain', new THREE.ConeGeometry(0.32, 0.3, 4).rotateY(Math.PI / 4).translate(x + lean, y + 2.05, z), pick(WOOD, seed + 1), false)
}

function wayside(k: WorksKit, fs: readonly FortFeature[], free: (x: number, z: number, pad: number) => boolean, seed: number): void {
  const road = fs.find((f) => f.k === 'road') as F<'road'> | undefined
  if (!road || road.pts.length < 2) return
  const last = road.pts[road.pts.length - 1]
  // nothing by the road inside or right outside a base (its own art fills it)
  const bases = fs.filter((f) => f.k === 'zone' && f.line > 0 && f.line <= 5) as F<'zone'>[]
  const nearBase = (x: number, z: number) => bases.some((b) => Math.hypot(x - b.x, z - b.z) < 42)
  let n = seed
  let side = 1
  let dist = 0
  for (let i = 0; i + 1 < road.pts.length; i++) {
    const a = road.pts[i]
    const b = road.pts[i + 1]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (!len) continue
    const nx = (b.z - a.z) / len
    const nz = -(b.x - a.x) / len
    for (let d = 0; d < len; d += 6) {
      dist += 6
      // the citadel's own ground needs no road furniture
      const z = a.z + ((b.z - a.z) * d) / len
      if (z > last.z - 60) continue
      if (dist % 48 !== 0) continue
      n += 1.9
      side = -side
      const x = a.x + ((b.x - a.x) * d) / len + nx * side * (road.w / 2 + 2.2)
      const zz = z + nz * side * (road.w / 2 + 2.2)
      if (!free(x, zz, 2) || nearBase(x, zz)) continue
      const s = k.ch(`road-way-${Math.floor(zz / 120)}`)
      s.world()
      if (hash(n) < 0.55) stoneLantern(s, x, zz, n)
      else marker(s, x, zz, n)
      // now and then a wrecked cart a little off the road
      if (hash(n * 3.3) < 0.28) {
        const cx = x + nx * side * 5
        const cz = zz + nz * side * 5
        if (free(cx, cz, 6)) cart(s, cx, cz, hash(n * 5) * Math.PI * 2, true, n)
      }
    }
  }
}

// ---------- the valley: cliff rocks, paddies, farmsteads ----------

/** A lumpy boulder: an icosahedron pushed about by a hash, scaled to (sx, sy, sz). */
function boulder(sx: number, sy: number, sz: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  // the same corner shared by several triangles moves the same way (hash of its rounded position)
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 50) * 7.1 + Math.round(p.getY(i) * 50) * 3.3 + Math.round(p.getZ(i) * 50) * 1.7
    const f = 0.78 + hash(seed + k) * 0.4
    p.setXYZ(i, p.getX(i) * f * sx, p.getY(i) * f * sy, p.getZ(i) * f * sz)
  }
  g.computeVertexNormals()
  return g
}

/** Rock faces breaking out of the valley's cliffs: slabs and boulders up the slope, in chunks along the valley. */
function cliffRocks(k: WorksKit, seed: number): void {
  const walls = valleyWalls(2, 9)
  let n = seed
  for (const line of [walls.west, walls.east]) {
    for (const p of line) {
      n += 1.37
      // the citadel has its own cliffs
      if (p.z > -190) continue
      const side = Math.sign(p.x - roadX(p.z)) || 1
      const s = k.ch(`road-cliff-${side < 0 ? 'w' : 'e'}-${Math.floor(p.z / 120)}`)
      s.world()
      // an outcrop now and then (not a speckle of pebbles): a big slab or two with smaller rocks at their feet
      if (hash(n) < 0.45) continue
      // at the cliff's foot: higher up the in-game walls are too steep for a rock to sit
      const ox = p.x + side * (1 + hash(n * 3) * 4)
      const oz = p.z
      const count = 2 + Math.floor(hash(n * 19) * 4)
      for (let q = 0; q < count; q++) {
        const lead = q < 2
        const x = ox + side * (lead ? 0 : (hash(n * 23 + q) - 0.7) * 6)
        const z = oz + (hash(n * 5 + q) - 0.5) * (lead ? 6 : 10)
        if (outsideValley(x, z) > 18) continue
        const slab = lead && hash(n * 7 + q) < 0.6
        const big = lead ? 2.6 + hash(n * 11 + q) * 3.4 : 0.8 + hash(n * 11 + q) * 1.2
        const g = slab ? boulder(big * 1.5, big * 0.7, big, n + q) : boulder(big, big * 0.75, big * 0.9, n + q)
        g.rotateY(hash(n * 13 + q) * Math.PI * 2)
        // slabs lean with the slope, outward side up
        if (slab) g.rotateZ(-side * (0.3 + hash(n * 17 + q) * 0.3))
        // sunk into the slope: its middle at the lowest ground round it, so the downhill side never floats
        let low = gy(x, z)
        for (let a = 0; a < 8; a++) {
          const t = (a / 8) * Math.PI * 2
          low = Math.min(low, gy(x + Math.cos(t) * big, z + Math.sin(t) * big))
        }
        s.add('plain', g.translate(x, low + big * 0.05, z), pick(CLIFF_ROCK, n + q))
      }
    }
  }
}

export interface Plot {
  kind: 'paddy' | 'farm'
  x: number
  z: number
  /** half sizes (m), its yaw */
  hx: number
  hz: number
  yaw: number
}

/**
 * Where the valley's paddies and abandoned farmsteads lie (deterministic: the same features always give the same
 * plots). `free` says where the features already are (the bases, the road, the stream); plots keep 55 m from every
 * base's zone and to gentle ground. Also read by `plantBlocker`, so nothing grows in a paddy or a farmyard.
 */
export function valleyPlots(fs: readonly FortFeature[], free: (x: number, z: number, pad: number) => boolean): Plot[] {
  if (!fs.some((f) => f.k === 'road')) return []
  const zones = fs.filter((f) => f.k === 'zone' && f.line > 0 && f.line <= 5) as F<'zone'>[]
  const camp = fs.find((f) => f.k === 'camp') as F<'camp'> | undefined
  const out: Plot[] = []
  let n = 977
  const clear = (x: number, z: number, r: number) =>
    zones.every((b) => Math.hypot(x - b.x, z - b.z) > 55 + r) &&
    (!camp || Math.hypot(x - camp.x, z - camp.z) > camp.r + 30 + r) &&
    out.every((o) => Math.hypot(x - o.x, z - o.z) > Math.max(o.hx, o.hz) + r + 6) &&
    outsideValley(x, z) < -(r + 12) &&
    free(x, z, r * 2)
  const flat = (x: number, z: number, hx: number, hz: number, most: number) => {
    const c = gy(x, z)
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [1, 0], [0, -1], [-1, 0]]) if (Math.abs(gy(x + a * hx, z + b * hz) - c) > most) return false
    return true
  }
  for (let z = -735; z < -215; z += 22) {
    for (const side of [-1, 1]) {
      n += 2.3
      if (hash(n) < 0.35) continue
      const off = 22 + hash(n * 3) * 110
      const x = roadX(z) + side * off
      const farm = hash(n * 7) < 0.4
      const hx = farm ? 9 : 6 + hash(n * 5) * 3
      const hz = farm ? 8 : 4 + hash(n * 11) * 2
      const r = Math.hypot(hx, hz)
      if (!clear(x, z, r)) continue
      if (!flat(x, z, hx, hz, farm ? 2.5 : 0.45)) continue
      out.push({ kind: farm ? 'farm' : 'paddy', x, z, hx, hz, yaw: (hash(n * 13) - 0.5) * 0.3 })
    }
  }
  return out
}

/** A flooded paddy: low earth bunds round still water, rows of rice tufts (near only). */
function paddy(s: Sink, p: Plot, seed: number): void {
  const ox = Math.sin(p.yaw)
  const oz = Math.cos(p.yaw)
  let low = Infinity
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) low = Math.min(low, gy(p.x + (a * p.hx * oz + b * p.hz * ox), p.z + (-a * p.hx * ox + b * p.hz * oz)))
  // frame: local x across, z along the yaw
  s.at(frame(p.x, low, p.z, ox, oz))
  const W = p.hx * 2
  const D = p.hz * 2
  s.add('plain', new THREE.PlaneGeometry(W - 0.6, D - 0.6).rotateX(-Math.PI / 2).translate(0, 0.12, 0), PADDY_WATER)
  // the bunds: four low banks, tall enough to stand clear of the ground's ups and downs
  // rounded so they read as earth, not boards
  for (const [len, x, z, alongZ] of [[W + 1, 0, D / 2, false], [W + 1, 0, -D / 2, false], [D + 1, W / 2, 0, true], [D + 1, -W / 2, 0, true]] as const) {
    // a half-buried log of earth along local x, 1.2 m thick, turned to run along z for the side banks
    const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 6).rotateZ(Math.PI / 2).scale(len, 0.55, 1.2)
    if (alongZ) g.rotateY(Math.PI / 2)
    s.add('plain', g.translate(x, 0.02, z), pick(BUND, seed + x + z))
  }
  nearOnly(s, (nn) => {
    nn.at(frame(p.x, low, p.z, ox, oz))
    let q = seed
    // rice hills 1.05 m apart, two blades each (was 0.75 m and three: about 4x the triangles)
    for (let x = -W / 2 + 1; x < W / 2 - 0.6; x += 1.05) {
      for (let z = -D / 2 + 1; z < D / 2 - 0.6; z += 1.05) {
        q += 1.1
        if (hash(q) < 0.1) continue
        // a hill of rice: two blades crossed
        for (let b = 0; b < 2; b++) {
          const h = 0.45 + hash(q * 3 + b) * 0.3
          const a = (b / 2) * Math.PI + q
          nn.add('plain', new THREE.ConeGeometry(0.05, h, 3).rotateX(0.25).rotateY(a).translate(x, 0.12 + h / 2, z), pick(RICE, q + b), false)
        }
      }
    }
  })
  s.world()
}

/** An abandoned farmstead: a farmhouse (burnt or not), a broken fence round its yard, a stack of straw, a cart. */
function farmstead(s: Sink, p: Plot, seed: number): void {
  const house: F<'building'> = { k: 'building', line: 0, id: 'farm', kind: 'house', x: p.x - p.hx * 0.25, z: p.z + p.hz * 0.2, w: 8, d: 6, h: 4.8, yaw: p.yaw }
  farmhouse(s, house, { x: 0, z: -1 }, seed)
  solidRect(house.x, house.z, house.w / 2, house.d / 2, house.yaw)
  s.world()
  // a broken fence of posts and rails round the yard (some posts gone)
  const corners: Pt[] = [{ x: p.x - p.hx, z: p.z - p.hz }, { x: p.x + p.hx, z: p.z - p.hz }, { x: p.x + p.hx, z: p.z + p.hz }, { x: p.x - p.hx, z: p.z + p.hz }]
  let q = seed
  for (let i = 0; i < 4; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % 4]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const steps = Math.ceil(len / 2.4)
    for (let j = 0; j < steps; j++) {
      q += 1.3
      if (hash(q) < 0.25) continue
      const t0 = j / steps
      const t1 = (j + 1) / steps
      const x0 = a.x + (b.x - a.x) * t0
      const z0 = a.z + (b.z - a.z) * t0
      const x1 = a.x + (b.x - a.x) * t1
      const z1 = a.z + (b.z - a.z) * t1
      s.add('plain', rod(x0, gy(x0, z0) - 0.3, z0, x0, gy(x0, z0) + 1.1, z0, 0.07, 4), pick(WOOD, q))
      // a standing rail is solid; where it is down (or the post is gone) the yard can be walked into
      if (hash(q * 3) < 0.7) solidLine(x0, z0, x1, z1, 0.3)
      if (hash(q * 3) < 0.7) s.add('plain', rod(x0, gy(x0, z0) + 0.8, z0, x1, gy(x1, z1) + 0.8 - (hash(q * 5) < 0.2 ? 0.7 : 0), z1, 0.045, 4), pick(RAW, q), false)
    }
  }
  // a straw stack (a hay-cock on a pole) and a cart
  const hx = p.x + p.hx * 0.55
  const hz = p.z - p.hz * 0.4
  const hy = gy(hx, hz)
  solid(hx, hz, 1.3)
  s.add('plain', new THREE.ConeGeometry(1.3, 2.6, 9).translate(hx, hy + 1.3, hz), pick(THATCH, seed + 1))
  s.add('plain', rod(hx, hy + 2.4, hz, hx, hy + 3.2, hz, 0.05, 4), pick(TIMBER, seed), false)
  cart(s, p.x + p.hx * 0.5, p.z + p.hz * 0.45, p.yaw + 1.2, hash(seed * 3) < 0.5, seed + 2)
}

function valley(k: WorksKit, fs: readonly FortFeature[], free: (x: number, z: number, pad: number) => boolean, seed: number): void {
  cliffRocks(k, seed)
  let n = seed
  for (const p of valleyPlots(fs, free)) {
    n += 3.1
    const s = k.ch(`road-way-${Math.floor(p.z / 120)}`)
    if (p.kind === 'paddy') paddy(s, p, n)
    else farmstead(s, p, n)
  }
}

// ---------- all of the road ----------

/**
 * Draw the Long Road's bases into their chunks (called from `buildFortress`). `blocked` says where the wayside may
 * not stand (`plantBlocker`). Does nothing on a map without the road.
 */
export function buildOutposts(fs: readonly FortFeature[], k: WorksKit, blocked?: (x: number, z: number, pad: number) => boolean): void {
  plumes = []
  if (!fs.some((f) => f.k === 'road')) return
  let seed = 31
  const sink = (base: string) => k.ch(chunkOf(base))
  // 1. the border tower's yard first: the tower's door faces it
  const yard = borderYard(sink('border'), fs, seed)
  // 2. the stream and its bridge
  const stream = fs.find((f) => f.k === 'stream') as F<'stream'> | undefined
  const bridge = stream
    ? (fs.find((f) => f.k === 'bridge' && stream.pts.some((p) => Math.hypot(p.x - f.x, p.z - f.z) < f.len)) as F<'bridge'> | undefined)
    : undefined
  if (stream) {
    k.always(streamWater(stream))
    fordBanks(sink('ford'), stream, bridge, seed)
  }
  if (bridge) fordBridge(sink('ford'), bridge, seed)
  // the village's middle (its houses face the street across from them)
  const vwall = fs.find((f) => f.k === 'wall' && f.id === 'village') as F<'wall'> | undefined
  let vx = 0
  let vz = 0
  if (vwall) {
    for (const sec of vwall.sections) {
      vx += (sec.ax + sec.bx) / 2
      vz += (sec.az + sec.bz) / 2
    }
    vx /= vwall.sections.length
    vz /= vwall.sections.length
  }
  for (const ft of fs) {
    seed += 1.91
    switch (ft.k) {
      case 'tower': {
        const base = baseOf(ft.id)
        if (base === 'border') borderTower(sink('border'), ft, yard ?? { x: ft.x - 1, z: ft.z - 1 }, seed)
        else if (base === 'village') {
          let ox = ft.x - vx
          let oz = ft.z - vz
          const l = Math.hypot(ox, oz) || 1
          ox /= l
          oz /= l
          villageTower(sink('village'), ft, ox, oz, seed)
        } else if (ft.id === 'signal-tower') signalTower(sink('vanguard'), ft, seed)
        break
      }
      case 'building': {
        const base = baseOf(ft.id)
        if (!base) break
        if (ft.kind === 'hall') guardhouse(sink(base), ft, seed)
        else if (ft.kind === 'house') farmhouse(sink(base), ft, { x: 0, z: ft.z < vz ? 1 : -1 }, seed)
        else if (ft.kind === 'tent') legionTent(sink(base), ft, seed)
        break
      }
      case 'wall':
        if (ft.id === 'village') {
          const s = sink('village')
          villageWall(s, (sec, ox, oz) => villageGate(s, sec, ox, oz, ft.h, seed + sec.ax), ft, seed)
        }
        break
      case 'hill': {
        const fort = fs.find((f) => f.k === 'fort' && f.id === ft.id) as F<'fort'> | undefined
        hillStakes(sink('hills'), ft, fort ? fort.x : ft.x, seed)
        if (fort) hillSteps(sink('hills'), ft, fort, seed)
        break
      }
      case 'zone':
        if (ft.id === 'village-square') villageSquare(sink('village'), ft.x, ft.z, seed)
        else if (ft.id === 'vanguard-camp') {
          vanguardCamp(sink('vanguard'), ft.x, ft.z, seed)
          horsePen(sink('vanguard'), ft.x + 12, ft.z, seed)
        }
        break
      default:
        break
    }
  }
  if (blocked) {
    // the wayside keeps out of the plots (`blocked` is `plantBlocker`); the plots are found against the features alone
    wayside(k, fs, (x, z, pad) => !blocked(x, z, pad), seed)
    const base = featureBlocker(fs)
    valley(k, fs, (x, z, pad) => !base(x, z, pad), seed)
  }
  // every smoke column on the road in one mesh, seen from anywhere
  const smoke = smokeMesh(plumes)
  if (smoke) k.always(smoke)
  plumes = []
}
