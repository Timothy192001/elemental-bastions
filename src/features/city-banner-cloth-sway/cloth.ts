// All the cloth of one view as a single mesh: one draw call, however much hangs there (and one more into the sun's shadow
// map where the city has one). Bars, staffs and finials are part of it. The ripples are the vertex shader's.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { DETAIL, LOOKS, SIZES, type ClothKind, type ClothQuality } from './looks.ts'
import { STAFF_BARE, type Hang } from './places.ts'
import { FREE_LEAN, SWAY_GLSL, WALL_LEAN } from './sway.ts'
import { COLUMNS, type ClothMaps } from './weave.ts'

/** How freely each kind moves: about this share of its length at the hem. */
const FREE: Readonly<Record<ClothKind, number>> = { tapestry: 0.05, banner: 0.085, pennant: 0.15 }

/** The bar's middle under the top of the cloth (m). */
const BAR = 0.055

export function clothGeometry(faction: FactionId, hangs: readonly Hang[], quality: ClothQuality): THREE.BufferGeometry {
  const detail = DETAIL[quality]
  const rnd = makeRng(97)
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const sway: number[] = []
  const lean: number[] = []
  const index: number[] = []
  const at = new THREE.Vector3()
  const up = new THREE.Vector3()

  /** A plain metal piece, in the frame `m`. */
  const metal = (which: 'gold' | 'iron', g: THREE.BufferGeometry, m: THREE.Matrix4): void => {
    const from = pos.length / 3
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    const [a, wide] = COLUMNS[which]
    for (let i = 0; i < p.count; i++) {
      pos.push(...at.fromBufferAttribute(p, i).applyMatrix4(m).toArray())
      nor.push(...up.fromBufferAttribute(n, i).transformDirection(m).toArray())
      uv.push((a + wide * (0.3 + 0.4 * ((i * 0.37) % 1))) / 1024, (i * 0.618) % 1)
      sway.push(0, 0, 0, 0)
      lean.push(0)
    }
    if (g.index) for (const i of g.index.array) index.push(from + i)
    else for (let i = 0; i < p.count; i++) index.push(from + i)
    g.dispose()
  }

  for (const h of hangs) {
    const s = SIZES[h.kind]
    const k = h.scale
    const width = s.width * k
    const staff = h.rake !== undefined
    const rake = h.rake ?? 0
    /** the cloth's own frame: across, and out of its face */
    const facing = staff ? h.yaw - Math.PI / 2 : h.yaw
    const ax = Math.cos(facing)
    const az = -Math.sin(facing)
    const [nx, nz] = [-az, ax]
    /** its top's middle */
    const run = staff ? STAFF_BARE + width / 2 : 0
    const cx = h.x + ax * run
    const cy = h.y + rake * run
    const cz = h.z + az * run
    const phase = rnd() * Math.PI * 2
    const free = FREE[h.kind] * LOOKS[faction].wind * (0.9 + rnd() * 0.2)

    // head, middles, hem: each its own piece of the picture
    const whole = s.head + s.middle + s.hem
    const [from, wide] = COLUMNS[h.kind]
    const cols = Math.max(2, Math.round(width / detail.column))
    let down = 0
    const strips: [number, number][] = [[0, s.head], ...Array.from({ length: h.middles }, (): [number, number] => [s.head, s.head + s.middle]), [s.head + s.middle, whole]]
    for (const [a, b] of strips) {
      const rows = Math.max(1, Math.round(((b - a) * k) / detail.row))
      const first = pos.length / 3
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        const across = (i / cols - 0.5) * width
        const y = down + ((b - a) * k * j) / rows
        pos.push(cx + ax * across, cy + rake * across - y, cz + az * across)
        nor.push(nx, 0, nz)
        uv.push((from + (wide * i) / cols) / 1024, 1 - mixed(a, b, j / rows) / whole)
        sway.push(across, y, free, phase)
        lean.push(staff ? FREE_LEAN : WALL_LEAN)
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const p = first + j * (cols + 1) + i
        const q = p + cols + 1
        index.push(p, q, q + 1, p, q + 1, p + 1)
      }
      down += (b - a) * k
    }

    // x across, y up, z out of the face; the bar lies along x
    const frame = new THREE.Matrix4().makeBasis(new THREE.Vector3(ax, 0, az), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz))
    if (staff) {
      // a staff out of the wall, with a gilt spearhead; the loops of the cloth run over it
      const tilt = new THREE.Matrix4().makeRotationZ(Math.atan(rake))
      const own = frame.setPosition(h.x, h.y - BAR * k, h.z).multiply(tilt)
      const long = (STAFF_BARE + width + 0.16) * Math.hypot(1, rake)
      const r = 0.032 * k
      metal('iron', new THREE.CylinderGeometry(r * 0.85, r * 1.15, long + 0.1, detail.round, 1).rotateZ(-Math.PI / 2).translate(long / 2 - 0.05, 0, 0), own)
      metal('iron', new THREE.CylinderGeometry(r * 2.3, r * 2.9, 0.09, detail.round, 1).rotateZ(-Math.PI / 2).translate(0.04, 0, 0), own)
      metal('gold', new THREE.SphereGeometry(r * 1.9, detail.round, 5).translate(long, 0, 0), own)
      metal('gold', new THREE.ConeGeometry(r * 2, 0.24 * k, 4).rotateZ(-Math.PI / 2).translate(long + 0.13 * k, 0, 0), own)
    } else {
      const back = h.back ?? 0.2
      const own = frame.setPosition(cx, cy - BAR * k, cz)
      const r = 0.034 * k
      const half = width / 2 + 0.1
      metal('iron', new THREE.CylinderGeometry(r, r, half * 2, detail.round, 1).rotateZ(Math.PI / 2).translate(0, 0, -r * 1.15), own)
      for (const e of [-1, 1]) {
        metal('gold', new THREE.SphereGeometry(r * 1.7, detail.round, 6).scale(1.25, 1, 1).translate(e * (half + 0.03), 0, -r * 1.15), own)
        metal('gold', new THREE.TorusGeometry(r * 1.25, r * 0.4, 4, detail.round).rotateY(Math.PI / 2).translate(e * (half - 0.05), 0, -r * 1.15), own)
        // an arm back to the wall
        metal('iron', new THREE.BoxGeometry(0.05 * k, 0.05 * k, back + 0.06).translate(e * (half - 0.02), 0, -(back + 0.06) / 2), own)
        metal('iron', new THREE.BoxGeometry(0.13 * k, 0.24 * k, 0.05).translate(e * (half - 0.02), 0, -back + 0.02), own)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 4))
  g.setAttribute('aLean', new THREE.Float32BufferAttribute(lean, 1))
  g.setIndex(index)
  return g
}

