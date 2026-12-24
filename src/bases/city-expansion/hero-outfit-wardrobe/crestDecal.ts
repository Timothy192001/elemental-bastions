// The crest as a patch of embroidery that lies on the cloth it is sewn to: a flat grid pressed onto the garment's own
// triangles in the bind pose, each point taking the bones of the cloth right under it, so it creases and turns with it.
import * as THREE from 'three'

export interface Cloth {
  geo: THREE.BufferGeometry
  /** the names of the bones its skinIndex counts */
  bones: readonly string[]
  /** only these vertices (left out: all) */
  only?: (vertex: number) => boolean
}

export interface Patch {
  /** middle and width in metres, in the bind pose (left +x, up +y, forward +z) */
  x: number
  y: number
  size: number
  /** 1: on the front, -1: on the back */
  side: 1 | -1
}

/** Threads stand this far off the cloth (m). */
const LIFT = 0.003
const GRID = 18

/** Null where less than most of the patch has cloth under it. */
export function crestGeometry(patch: Patch, cloths: readonly Cloth[], bones: readonly string[], n = GRID): THREE.BufferGeometry | null {
  const { x: cx, y: cy, size, side } = patch
  const w = n + 1
  const step = size / n
  const x0 = cx - size / 2
  const y0 = cy - size / 2
  const depth = new Float32Array(w * w).fill(-Infinity)
  const hit: ({ c: Cloth; v: [number, number, number]; k: [number, number, number] } | null)[] = Array(w * w).fill(null)
  for (const c of cloths) {
    const pos = c.geo.getAttribute('position')
    const idx = c.geo.index
    if (!idx) continue
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t), b = idx.getX(t + 1), d = idx.getX(t + 2)
      const ax = pos.getX(a), bx = pos.getX(b), dx = pos.getX(d)
      const ay = pos.getY(a), by = pos.getY(b), dy = pos.getY(d)
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, dx) - x0) / step)), i1 = Math.min(n, Math.floor((Math.max(ax, bx, dx) - x0) / step))
      const j0 = Math.max(0, Math.ceil((Math.min(ay, by, dy) - y0) / step)), j1 = Math.min(n, Math.floor((Math.max(ay, by, dy) - y0) / step))
      if (i0 > i1 || j0 > j1) continue
      if (c.only && !(c.only(a) && c.only(b) && c.only(d))) continue
      const area = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay)
      if (Math.abs(area) < 1e-12) continue
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + i * step, py = y0 + j * step
        const kb = ((px - ax) * (dy - ay) - (dx - ax) * (py - ay)) / area
        const kd = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area
        const ka = 1 - kb - kd
        if (ka < -1e-6 || kb < -1e-6 || kd < -1e-6) continue
        const out = (pos.getZ(a) * ka + pos.getZ(b) * kb + pos.getZ(d) * kd) * side
        const at = j * w + i
        if (out <= depth[at] || out < 0) continue
        depth[at] = out
        hit[at] = { c, v: [a, b, d], k: [ka, kb, kd] }
      }
    }
  }
  if (hit.filter(Boolean).length < w * w * 0.9) return null

  const number = new Map(bones.map((b, i) => [b, i]))
  const P = new Float32Array(w * w * 3), N = new Float32Array(w * w * 3), U = new Float32Array(w * w * 2)
  const SI = new Uint16Array(w * w * 4), SW = new Float32Array(w * w * 4)
  const nor = new THREE.Vector3()
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const at = j * w + i
    const h = hit[at]
    if (!h) continue
    const { geo, bones: names } = h.c
    const na = geo.getAttribute('normal'), si = geo.getAttribute('skinIndex'), sw = geo.getAttribute('skinWeight')
    nor.set(0, 0, 0)
    const share = new Map<number, number>()
    h.v.forEach((v, q) => {
      nor.x += na.getX(v) * h.k[q]
      nor.y += na.getY(v) * h.k[q]
      nor.z += na.getZ(v) * h.k[q]
      for (let b = 0; b < 4; b++) {
        const to = number.get(names[si.getComponent(v, b)])
        const s = sw.getComponent(v, b) * h.k[q]
        if (to !== undefined && s > 0) share.set(to, (share.get(to) ?? 0) + s)
      }
    })
    if (nor.z * side < 0) nor.negate() // (a cloth seen from its inside)
    if (nor.lengthSq() < 1e-6) nor.set(0, 0, side)
    nor.normalize()
    P.set([x0 + i * step + nor.x * LIFT, y0 + j * step + nor.y * LIFT, depth[at] * side + nor.z * LIFT], at * 3)
    N.set([nor.x, nor.y, nor.z], at * 3)
    // (whoever looks at the back has the hero's left on their left)
    U.set([side > 0 ? i / n : 1 - i / n, j / n], at * 2)
    const best = [...share].sort((a, b) => b[1] - a[1]).slice(0, 4)
    const sum = best.reduce((s, [, v]) => s + v, 0) || 1
    best.forEach(([b, v], q) => {
      SI[at * 4 + q] = b
      SW[at * 4 + q] = v / sum
    })
  }
  const index: number[] = []
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * w + i, b = a + 1, c = a + w, d = c + 1
    if (![a, b, c, d].every((q) => hit[q])) continue
    // no thread across a gap between two layers of cloth
    const z = [a, b, c, d].map((q) => depth[q])
    if (Math.max(...z) - Math.min(...z) > step * 4) continue
    if (side > 0) index.push(a, b, c, b, d, c)
    else index.push(a, c, b, b, c, d)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2))
  g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4))
  g.setIndex(index)
  return g
}

/** An emblem drawn in satin stitch, white on nothing. It fills in once the drawing has been read; `ready` tells when. */
export function crestTexture(svg: string, ready: () => void = () => {}, px = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const img = new Image()
  img.onload = () => {
    const c = canvas.getContext('2d')
    if (!c) return
    c.drawImage(img, 0, 0, px, px)
    // the lie of the threads: fine slanted lines, only where there is thread
    c.globalCompositeOperation = 'source-atop'
    c.strokeStyle = 'rgba(0,0,0,.3)'
    c.lineWidth = px / 200
    for (let i = -px; i < px; i += px / 64) {
      c.beginPath()
      c.moveTo(i, px)
      c.lineTo(i + px, 0)
      c.stroke()
    }
    map.needsUpdate = true
    ready()
  }
  const drawn = svg.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" color="#fff" `)
  img.src = `data:image/svg+xml,${encodeURIComponent(drawn)}`
  return map
}
