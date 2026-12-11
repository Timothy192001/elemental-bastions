// Smoke columns over the Long Road (chat B, graphics): burnt farmhouses still smouldering, the thin hearth smoke of
// a lived-in house, the Legion's signal fire. Every column on the map is one merged mesh (one draw call, drawn at
// every distance): a few nested, tapering shells that lean and drift down the world wind, faded at the foot and the
// top by vertex alpha, with a soft puff texture that scrolls up their length (a texture offset each frame: no shader
// change). One MeshBasicMaterial, made at load with the map, so nothing compiles mid-match.

import * as THREE from 'three'
import { WIND } from './wind.ts'

/** Every number the smoke uses. */
export const SMOKE = {
  /** rings up a column and sides round it */
  rings: 9,
  sides: 7,
  /** shells per column (each a little narrower and a little behind the last, for depth) */
  shells: 2,
  /** how fast the puffs climb (texture lengths a second) and drift round */
  rise: 0.05,
  turn: 0.006,
  /** how far the top leans down the wind, as a share of the height */
  lean: 0.55,
  /** the top's radius as a multiple of the foot's */
  spread: 4.2,
  /** puff texture repeats: round a column, and per 10 m up it */
  tileU: 1.5,
  tileV: 0.45,
}

export interface Plume {
  x: number
  y: number
  z: number
  /** height (m) and the foot's radius (m) */
  h: number
  r: number
  /** 0 pale hearth smoke .. 1 thick black smoke from a fire */
  dark: number
  /** peak opacity */
  alpha: number
}

let puffTex: THREE.CanvasTexture | null = null

/** The puff texture: soft overlapping blobs, tileable both ways (drawn 9 times round each blob). */
function puffs(): THREE.CanvasTexture {
  if (puffTex) return puffTex
  const W = 64
  const H = 128
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, H)
  let s = 7
  const rnd = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
  for (let i = 0; i < 46; i++) {
    const x = rnd() * W
    const y = rnd() * H
    const r = 8 + rnd() * 16
    const a = 0.25 + rnd() * 0.35
    for (const dx of [-W, 0, W]) {
      for (const dy of [-H, 0, H]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
        gr.addColorStop(0, `rgba(255,255,255,${a})`)
        gr.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = gr
        g.beginPath()
        g.arc(x + dx, y + dy, r, 0, Math.PI * 2)
        g.fill()
      }
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  puffTex = t
  return t
}

const lin = (c: number) => Math.pow(Math.min(1, c), 2.2)

/** One column's shells into the arrays (positions, rgba, uvs, indices). */
function column(p: Plume, k: number, pos: number[], col: number[], uv: number[], idx: number[]): void {
  const { rings, sides, shells } = SMOKE
  // pale grey to sooty brown-black
  const r0 = 0.72 - p.dark * 0.52
  const g0 = 0.72 - p.dark * 0.54
  const b0 = 0.74 - p.dark * 0.56
  for (let sh = 0; sh < shells; sh++) {
    const shrink = 1 - sh * 0.35
    const base = pos.length / 3
    const phase = k * 1.37 + sh * 0.5
    for (let i = 0; i <= rings; i++) {
      const v = i / rings
      const hy = p.h * v
      // the column bends: straight up first, then leaning over downwind, with a slow wobble
      const bend = SMOKE.lean * p.h * v * v
      const wob = Math.sin(v * 5.5 + phase) * p.r * 0.6 * v
      const cx = p.x + WIND.dirX * bend - WIND.dirZ * wob
      const cz = p.z + WIND.dirZ * bend + WIND.dirX * wob
      const rad = p.r * shrink * (1 + (SMOKE.spread - 1) * Math.sqrt(v))
      // fade in over the first tenth, out over the top half
      const a = p.alpha * (1 - sh * 0.25) * Math.min(1, v / 0.1) * Math.min(1, (1 - v) / 0.5)
      // lighter as it thins out
      const lift = v * 0.18
      for (let j = 0; j <= sides; j++) {
        const ang = (j / sides) * Math.PI * 2 + phase
        pos.push(cx + Math.cos(ang) * rad, p.y + hy, cz + Math.sin(ang) * rad)
        // vertex colours are linear: the greys above are sRGB
        col.push(lin(r0 + lift), lin(g0 + lift), lin(b0 + lift), a)
        uv.push((j / sides) * SMOKE.tileU + phase * 0.31, (hy / 10) * SMOKE.tileV + phase * 0.17)
      }
    }
    const row = sides + 1
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < sides; j++) {
        const q = base + i * row + j
        idx.push(q, q + row, q + 1, q + 1, q + row, q + row + 1)
      }
    }
  }
}

/** All the plumes as one mesh (null if there are none). Its texture scrolls in `onBeforeRender`. */
export function smokeMesh(plumes: readonly Plume[]): THREE.Mesh | null {
  if (!plumes.length) return null
  const pos: number[] = []
  const col: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  plumes.forEach((p, k) => column(p, k, pos, col, uv, idx))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  const map = puffs()
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
    alphaMap: map,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  mat.name = 'smoke'
  const mesh = new THREE.Mesh(g, mat)
  mesh.name = 'smoke'
  mesh.renderOrder = 2
  mesh.castShadow = false
  mesh.receiveShadow = false
  mesh.frustumCulled = false
  mesh.onBeforeRender = () => {
    const t = performance.now() / 1000
    map.offset.set((t * SMOKE.turn) % 1, -((t * SMOKE.rise) % 1))
  }
  return mesh
}
