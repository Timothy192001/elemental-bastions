// A city's banners and flags in the scene: three cloths, each one instanced mesh of cloth and one of its bars or poles.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../../core/index.ts'
import { clothMaterials, stepClock, type ClothMaterials } from './bannerClothAnim.ts'
import { ALL_HUNG, isHung, planBannerSpots, type BannerSpot, type Hanging, type PerimeterLike } from './bannerSpots.ts'
import { generateBannerTexture, type BannerTexture } from './bannerTexture.ts'
import { CLOTHS, CLOTH_IDS, hemAt, isFlag, type ClothId } from './cloths.ts'
import type { CrestDesign, CutId } from './crestGenerator.ts'

export type BannerQuality = 'low' | 'medium' | 'high'

const LEVEL: Readonly<Record<BannerQuality, { pixels: number; along: number; across: number; round: number }>> = {
  low: { pixels: 56, along: 12, across: 12, round: 5 },
  medium: { pixels: 96, along: 16, across: 14, round: 6 },
  high: { pixels: 144, along: 26, across: 24, round: 10 },
}

/** The foot of a flag's pole to the top of its cloth (m). */
export const FLAG_TOP = 4.35

export interface CityBannersOptions {
  design: CrestDesign
  /** The city's walls (`buildCityPerimeter`), or spots of your own. */
  perimeter?: PerimeterLike
  spots?: readonly BannerSpot[]
  hanging?: Hanging
  /** 'low' on phones. */
  quality?: BannerQuality
  shadows?: boolean
}

export interface CityBanners {
  readonly group: THREE.Group
  readonly spots: readonly BannerSpot[]
  readonly design: CrestDesign
  readonly hanging: Hanging
  /** The new look comes on over the next three updates, one cloth each. */
  setDesign(design: CrestDesign): void
  setHanging(hanging: Hanging): void
  /** Once a frame. `wind`: 0 still, 1 a breeze (as it starts), 2 a storm. */
  update(dt: number, wind?: number): void
  dispose(): void
}

function clothGeometry(id: ClothId, cut: CutId, level: (typeof LEVEL)[BannerQuality]): THREE.BufferGeometry {
  const { width: W, height: H } = CLOTHS[id]
  const flag = isFlag(id)
  const nu = flag ? level.along : level.across
  const nd = flag ? Math.max(8, Math.round(level.across / 2 / 2) * 2) : level.along
  const pos: number[] = []
  const uv: number[] = []
  const at: number[] = []
  const index: number[] = []
  for (let j = 0; j <= nd; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * (flag ? hemAt(cut, id, j / nd) : 1)
      const d = (j / nd) * (flag ? 1 : hemAt(cut, id, i / nu))
      pos.push(flag ? u * W : (u - 0.5) * W, (flag ? FLAG_TOP : 0) - d * H, 0)
      uv.push(u, 1 - d)
      at.push(u, d)
      if (i < nu && j < nd) {
        const a = j * (nu + 1) + i
        const b = a + nu + 1
        index.push(a, b, b + 1, a, b + 1, a + 1)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aCloth', new THREE.Float32BufferAttribute(at, 2))
  g.setIndex(index)
  return g
}

const WOOD = 0x5a4231
const IRON = 0x34322f
const BRASS = 0xb08a4a

/** Bars with brackets back into the stone, or poles in their sockets. */
function fittings(id: ClothId, round: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = (g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0): void => {
    const c = new THREE.Color(color)
    g.translate(x, y, z)
    g.deleteAttribute('uv')
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3))
    parts.push(g)
  }
  const turned = (line: readonly (readonly [number, number])[]): THREE.BufferGeometry => new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), round)
  if (isFlag(id)) {
    const top = FLAG_TOP + 0.12
    add(turned([[0.13, 0], [0.13, 0.06], [0.075, 0.12], [0.07, 0.42], [0.045, 0.46]]), IRON)
    add(new THREE.CylinderGeometry(0.03, 0.045, top - 0.1, round, 1), WOOD, 0, (top - 0.1) / 2 + 0.1)
    add(turned([[0.028, 0], [0.075, 0.03], [0.05, 0.09], [0.02, 0.12], [0.055, 0.2], [0, 0.42]]), BRASS, 0, top)
    for (const y of [0.05, 0.5, 0.95]) add(new THREE.TorusGeometry(0.055, 0.011, 3, round + 1).rotateX(Math.PI / 2), BRASS, 0, FLAG_TOP - y * (CLOTHS.flag.height - 0.06) - 0.03)
  } else {
    const { width: W } = CLOTHS[id]
    const half = W / 2 + 0.12
    add(new THREE.CylinderGeometry(0.042, 0.042, half * 2, round, 1).rotateZ(Math.PI / 2), WOOD, 0, 0.03, -0.012)
    for (const side of [-1, 1]) {
      const tip = turned([[0.042, 0], [0.075, 0.03], [0.045, 0.08], [0.06, 0.13], [0, 0.3]])
      add(tip.rotateZ((-side * Math.PI) / 2), BRASS, side * half, 0.03, -0.012)
      add(new THREE.BoxGeometry(0.055, 0.075, 0.8), IRON, side * W * 0.36, 0.03, -0.4)
      add(new THREE.TorusGeometry(0.06, 0.014, 4, round + 2).rotateY(Math.PI / 2), IRON, side * W * 0.36, 0.03, -0.012)
    }
    // the cord it is laced on with
    const laces = round > 5 ? 7 : 3
    for (let i = 0; i < laces; i++) add(new THREE.TorusGeometry(0.05, 0.01, 3, 5).rotateY(Math.PI / 2 + 0.35), 0xcabf9f, (i / (laces - 1) - 0.5) * (W - 0.1), 0.03, -0.012)
  }
  const merged = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))
  for (const p of parts) p.dispose()
  return merged
}

