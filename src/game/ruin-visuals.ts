// Draws the demolished Stoneward buildings (MASTER_PLAN 8.8) from the pieces in ruins.ts: broken
// stone walls with plaster flaking off them, wall slabs lying flat, green-tiled roofs fallen whole or in
// halves, toppled and broken pillars, charred beams, heaps of cut stone and rough rock, and loose roof
// tiles. Everything is merged per material or instanced: about eight draw calls for the whole plain.
// Placed at world height here (userData.onTerrain), so world.ts does not lift it again.
import * as THREE from 'three'
import { Parts, box, tint } from './city-geo.ts'
import { splitInstances } from './instance-cells.ts'
import { useScannedRock } from './nature.ts'
import { RUINS, type RuinPiece } from './ruins.ts'
import { heightAt, surfaceAt } from './terrain.ts'
import { smokeMesh, type Plume } from './smoke-visuals.ts'

// ---------- looks ----------

/** Stoneward colours, weathered: plaster gone grey-tan, roof greens faded and dusty. */
const LOOK = {
  // the granite of the Earth city walls, gone dusty
  stone: [0xc9c2ae, 0xbab39f, 0xd4ccb6, 0xaea793],
  plaster: [0xcdbf9c, 0xc2b28c, 0xb8a985, 0xd4c7a6],
  // olive-green glazed tiles, faded
  roof: [0x6a8a44, 0x76924c, 0x5f7f3e, 0x82985a],
  pillar: [0x6b3f26, 0x5a3522, 0x744a2e],
  wood: [0x5a4330, 0x4d3a2a, 0x66503a],
  char: 0x1d1713,
  moss: 0x5f7440,
  dust: 0xb5a586,
}

