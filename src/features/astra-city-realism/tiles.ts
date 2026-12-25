import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { Noise, smooth } from '../../bases/city-details/theme-kits/noise.ts'

// sRGB stone, weathered edge, courtyard, dust, roughness. One repeat across
// a wall bay, a shorter stretch of street, or a wider patch of open ground.
const palettes = {
  flame: [0x484355, 0x928079, 0x4b4853, 0x8b7774, 0.49],
  tide: [0x416686, 0xc1faff, 0x78a4bc, 0xe2faff, 0.32],
  stone: [0xd19a61, 0xf9d8a0, 0xae5e3d, 0xe6ad76, 0.79],
  gale: [0xbba98a, 0xffefca, 0xbfbba8, 0xefe2c4, 0.7],
}
const n = 256
const at = (x: number, y: number) => (x & 255) + (y & 255) * n
const byte = (k: number) => Math.round(255 * Math.min(1, Math.max(0, k)))
const rgb = (hex: number) => new THREE.Color(hex).convertLinearToSRGB()

function tile(data: Uint8Array<ArrayBuffer>, color = false) {
  const t = new THREE.DataTexture(data, n, n)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.anisotropy = 2
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

export async function carve(faction: FactionId, yard: boolean) {
  const [stone, edge, soil, dust, rough] = palettes[faction]
  const base = rgb(yard ? soil : stone), worn = rgb(yard ? dust : edge)
  const noise = new Noise(tileSeed(faction, yard))
  const color = new Uint8Array(n * n * 4)
  const surface = new Uint8Array(color.length)
  const normals = new Uint8Array(color.length)
  const height = new Float32Array(n * n)
  const flame = faction === 'flame', tide = faction === 'tide', gale = faction === 'gale'
  const rows = yard ? 6 : 8
  const cols = yard ? (gale ? 4 : 6) : 5
  const cell = { i: 0, j: 0, dx: 0, dy: 0, edge: 0 }
  const irregular = yard && (flame || tide)
  // Slice the two passes across the world's existing loading veil.
  let since = performance.now()
  for (let y = 0; y < n; y++) {
    if (performance.now() - since > 5) {
      await new Promise<void>(done => setTimeout(done, 0))
      since = performance.now()
    }
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n, i = at(x, y)
      const grit = noise.cell(x, y, 81) - 0.5
      const cloud = noise.fbm(u, v, 5, 5, 4) - 0.5
      const grain = noise.at(u, v, 72, 72) - 0.5
      const stria = noise.at(u + cloud * 0.02, v + cloud * 0.039, 6, 96) - 0.5
      const wobble = (cloud * 3 + grain * 1.1 + grit * 0.53) * (flame ? 1.7 : 0.82)
      let distance: number, block: number
      if (irregular) {
        noise.stones(u, v, cols, rows, n, 0.84, false, cell)
        distance = cell.edge + wobble
        block = noise.cell(cell.i, cell.j)
      } else {
        const row = v * rows, j = Math.floor(row)
        const col = u * cols + (yard && faction === 'stone' ? 0 : (j % 2) * 0.5)
        const dx = (0.5 - Math.abs(col % 1 - 0.5)) * n / cols
        const dy = (0.5 - Math.abs(row % 1 - 0.5)) * n / rows
        distance = Math.min(dx, dy, (dx + dy - 0.95) * 0.75) + wobble
        block = noise.cell(Math.floor(col) % cols, j)
      }
      const face = smooth(0.18, 2.45, distance)
      const bevel = face * (1 - smooth(2, 5, distance))
      const crust = smooth(-0.1, 0.36, cloud + grain * 0.28 + stria * 0.32)
      const ash = irregular ? 0.27 + 0.73 * crust : 0
      const relief = (1 - ash * 0.86) * (flame ? 1.32 : 1)
      const patina = Math.min(1, bevel * 0.45 + crust * (tide ? 0.94 : 0.42) + (tide ? ash * 0.25 : 0))
      const shade = (1 - (1 - face) * 0.63 * relief) *
        (0.97 + (block - 0.5) * 0.32 + cloud * 0.26 + grain * 0.17 + grit * 0.14 + stria * (gale ? 0.2 : 0.08))
      const heat = flame ? (1 - smooth(0.1, 1.7, distance)) * smooth(0.49, 0.87, noise.at(u, v, 8, 8, 15) + grain * 0.26) : 0
      height[i] = (face * 0.95 + bevel * 0.16) * relief + cloud * 0.43 + grain * 0.2 + grit * 0.11 + stria * (gale ? 0.24 : 0.11)
      const k = i * 4
      color[k] = byte(THREE.MathUtils.lerp(base.r, worn.r, patina) * shade)
      color[k + 1] = byte(THREE.MathUtils.lerp(base.g, worn.g, patina) * shade)
      color[k + 2] = byte(THREE.MathUtils.lerp(base.b, worn.b, patina) * shade)
      color[k + 3] = surface[k + 3] = 255
      // Three reads roughness in green. Keep the fissure mask in red.
      surface[k] = byte(heat)
      surface[k + 1] = byte(rough + grain * 0.19 + stria * 0.21 + (1 - face) * 0.24 + crust * (tide ? 0.24 : 0.11) - bevel * 0.21)
    }
  }
  for (let i = 0; i < height.length; i++) {
    const x = i % n, y = i >> 8
    const dx = height[at(x - 1, y)] - height[at(x + 1, y)]
    const dy = height[at(x, y - 1)] - height[at(x, y + 1)]
    const s = 0.5 / Math.sqrt(1 + dx * dx + dy * dy)
    normals[4 * i] = byte(0.5 + dx * s)
    normals[4 * i + 1] = byte(0.5 + dy * s)
    normals[4 * i + 2] = byte(0.5 + s)
    normals[4 * i + 3] = 255
  }
  return { map: tile(color, true), normalMap: tile(normals), roughnessMap: tile(surface) }
}

function tileSeed(faction: FactionId, yard: boolean) {
  return faction.charCodeAt(0) * 337 + Number(yard)
}

export type Tiles = Awaited<ReturnType<typeof carve>>