const mixed = (a: number, b: number, k: number): number => a + (b - a) * k

const MOVE = '#include <begin_vertex>\n transformed += normal * ebcsSway(position.xz).x;'

/** The cloth's surface, and what it is drawn with into the sun's shadow map. */
export function clothMaterials(maps: ClothMaps, time: THREE.IUniform<number>): { cloth: THREE.MeshStandardMaterial; shadow: THREE.MeshDepthMaterial } {
  const cloth = new THREE.MeshStandardMaterial({
    name: 'city-banner-cloth', map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.surface, metalnessMap: maps.surface,
    roughness: 1, metalness: 1, side: THREE.DoubleSide, alphaTest: 0.5,
  })
  cloth.onBeforeCompile = (s) => {
    s.uniforms.uSway = time
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${SWAY_GLSL}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        if (aSway.z > 0.0) {
          vec3 ebcsAt = ebcsSway(position.xz);
          objectNormal = normalize(vec3(normal.x - normal.z * ebcsAt.y, ebcsAt.z, normal.z + normal.x * ebcsAt.y));
        }`)
      .replace('#include <begin_vertex>', MOVE)
    s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', 'diffuseColor.a = texture2D(roughnessMap, vRoughnessMapUv).r;\n#include <alphatest_fragment>')
  }
  cloth.customProgramCacheKey = () => 'eb-city-banner-cloth-sway'
  const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: maps.surface, alphaTest: 0.5, side: THREE.DoubleSide })
  shadow.onBeforeCompile = (s) => {
    s.uniforms.uSway = time
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SWAY_GLSL}`).replace('#include <begin_vertex>', MOVE)
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a = texture2D(map, vMapUv).r;')
  }
  shadow.customProgramCacheKey = () => 'eb-city-banner-cloth-sway-shadow'
  return { cloth, shadow }
}
