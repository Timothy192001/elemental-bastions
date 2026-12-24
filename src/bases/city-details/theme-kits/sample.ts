// A gatehouse bay that shows every surface of a kit at work: for looking at a theme, and as an example of
// building a module once and dressing it in any of them. One merged mesh per surface, so seven draw calls.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng } from '../../core/index.ts'
import { applyThemeToCityGroup, markSurface, metricUVs } from './apply.ts'
import type { CityThemeKit } from './kit.ts'
import type { SurfaceId } from './types.ts'

/** The bay stands on y = 0, looks along +Z and is about 9 m wide and 7 m high. The seed moves the small irregularities. */
export function buildThemeSample(kit: CityThemeKit, seed = kit.seed): THREE.Group {
  const rng = makeRng(seed)
  const parts = new Map<SurfaceId, THREE.BufferGeometry[]>()
  const add = (s: SurfaceId, g: THREE.BufferGeometry, x: number, y: number, z: number, turnX = 0): void => {
    const flat = g.index ? g.toNonIndexed() : g
    metricUVs(flat, s)
    flat.rotateX(turnX)
    flat.translate(x, y, z)
    const list = parts.get(s)
    if (list) list.push(flat)
    else parts.set(s, [flat])
  }
  const box = (s: SurfaceId, w: number, h: number, d: number, x: number, y: number, z: number, bevel = 0.04): void =>
    add(s, new RoundedBoxGeometry(w, h, d, 1, bevel), x, y, z)

  box('paver', 11, 0.2, 7, 0, -0.1, 1.5, 0.02)
  for (const side of [-1, 1]) {
    // Pier: battered plinth in three steps, shaft, corner stones, capital.
    const x = side * 3
    box('basalt', 3.1, 0.35, 2.3, x, 0.175, 0)
    box('basalt', 2.9, 0.45, 2.1, x, 0.55, 0)
    box('masonry', 2.6, 3.1, 1.8, x, 2.3, 0)
    for (let i = 0; i < 6; i++) {
      const long = i % 2 === 0 ? 0.62 : 0.4
      for (const edge of [-1, 1]) box('basalt', long, 0.44, 1.9, x + edge * (1.34 - long / 2), 1.02 + i * 0.5, 0, 0.05)
    }
    box('metal', 2.76, 0.12, 1.96, x, 3.86, 0, 0.03)
    box('masonry', 2.9, 0.22, 2.1, x, 4.02, 0)
    // Gate leaf, set back, with iron straps and studs.
    box('timber', 1.6, 3.6, 0.14, side * 0.82, 1.85, -0.35, 0.015)
    for (const y of [0.7, 1.9, 3.1]) {
      box('metal', 1.4, 0.14, 0.05, side * 0.86, y, -0.26, 0.015)
      for (let k = 0; k < 4; k++) add('metal', new THREE.IcosahedronGeometry(0.05, 1), side * (0.35 + k * 0.34), y, -0.23)
    }
    // Brackets under the eaves.
    for (const bx of [-0.9, 0, 0.9]) {
      box('timber', 0.2, 0.2, 2.9, x + bx, 4.62, 0, 0.03)
      box('timber', 0.18, 0.5, 0.18, x + bx, 4.36, 1.02, 0.03)
    }
    // Banner: hangs from a rod, belled by the air.
    const cloth = new THREE.PlaneGeometry(1, 2.2, 6, 12)
    const pos = cloth.getAttribute('position')
    const lean = rng() * 6
    for (let i = 0; i < pos.count; i++) {
      const drop = (1.1 - pos.getY(i)) / 2.2
      pos.setZ(i, drop * 0.1 + Math.sin(pos.getX(i) * 7 + drop * 3 + lean) * 0.045 * (0.3 + drop))
    }
    const flat = metricUVs(cloth, 'cloth')
    flat.computeVertexNormals()
    const uv = flat.getAttribute('uv')
    // Laid from its own edge, so the woven band sits at the same height on every banner.
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i) + 0.1)
    const open = flat.toNonIndexed().translate(x, 2.55, 1.08)
    parts.set('cloth', [...(parts.get('cloth') ?? []), open])
    box('metal', 1.25, 0.06, 0.06, x, 3.68, 1.08, 0.025)
  }
  // Lintel and frieze.
  box('timber', 3.7, 0.42, 0.7, 0, 3.9, 0.1, 0.05)
  box('masonry', 9, 0.3, 1.9, 0, 4.3, 0)
  // Roof: two slopes over boards, ridge and fascia.
  const slope = 0.52
  for (const side of [-1, 1]) {
    const run = 2.05
    add('roofTile', new RoundedBoxGeometry(9.6, 0.12, run / Math.cos(slope), 1, 0.03), 0, 5.32, side * run * 0.5, side * slope)
    add('timber', new RoundedBoxGeometry(9.4, 0.08, run / Math.cos(slope), 1, 0.02), 0, 5.2, side * run * 0.48, side * slope)
    box('timber', 9.6, 0.22, 0.09, 0, 4.74, side * 2.02, 0.02)
  }
  box('roofTile', 9.7, 0.26, 0.36, 0, 5.92, 0, 0.1)
  for (const x of [-4.75, 4.75]) box('metal', 0.18, 0.5, 0.46, x, 6, 0, 0.06)

  const group = new THREE.Group()
  group.name = 'city-theme-sample'
  const blank = new THREE.MeshStandardMaterial()
  for (const [s, list] of parts) {
    const mesh = markSurface(new THREE.Mesh(mergeGeometries(list), blank), s)
    for (const g of list) g.dispose()
    mesh.name = `sample-${s}`
    mesh.castShadow = s !== 'paver'
    mesh.receiveShadow = true
    group.add(mesh)
  }
  applyThemeToCityGroup(group, kit)
  blank.dispose()
  return group
}