interface BannerSet {
  id: ClothId
  spots: BannerSpot[]
  cloth: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  bars: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  phases: THREE.InstancedBufferAttribute
  maps: BannerTexture
  materials: ClothMaterials
}

/** A banner's own place in the ripples, from its name: taking one down never stirs the others. */
function phaseOf(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return ((h >>> 0) / 4294967296) * Math.PI * 2
}

export function createCityBanners(options: CityBannersOptions): CityBanners {
  const level = LEVEL[options.quality ?? 'medium']
  const spots = options.spots ?? (options.perimeter ? planBannerSpots(options.perimeter) : [])
  const clock = { uTime: { value: 0 }, uWind: { value: 1 } }
  const group = new THREE.Group()
  group.name = 'city-banners-plus'
  let design = options.design
  let hanging = options.hanging ?? ALL_HUNG
  let gone = false
  const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25, name: 'banner-fittings' })

  const sets: BannerSet[] = []
  for (const id of CLOTH_IDS) {
    const mine = spots.filter((s) => s.cloth === id)
    if (!mine.length) continue
    const maps = generateBannerTexture(design, { cloth: id, pixelsPerMetre: level.pixels })
    const materials = clothMaterials(id, clock, maps)
    const phases = new THREE.InstancedBufferAttribute(new Float32Array(mine.length), 1)
    const g = clothGeometry(id, design.cut, level)
    g.setAttribute('aPhase', phases)
    const cloth = new THREE.InstancedMesh(g, materials.cloth, mine.length)
    cloth.customDepthMaterial = materials.depth
    const bars = new THREE.InstancedMesh(fittings(id, level.round), wood, mine.length)
    cloth.name = `banner-${id}`
    bars.name = `banner-${id}-fittings`
    for (const m of [cloth, bars]) {
      m.castShadow = options.shadows ?? true
      m.receiveShadow = options.shadows ?? true
      group.add(m)
    }
    sets.push({ id, spots: mine, cloth, bars, phases, maps, materials })
  }

  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const place = (): void => {
    for (const set of sets) {
      let n = 0
      for (const s of set.spots) {
        if (!isHung(hanging, s.id)) continue
        matrix.compose(new THREE.Vector3(s.x, s.y, s.z), turn.setFromAxisAngle(up, s.yaw), new THREE.Vector3(s.scale, s.scale, s.scale))
        set.cloth.setMatrixAt(n, matrix)
        set.bars.setMatrixAt(n, matrix)
        set.phases.setX(n++, phaseOf(s.id))
      }
      set.phases.needsUpdate = true
      for (const m of [set.cloth, set.bars]) {
        m.count = n
        m.visible = n > 0
        m.instanceMatrix.needsUpdate = true
        if (n > 0) m.computeBoundingSphere()
      }
      // the cloth moves on the graphics card, past what the processor knows of it
      if (set.cloth.boundingSphere) set.cloth.boundingSphere.radius += 1.5
    }
  }
  place()

  let stale: BannerSet[] = []
  let painted = design.cut
  return {
    group,
    spots,
    get design() { return design },
    get hanging() { return hanging },
    setDesign(next) {
      design = next
      stale = [...sets]
      if (next.cut === painted) return
      painted = next.cut
      for (const set of sets) {
        const g = clothGeometry(set.id, next.cut, level)
        g.setAttribute('aPhase', set.phases)
        set.cloth.geometry.dispose()
        set.cloth.geometry = g
      }
    },
    setHanging(next) {
      hanging = next
      place()
    },
    update(dt, wind) {
      if (gone) return
      clock.uTime.value = stepClock(clock.uTime.value, dt)
      if (wind !== undefined) clock.uWind.value = clamp(wind, 0, 2)
      stale.shift()?.maps.repaint(design)
    },
    dispose() {
      if (gone) return
      gone = true
      group.removeFromParent()
      for (const set of sets) {
        set.maps.dispose()
        set.materials.cloth.dispose()
        set.materials.depth.dispose()
        for (const m of [set.cloth, set.bars]) {
          m.geometry.dispose()
          m.dispose()
        }
      }
      wood.dispose()
    },
  }
}

/** A flag's pole, for whoever has to walk round it: the same spots as circles. */
export const flagFeet = (spots: readonly BannerSpot[], hanging: Hanging = ALL_HUNG): { x: number; y: number; z: number; r: number }[] =>
  spots.filter((s) => s.cloth === 'flag' && isHung(hanging, s.id)).map((s) => ({ x: s.x, y: s.y, z: s.z, r: 0.14 * s.scale }))