let stone: { map: THREE.Texture; normal: THREE.Texture } | null = null
function stoneTextures(): { map: THREE.Texture; normal: THREE.Texture } {
  if (!stone) {
    const loader = new THREE.TextureLoader()
    const map = loader.load('./textures/japanese_stone_wall_col.jpg')
    map.colorSpace = THREE.SRGBColorSpace
    const normal = loader.load('./textures/japanese_stone_wall_nor.jpg')
    for (const t of [map, normal]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = 4
    }
    stone = { map, normal }
  }
  return stone
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** Weathered lime plaster: blotchy, water stains running down, hairline cracks. Grey-scale; the vertex tint colours it. */
function plasterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.fillStyle = 'rgb(222,222,222)'
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 900; i++) {
    const x = hash(i) * 256
    const y = hash(i + 0.5) * 256
    const r = 2 + hash(i + 0.25) * 16
    const v = 160 + hash(i + 0.75) * 90
    g.fillStyle = `rgba(${v},${v},${v},0.16)`
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  // rain streaks from the top
  for (let i = 0; i < 70; i++) {
    const x = hash(i + 9) * 256
    const len = 40 + hash(i + 3) * 180
    const grad = g.createLinearGradient(0, 0, 0, len)
    grad.addColorStop(0, 'rgba(90,90,90,0.28)')
    grad.addColorStop(1, 'rgba(90,90,90,0)')
    g.fillStyle = grad
    g.fillRect(x, 0, 2 + hash(i + 7) * 5, len)
  }
  // cracks
  g.strokeStyle = 'rgba(60,60,60,0.55)'
  g.lineWidth = 1
  for (let i = 0; i < 26; i++) {
    let x = hash(i + 40) * 256
    let y = hash(i + 41) * 256
    g.beginPath()
    g.moveTo(x, y)
    for (let k = 0; k < 6; k++) {
      x += (hash(i * 7 + k) - 0.5) * 30
      y += (hash(i * 5 + k + 2) - 0.5) * 30
      g.lineTo(x, y)
    }
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 4
  return t
}

/** Old timber: long grain lines and knots. Grey-scale; tinted per beam (charred ones nearly black). */
function woodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 256
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.fillStyle = 'rgb(200,200,200)'
  g.fillRect(0, 0, 64, 256)
  for (let x = 0; x < 64; x++) {
    const v = 150 + Math.sin(x * 0.9 + Math.sin(x * 0.21) * 3) * 35 + hash(x) * 30
    g.fillStyle = `rgba(${v},${v},${v},0.55)`
    g.fillRect(x, 0, 1, 256)
  }
  for (let i = 0; i < 5; i++) {
    g.fillStyle = 'rgba(70,70,70,0.6)'
    g.beginPath()
    g.ellipse(hash(i + 20) * 64, hash(i + 21) * 256, 3, 7, 0, 0, Math.PI * 2)
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/**
 * Glazed roof tiles, one repeat = 4 channels across and 4 courses down (UVs are in tiles, see hipRoof):
 * each channel a rounded half-pipe (a bright glaze highlight, dark gutters), each course ending in a
 * rounded tile end with a dark shadow line under it, dust settled in the gutters.
 */
function tileTexture(): THREE.CanvasTexture {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const cw = S / 4
  for (let y = 0; y < S; y++) {
    const course = Math.floor(y / cw)
    const v = (y % cw) / cw
    for (let x = 0; x < S; x++) {
      const u = (x % cw) / cw
      const ch = Math.floor(x / cw)
      // half-pipe shading: lit on one side, a glaze highlight, a dark gutter at the edges
      // soft rounded channel, low contrast so it reads as tiles and not a checkerboard from afar
      let lum = 150 + Math.sin(u * Math.PI) * 50 + Math.max(0, 1 - Math.abs(u - 0.38) * 8) * 18
      lum *= 0.9 + v * 0.1 // each tile a touch darker where the one above overlaps it
      if (v > 0.92) lum *= 0.72 // the shadow under the next course's rounded end
      lum *= 0.88 + hash(course * 4 + ch + Math.floor(x / S)) * 0.24 // tile to tile variation
      if (u < 0.05 || u > 0.95) lum = 118 // gutter, dust in it
      const n = hash(x * 13.1 + y * 7.7) * 14
      g.fillStyle = `rgb(${lum + n | 0},${lum + n | 0},${lum + n | 0})`
      g.fillRect(x, y, 1, 1)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

/**
 * A curved hip roof, w (along x) by d, rising h, its faces sagging and the eaves turned up a little.
 * UVs count tiles (0.3 m channels, 0.28 m courses; the texture holds 4 × 4). `holes` (0..1) knocks out
 * cells away from the eaves, and `onHole` gets each hole's centre (local) and the slope's direction,
 * for the rafters seen through it.
 */
function hipRoof(w: number, d: number, h: number, holes: number, seed: number, onHole: (x: number, y: number, z: number, ax: number, az: number) => void): THREE.BufferGeometry {
  const pos: number[] = []
  const uv: number[] = []
  const rows = 6
  const ridge = Math.max(0, w - d) / 2 // half the ridge's length
  const prof = (t: number) => h * Math.pow(t, 1.35) + 0.14 * (1 - t) * (1 - t) // sag, and the turned-up eave
  // a face: from its eave (length at t = 0) up to its top edge (length at t = 1), facing outward along (nx, nz)
  const face = (nx: number, nz: number, eave: number, top: number, out: number, f: number) => {
    const tx = -nz // along the eave
    const tz = nx
    const slopeLen = Math.hypot(out, h)
    const cols = Math.max(2, Math.round(eave / 1.2))
    const P = (t: number, s: number) => {
      const half = (eave + (top - eave) * t) / 2
      const along = (s - 0.5) * 2 * half
      const o = out * (1 - t)
      return [tx * along + nx * o, prof(t), tz * along + nz * o, along / 0.3, -(1 - t) * slopeLen / 0.28]
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t0 = r / rows
        const t1 = (r + 1) / rows
        const s0 = c / cols
        const s1 = (c + 1) / cols
        if (r > 0 && r < rows - 1 && hash(seed + f * 31 + r * 7 + c * 3) < holes) {
          const m = P((t0 + t1) / 2, (s0 + s1) / 2)
          onHole(m[0], m[1], m[2], nx, nz)
          continue
        }
        const a = P(t0, s0)
        const b = P(t0, s1)
        const cc = P(t1, s1)
        const dd = P(t1, s0)
        for (const q of [a, b, cc, a, cc, dd]) {
          pos.push(q[0], q[1], q[2])
          uv.push(q[3] / 4, q[4] / 4)
        }
      }
    }
  }
  const hw = w / 2
  const hd = d / 2
  face(0, 1, w, ridge * 2, hd, 0)
  face(0, -1, w, ridge * 2, hd, 1)
  face(1, 0, d, 0.001, hw - ridge, 2)
  face(-1, 0, d, 0.001, hw - ridge, 3)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

// ---------- small helpers ----------

/** Lay a part made at the origin (y up from 0) at a world spot: tipped, turned and set on the ground. */
function lay(g: THREE.BufferGeometry, x: number, z: number, yaw: number, yOff = 0, tiltX = 0, tiltZ = 0): THREE.BufferGeometry {
  if (tiltX) g.rotateX(tiltX)
  if (tiltZ) g.rotateZ(tiltZ)
  g.rotateY(yaw)
  g.translate(x, surfaceAt(x, z) + yOff, z)
  return g
}

/** A per-piece colour from a list, picked by where it stands (so the same ruin always looks the same). */
function pick(list: number[], x: number, z: number, salt = 0): number {
  return list[Math.floor(hash(x * 0.37 + z * 1.13 + salt) * list.length) % list.length]
}

/** Darken a colour by k (0..1) toward soot. */
function sooty(c: number, k: number): number {
  return new THREE.Color(c).lerp(new THREE.Color(LOOK.char), k).getHex()
}

// ---------- the build ----------

export interface RuinLooks {
  /** meshes added to the scene (world.ts disposes them with the rest of the world) */
  count: number
}

/** Look plan Step 79.2: how burnt and dusty the ruins are (char share and darkness, dust on what faces up), and their smoke. */
export const RUIN_LOOK = {
  stone: { char: 0.5, dust: 0.3 },
  plaster: { char: 0.45, dust: 0.2 },
  wood: { char: 0.75, dust: 0.1 },
  smoke: { share: 0.22, most: 7, h: 22, r: 1.1, dark: 0.75, alpha: 0.4 },
}

function ruinWeather(mat: THREE.MeshStandardMaterial, key: string, k: { char: number; dust: number }): void {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRuW;\nvarying float vRuUp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRuW = (modelMatrix * vec4(position, 1.0)).xyz;
        vRuUp = normalize(mat3(modelMatrix) * normal).y;`,
      )
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRuW;
        varying float vRuUp;
        float ruH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float ruN(vec3 p) {
          vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(ruH(i), ruH(i + vec3(1, 0, 0)), f.x), mix(ruH(i + vec3(0, 1, 0)), ruH(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(ruH(i + vec3(0, 0, 1)), ruH(i + vec3(1, 0, 1)), f.x), mix(ruH(i + vec3(0, 1, 1)), ruH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float n = ruN(vRuW * 0.45) * 0.65 + ruN(vRuW * 1.9) * 0.35;
          float charK = smoothstep(0.5, 0.75, n) * ${k.char.toFixed(2)};
          diffuseColor.rgb *= 1.0 - charK * 0.85;
          float dust = smoothstep(0.5, 0.9, vRuUp) * ${k.dust.toFixed(2)};
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.56, 0.45), dust);
        }`,
      )
  }
  mat.customProgramCacheKey = () => `eb-ruin-${key}`
}

export function buildRuins(scene: THREE.Scene): RuinLooks {
  if (!RUINS.length) return { count: 0 }
  const S = new Parts() // stone
  const PL = new Parts() // plaster
  const R = new Parts() // roof tiles
  const W = new Parts() // wood (pillars, beams)
  const bricks: THREE.Matrix4[] = []
  const brickCol: number[] = []
  const rocks: THREE.Matrix4[] = []
  const tiles: THREE.Matrix4[] = []
  const tileCol: number[] = []
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const v = new THREE.Vector3()
  const sc = new THREE.Vector3()

  const brick = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx: number, ry: number, rz: number, col: number) => {
    q.setFromEuler(e.set(rx, ry, rz))
    bricks.push(new THREE.Matrix4().compose(v.set(x, y, z), q, sc.set(sx, sy, sz)))
    brickCol.push(col)
  }

  for (const site of RUINS) for (const p of site.pieces) drawPiece(p)

  function drawPiece(p: RuinPiece): void {
    switch (p.t) {
      case 'base': {
        // the foundation: four quarters, one often broken away, sunk unevenly
        const col = pick(LOOK.stone, p.x, p.z, 1)
        for (let i = 0; i < 4; i++) {
          const sx = i % 2 ? 1 : -1
          const sz = i < 2 ? 1 : -1
          if (hash(p.x + i * 3.1 + p.z) < 0.22) continue
          const h = p.h * (0.7 + hash(p.z + i) * 0.4)
          const g = box(p.w / 2 - 0.08, h, p.d / 2 - 0.08, 1.4)
          g.translate((sx * p.w) / 4, h / 2 - 0.2, (sz * p.d) / 4)
          S.add(tint(lay(g, p.x, p.z, p.yaw, 0, (hash(i + p.x) - 0.5) * 0.03, (hash(i + p.z) - 0.5) * 0.03), col, { color: LOOK.moss, y: h * 0.7, k: 0.35 }))
        }
        break
      }
      case 'stub': {
        // columns of masonry, each its own height: a broken, jagged top; plaster clinging low down
        const n = p.cols.length
        const step = p.len / n
        const col = pick(LOOK.stone, p.x, p.z, 2)
        const plaster = pick(LOOK.plaster, p.x, p.z, 3)
        const parts = new Parts()
        const pparts = new Parts()
        for (let i = 0; i < n; i++) {
          const h = p.cols[i]
          const lx = -p.len / 2 + step * (i + 0.5)
          // the column, a hair narrower so the joints read; the very top course offset like loose stones
          const g = box(step + 0.02, h, p.th, 1.4)
          g.translate(lx, h / 2 - 0.15, 0)
          parts.add(tint(g, sooty(col, hash(lx + p.x) * 0.25), { color: LOOK.moss, y: h * 0.75, k: 0.45 }))
          if (h > 0.6 && hash(lx * 3 + p.z) < 0.5) {
            const top = box(step * 0.8, 0.22, p.th * 0.9, 1.4)
            top.rotateY((hash(lx + 1) - 0.5) * 0.3)
            top.translate(lx + (hash(lx + 2) - 0.5) * 0.15, h - 0.04, (hash(lx + 3) - 0.5) * 0.12)
            parts.add(tint(top, col))
          }
          // plaster on both faces, up to a broken line
          const ph = h * (0.25 + p.plaster * 0.6) * (0.75 + hash(lx + p.x * 2) * 0.35)
          if (ph > 0.3 && p.th < 1) {
            for (const side of [-1, 1]) {
              if (hash(lx + side * 5 + p.z) < 0.18) continue
              const pg = box(step + 0.03, ph, 0.05, 2.2)
              pg.translate(lx, ph / 2 - 0.1, side * (p.th / 2 + 0.025))
              pparts.add(tint(pg, plaster, { color: LOOK.dust, y: 0, k: 0.3 }))
            }
          }
        }
        // a timber sill across the wall's foot on house walls
        if (p.th < 1) {
          const sill = box(p.len, 0.22, p.th + 0.12, 1)
          sill.translate(0, 0.25, 0)
          W.add(tint(lay(sill, p.x, p.z, p.yaw, 0, p.lean), sooty(pick(LOOK.wood, p.x, p.z), 0.35)))
        }
        const sg = parts.geometry()
        if (sg) S.add(lay(sg, p.x, p.z, p.yaw, 0, p.lean))
        const pg = pparts.geometry()
        if (pg) PL.add(lay(pg, p.x, p.z, p.yaw, 0, p.lean))
        // stones knocked off it, at its foot
        for (let i = 0; i < Math.round(p.len * 1.2); i++) {
          const lx = (hash(i + p.x) - 0.5) * p.len
          const lz = (hash(i + p.z) < 0.5 ? -1 : 1) * (p.th / 2 + 0.2 + hash(i * 2 + p.x) * 0.9)
          const c = Math.cos(p.yaw)
          const s = Math.sin(p.yaw)
          const wx = p.x + lx * c + lz * s
          const wz = p.z - lx * s + lz * c
          const sz = 0.22 + hash(i + 7 + p.z) * 0.25
          brick(wx, surfaceAt(wx, wz) + sz * 0.3, wz, sz * 1.7, sz, sz * 1.1, (hash(i) - 0.5) * 0.9, hash(i + 1) * 3, (hash(i + 2) - 0.5) * 0.9, col)
        }
        break
      }
      case 'slab': {
        // the wall lying where it fell, cracked in three, its plaster face (now the top) mostly intact
        const col = pick(LOOK.stone, p.x, p.z, 4)
        const plaster = pick(LOOK.plaster, p.x, p.z, 5)
        const n = 3
        for (let i = 0; i < n; i++) {
          const seg = p.len / n - 0.12
          const lx = -p.len / 2 + (p.len / n) * (i + 0.5)
          const g = box(seg, p.h * (0.8 + hash(i + p.x) * 0.2), p.th, 1.4)
          g.translate(0, (p.h * (0.8 + hash(i + p.x) * 0.2)) / 2, 0)
          g.rotateX(p.tilt + (hash(i + p.z) - 0.5) * 0.12)
          g.rotateY((hash(i * 3 + p.x) - 0.5) * 0.08)
          g.translate(lx, -0.12, 0)
          S.add(tint(lay(g, p.x, p.z, p.yaw), col, { color: LOOK.moss, y: -10, k: 0.25 }))
          const pf = box(seg - 0.1, p.h * 0.7, 0.04, 2.2)
          pf.translate(0, p.h * 0.38, (p.th / 2 + 0.02) * Math.sign(p.tilt || 1))
          pf.rotateX(p.tilt + (hash(i + p.z) - 0.5) * 0.12)
          pf.translate(lx, -0.12, 0)
          if (hash(i + p.x * 3) > 0.3) PL.add(tint(lay(pf, p.x, p.z, p.yaw), plaster, { color: LOOK.dust, y: -10, k: 0.35 }))
        }
        break
      }
      case 'roof': {
        // a curved hip roof of green glazed tiles, fallen and tipped, its eaves dug into the ground;
        // holes knocked through it show the rafters underneath; a ridge beam along the top
        const col = pick(LOOK.roof, p.x, p.z, 6)
        const wood = sooty(pick(LOOK.wood, p.x, p.z, 7), 0.45)
        const holes: { x: number; y: number; z: number; ax: number; az: number }[] = []
        const g = hipRoof(p.w, p.d, p.h, 0.16, Math.floor(p.x * 13 + p.z * 7), (x, y, z, ax, az) => holes.push({ x, y, z, ax, az }))
        tint(g, col, { color: LOOK.dust, y: p.h * 0.45, k: 0.3 })
        R.add(lay(g, p.x, p.z, p.yaw, -p.sink, p.tilt, p.roll))
        // the underside: dark boards, a little below the tiles
        const under = hipRoof(p.w * 0.98, p.d * 0.98, p.h, 0, 0, () => undefined)
        under.translate(0, -0.16, 0)
        W.add(tint(lay(under, p.x, p.z, p.yaw, -p.sink, p.tilt, p.roll), sooty(wood, 0.3)))
        for (const hl of holes) {
          // two rafters across each hole, running down the slope
          for (const off of [-0.25, 0.25]) {
            const raf = box(0.12, 0.12, 1.3, 1)
            raf.rotateY(Math.atan2(hl.ax, hl.az))
            raf.translate(hl.x - hl.az * off, hl.y - 0.1, hl.z + hl.ax * off)
            W.add(tint(lay(raf, p.x, p.z, p.yaw, -p.sink, p.tilt, p.roll), wood))
          }
        }
        const ridge = box(Math.max(0.6, p.w - p.d) + 0.4, 0.24, 0.28, 1)
        ridge.translate(0, p.h + 0.06, 0)
        S.add(tint(lay(ridge, p.x, p.z, p.yaw, -p.sink, p.tilt, p.roll), 0x8c8a7c))
        break
      }
      case 'pillar': {
        const col = pick(LOOK.pillar, p.x, p.z, 8)
        if (p.up) {
          // a column still standing on its stone plinth, snapped off at the top
          S.add(tint(lay(box(p.r * 3, 0.45, p.r * 3, 1), p.x, p.z, p.yaw, 0.1), pick(LOOK.stone, p.x, p.z)))
          const g = new THREE.CylinderGeometry(p.r, p.r * 1.05, p.len, 10)
          g.translate(0, p.len / 2 + 0.3, 0)
          W.add(tint(lay(g, p.x, p.z, p.yaw), sooty(col, 0.15 + hash(p.x) * 0.3)))
          const snap = new THREE.ConeGeometry(p.r * 0.95, 0.5, 10)
          snap.translate(0.06, p.len + 0.3 + 0.2, 0)
          snap.rotateZ(0.12)
          W.add(tint(lay(snap, p.x, p.z, p.yaw), LOOK.char))
        } else {
          // toppled: lying along the ground, broken in two
          const half = p.len / 2 - 0.08
          for (const side of [-1, 1]) {
            const g = new THREE.CylinderGeometry(p.r, p.r, half, 10)
            g.rotateZ(Math.PI / 2)
            g.rotateY((side * (hash(p.x + side) - 0.5)) * 0.25)
            g.translate((side * p.len) / 4, p.r * 0.85, (hash(p.z + side) - 0.5) * 0.3)
            W.add(tint(lay(g, p.x, p.z, p.yaw), sooty(col, 0.2 + hash(p.z + side) * 0.35)))
          }
        }
        break
      }
      case 'beam': {
        const g = box(0.26, 0.26, p.len, 1)
        g.translate(0, 0, p.len / 2)
        g.rotateX(-p.tilt)
        W.add(tint(lay(g, p.x, p.z, p.yaw, 0.08), sooty(pick(LOOK.wood, p.x, p.z, 9), 0.35 + p.burnt * 0.6)))
        break
      }
      case 'rubble': {
        // a heap: big rough rocks at the core, cut blocks tumbled over and round it
        const col = pick(LOOK.stone, p.x, p.z, 10)
        const big = Math.max(1, Math.round(p.r * 1.2))
        for (let i = 0; i < big; i++) {
          const a = hash(i + p.x) * Math.PI * 2
          const rr = hash(i + p.z) * p.r * 0.4
          const x = p.x + Math.cos(a) * rr
          const z = p.z + Math.sin(a) * rr
          const s = p.h * (0.55 + hash(i * 3) * 0.5)
          q.setFromEuler(e.set(hash(i) * 3, hash(i + 1) * 6, hash(i + 2) * 3))
          rocks.push(new THREE.Matrix4().compose(v.set(x, surfaceAt(x, z) + s * 0.15, z), q, sc.set(s * 0.6, s * 0.5, s * 0.6)))
        }
        for (let i = 0; i < p.n; i++) {
          const a = hash(i * 1.7 + p.x) * Math.PI * 2
          const u = Math.sqrt(hash(i * 2.3 + p.z))
          const x = p.x + Math.cos(a) * u * p.r
          const z = p.z + Math.sin(a) * u * p.r
          const sz = 0.2 + hash(i + 11) * 0.3
          const y = surfaceAt(x, z) + (1 - u) * p.h * 0.8 + sz * 0.3
          brick(x, y, z, sz * (1.4 + hash(i) * 0.8), sz, sz * (1 + hash(i + 4) * 0.5), (hash(i + 5) - 0.5) * 1.2, hash(i + 6) * 6, (hash(i + 7) - 0.5) * 1.2, sooty(col, hash(i + 8) * 0.2))
        }
        break
      }
      case 'rampart': {
        // the fortress's curtain wall: each column of masonry on its own ground (the wall follows the land)
        // with a footing sunk into it, a band course under the top, merlons on both parapets where it
        // still stands whole, loose stones on the jagged tops where it does not
        const n = p.cols.length
        const step = p.len / n
        const c = Math.cos(p.yaw)
        const sn = Math.sin(p.yaw)
        const col = pick(LOOK.stone, p.x, p.z, 21)
        const foot = 1.4
        for (let i = 0; i < n; i++) {
          const h = p.cols[i]
          const lx = -p.len / 2 + step * (i + 0.5)
          const wx = p.x + c * lx
          const wz = p.z - sn * lx
          const shade = sooty(col, hash(lx * 1.7 + p.seed * 9) * 0.22)
          const g = box(step + 0.03, h + foot, p.th, 1.6)
          g.translate(0, (h + foot) / 2 - foot, 0)
          S.add(tint(lay(g, wx, wz, p.yaw), shade, { color: LOOK.moss, y: Math.min(h * 0.4, 2.2), k: 0.4 }))
          if (p.merlons) {
            // band course, then a merlon on each parapet every other column
            const band = box(step + 0.05, 0.32, p.th + 0.3, 1.4)
            band.translate(0, h - 0.95, 0)
            S.add(tint(lay(band, wx, wz, p.yaw), sooty(col, 0.12)))
            if (i % 2 === 0) {
              for (const side of [-1, 1]) {
                const m = box(step * 0.95, 1.05, 0.62, 1.4)
                m.translate(0, h + 0.5, side * (p.th / 2 - 0.31))
                S.add(tint(lay(m, wx, wz, p.yaw), shade))
              }
            }
          } else if (h > 0.8 && hash(lx * 3 + p.seed) < 0.6) {
            // loose blocks on a broken top
            const top = box(step * 0.85, 0.3, p.th * (0.5 + hash(lx + 7) * 0.4), 1.4)
            top.rotateY((hash(lx + 1 + p.seed) - 0.5) * 0.4)
            top.translate((hash(lx + 2) - 0.5) * 0.2, h + 0.1, (hash(lx + 3) - 0.5) * p.th * 0.4)
            S.add(tint(lay(top, wx, wz, p.yaw), col))
          }
          // arrow slits here and there on whole stretches
          if (p.merlons && i % 4 === 1 && h > 5) {
            for (const side of [-1, 1]) {
              const sl = box(0.22, 1.3, 0.06, 1)
              sl.translate(0, h - 3.2, side * (p.th / 2 + 0.02))
              S.add(tint(lay(sl, wx, wz, p.yaw), LOOK.char))
            }
          }
          // stones knocked off it
          if (hash(lx + p.seed * 5) < 0.35) {
            const bx = wx + (hash(lx + 11) - 0.5) * 0.8
            const side = hash(lx + 12) < 0.5 ? -1 : 1
            const bz = wz + side * (p.th / 2 + 0.6 + hash(lx + 13) * 1.4)
            const ox = p.x === wx ? 0 : 0
            const sz = 0.3 + hash(lx + 14) * 0.35
            const px = Math.abs(sn) > 0.5 ? wx + side * (p.th / 2 + 0.6 + hash(lx + 13) * 1.4) + ox : bx
            const pz = Math.abs(sn) > 0.5 ? wz + (hash(lx + 11) - 0.5) * 0.8 : bz
            brick(px, surfaceAt(px, pz) + sz * 0.4, pz, sz * 1.6, sz, sz * 1.1, (hash(lx + 15) - 0.5) * 0.8, hash(lx + 16) * 6, (hash(lx + 17) - 0.5) * 0.8, sooty(col, 0.1))
          }
        }
        break
      }
      case 'keep': {
        // a square tower: a sunk footing, a plinth, the shaft, a band and merlons on top when whole;
        // battered: its top broken into a jagged ring of stumps, one side lower than the other
        const col = sooty(pick(LOOK.stone, p.x, p.z, 22), 0.08)
        const foot = 1.6
        const plinth = box(p.w + 0.9, 1.6 + foot, p.w + 0.9, 1.6)
        plinth.translate(0, (1.6 + foot) / 2 - foot, 0)
        S.add(tint(lay(plinth, p.x, p.z, p.yaw), sooty(col, 0.1), { color: LOOK.moss, y: 1.2, k: 0.5 }))
        const body = p.broken > 0 ? p.h * (0.82 - p.broken * 0.2) : p.h
        const g = box(p.w, body + foot, p.w, 1.6)
        g.translate(0, (body + foot) / 2 - foot, 0)
        S.add(tint(lay(g, p.x, p.z, p.yaw), col, { color: LOOK.moss, y: 2.6, k: 0.4 }))
        // arrow slits on each face, two storeys
        for (let f = 0; f < 4; f++) {
          const a = (f * Math.PI) / 2
          for (const y of [body * 0.45, body * 0.75]) {
            if (y > body - 1) continue
            const sl = box(0.3, 1.5, 0.08, 1)
            sl.translate(0, y, p.w / 2 + 0.03)
            sl.rotateY(a)
            S.add(tint(lay(sl, p.x, p.z, p.yaw), LOOK.char))
          }
        }
        if (p.broken <= 0) {
          const band = box(p.w + 0.5, 0.4, p.w + 0.5, 1.4)
          band.translate(0, body - 0.2, 0)
          S.add(tint(lay(band, p.x, p.z, p.yaw), sooty(col, 0.15)))
          const per = Math.max(3, Math.round(p.w / 1.6))
          for (let f = 0; f < 4; f++) {
            for (let k = 0; k < per; k += 1) {
              if (k % 2) continue
              const m = box(p.w / per, 1.2, 0.7, 1.4)
              m.translate(-p.w / 2 + (p.w / per) * (k + 0.5), body + 0.6, p.w / 2 - 0.35)
              m.rotateY((f * Math.PI) / 2)
              S.add(tint(lay(m, p.x, p.z, p.yaw), col))
            }
          }
        } else {
          // the broken top: stumps of wall round the rim, highest on one side
          const per = Math.max(4, Math.round(p.w / 1.1))
          for (let f = 0; f < 4; f++) {
            for (let k = 0; k < per; k++) {
              const u = hash(p.seed * 31 + f * 7 + k)
              if (u < 0.25) continue
              const hh = (p.h - body) * (0.2 + u * 0.8) * (f === Math.floor(p.seed * 4) ? 0.3 : 1)
              if (hh < 0.3) continue
              const m = box(p.w / per + 0.02, hh, 0.9, 1.4)
              m.translate(-p.w / 2 + (p.w / per) * (k + 0.5), body + hh / 2, p.w / 2 - 0.45)
              m.rotateY((f * Math.PI) / 2)
              S.add(tint(lay(m, p.x, p.z, p.yaw), sooty(col, u * 0.25)))
            }
          }
        }
        break
      }
      case 'tiles': {
        for (let i = 0; i < p.n; i++) {
          const a = hash(i * 0.91 + p.x) * Math.PI * 2
          const u = Math.pow(hash(i * 1.31 + p.z), 0.7)
          const x = p.x + Math.cos(a) * u * p.r
          const z = p.z + Math.sin(a) * u * p.r
          q.setFromEuler(e.set((hash(i + 3) - 0.5) * 0.5, hash(i + 4) * 6.3, hash(i + 5) < 0.3 ? Math.PI : 0))
          tiles.push(new THREE.Matrix4().compose(v.set(x, surfaceAt(x, z) + 0.02, z), q, sc.set(0.85, 0.85, hash(i + 6) < 0.5 ? 0.55 : 0.9))) // half of them broken
          tileCol.push(pick(LOOK.roof, x, z, i))
        }
        break
      }
    }
  }

  // ---------- meshes ----------
  const st = stoneTextures()
  const stoneMat = new THREE.MeshStandardMaterial({ map: st.map, normalMap: st.normal, roughness: 0.93, vertexColors: true })
  const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTexture(), roughness: 0.96, vertexColors: true })
  const roofMat = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.78, metalness: 0, vertexColors: true, side: THREE.DoubleSide })
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.88, vertexColors: true })
  const added: THREE.Object3D[] = []
  const put = (o: THREE.Object3D | null) => {
    if (!o) return
    o.userData.onTerrain = true
    scene.add(o)
    added.push(o)
  }
  // look plan Step 79.2: fire-blackened patches and settled dust on the stone, charred beams
  ruinWeather(stoneMat, 'stone', RUIN_LOOK.stone)
  // the loose blocks' own copy: one material on an instanced mesh and a plain one looks its shader up again at every draw
  const brickMat = new THREE.MeshStandardMaterial({ map: st.map, normalMap: st.normal, roughness: 0.93, vertexColors: true })
  ruinWeather(brickMat, 'stone', RUIN_LOOK.stone)
  ruinWeather(plasterMat, 'plaster', RUIN_LOOK.plaster)
  ruinWeather(woodMat, 'wood', RUIN_LOOK.wood)
  put(S.mesh(stoneMat))
  put(PL.mesh(plasterMat))
  put(R.mesh(roofMat))
  put(W.mesh(woodMat))
  // look plan Step 79.1: smoke still rising from a few of the fallen buildings
  const plumes: Plume[] = []
  RUINS.forEach((site, i) => {
    if (plumes.length >= RUIN_LOOK.smoke.most || site.kind === 'wall' || site.kind === 'arena') return
    const h = Math.sin(i * 91.7 + site.x * 0.13) * 43758.5453
    if (h - Math.floor(h) > RUIN_LOOK.smoke.share) return
    plumes.push({ x: site.x, y: heightAt(site.x, site.z) + 1, z: site.z, h: RUIN_LOOK.smoke.h, r: RUIN_LOOK.smoke.r, dark: RUIN_LOOK.smoke.dark, alpha: RUIN_LOOK.smoke.alpha })
  })
  const smoke = smokeMesh(plumes)
  if (smoke) {
    smoke.userData.noAO = true
    put(smoke)
  }

  // cut stone blocks (instanced, stone texture)
  if (bricks.length) {
    const g = box(1, 1, 1, 0.9)
    const mesh = new THREE.InstancedMesh(g, brickMat, bricks.length)
    const c = new THREE.Color()
    for (let i = 0; i < bricks.length; i++) {
      mesh.setMatrixAt(i, bricks[i])
      mesh.setColorAt(i, c.setHex(brickCol[i]))
    }
    mesh.castShadow = true
    mesh.receiveShadow = true
    splitInstances(mesh).forEach(put)
  }
  // rough rocks in the heaps: a faceted stand-in, swapped for a scanned rock once it loads
  if (rocks.length) {
    const g = new THREE.DodecahedronGeometry(1, 0)
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x9a9080, roughness: 0.95, flatShading: true }), rocks.length)
    for (let i = 0; i < rocks.length; i++) mesh.setMatrixAt(i, rocks[i])
    mesh.castShadow = true
    mesh.receiveShadow = true
    const cells = splitInstances(mesh)
    cells.forEach(put)
    useScannedRock(cells, 'rock_07', 0.8, 0xc9bda6, false, 120) // simplified: hundreds of small heap rocks
  }
  // loose roof tiles: a short curved channel each
  if (tiles.length) {
    const g = new THREE.CylinderGeometry(0.15, 0.15, 0.42, 6, 1, true, 0, Math.PI)
    g.rotateX(Math.PI / 2)
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }), tiles.length)
    const c = new THREE.Color()
    for (let i = 0; i < tiles.length; i++) {
      mesh.setMatrixAt(i, tiles[i])
      // the roof texture darkens its tiles; match that, and dust some of them over
      mesh.setColorAt(i, c.setHex(tileCol[i]).multiplyScalar(0.62).lerp(new THREE.Color(LOOK.dust).multiplyScalar(0.7), hash(i + 9) * 0.45))
    }
    mesh.receiveShadow = true
    splitInstances(mesh).forEach(put)
  }
  return { count: added.length }
}
