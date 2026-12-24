// One centrepiece, ready to stand in a plaza: build it, place it, move it on every frame, give it back.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { BuildContext, GlowSpot, HeatSpot } from './build.ts'
import { buildFlameForgeBrazier } from './flameForgeBrazier.ts'
import { buildGaleWindSpire } from './galeWindSpire.ts'
import { makePalette } from './materials.ts'
import { GRADE_SCALE, SPECS, centerpieceSolids, cleanGrade, isFactionId, type CenterpieceGrade, type CenterpieceQuality } from './specs.ts'
import { buildStoneMonolithPlaza } from './stoneMonolithPlaza.ts'
import { buildTideGlacierFountain } from './tideGlacierFountain.ts'
import type { BaseCollider } from '../../walker/collide.ts'

export interface CenterpieceOptions {
  faction: FactionId
  /** The city's size, 1 starter .. 5 giant (its scale: `GRADE_SCALE`). Default 3. */
  grade?: CenterpieceGrade
  /** Where it stands, in the space of what `group` is added to. */
  x?: number
  y?: number
  z?: number
  /** The way its front faces (0 = +z). */
  yaw?: number
  /** 'low' for phones. Default 'high'. */
  quality?: CenterpieceQuality
  /** Default: not at 'low'. */
  shadows?: boolean
  /** The same number always gives the same ice, moss and stones. */
  seed?: number
  /** Where the game's scanned stone lies. */
  textures?: string
}

export interface CourtyardCenterpiece {
  group: THREE.Group
  faction: FactionId
  name: string
  scale: number
  /** What stops a walker, where it stands: for `buildShapes` of `src/bases/walker/`. */
  solids: BaseCollider[]
  /** Where lamps would go (it adds none), and the column of hot air for `PostFX.setHeat`'s `fires`: both in the
   *  space of the group's parent. */
  lights: GlowSpot[]
  heat: HeatSpot[]
  /** The stone's pictures have come. It can be shown before: a plain tone stands in. */
  ready: Promise<void>
  /** Every frame, seconds. */
  update(dt: number): void
  /** 0 night .. 1 day. */
  setDaylight(k: number): void
  info(): { triangles: number; draws: number; particles: number }
  dispose(): void
}

const BUILD: Readonly<Record<FactionId, (c: BuildContext) => void>> = {
  tide: buildTideGlacierFountain,
  stone: buildStoneMonolithPlaza,
  flame: buildFlameForgeBrazier,
  gale: buildGaleWindSpire,
}

export function createCourtyardCenterpiece(options: CenterpieceOptions): CourtyardCenterpiece {
  const { faction, x = 0, y = 0, z = 0, yaw = 0, seed = 1 } = options
  if (!isFactionId(faction)) throw new Error(`no such faction: ${String(faction)}`)
  const quality = options.quality ?? 'high'
  const scale = GRADE_SCALE[cleanGrade(options.grade ?? 3)]
  const palette = makePalette(options.textures ?? './textures/', quality === 'low')
  const root = new THREE.Group()
  root.name = `centerpiece-${faction}`
  root.position.set(x, y, z)
  root.rotation.y = yaw
  root.scale.setScalar(scale)

  const moves: ((time: number) => void)[] = []
  const lights: GlowSpot[] = []
  const heat: HeatSpot[] = []
  BUILD[faction]({
    root, palette, rnd: makeRng(seed), quality, shadows: options.shadows ?? quality !== 'low',
    pick: (low, medium, high) => (quality === 'low' ? low : quality === 'medium' ? medium : high),
    onMove: (m) => { moves.push(m) },
    lamp(lx, ly, lz, far, color, strength) {
      palette.clock.uLamp.value.set(lx, ly, lz, far)
      palette.clock.uLampCol.value.set(color).multiplyScalar(strength)
    },
    lights, heat,
  })
  const [c, s] = [Math.cos(yaw) * scale, Math.sin(yaw) * scale]
  const placed = <T extends { x: number; y: number; z: number }>(o: T): T => ({ ...o, x: x + o.x * c + o.z * s, y: y + o.y * scale, z: z - o.x * s + o.z * c })

  let time = 0
  let gone = false
  const go = (dt: number): void => {
    // a tab that slept does not make it jump
    time += Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0
    palette.clock.uTime.value = time
    for (const m of moves) m(time)
  }
  go(0)

  return {
    group: root, faction, name: SPECS[faction].name, scale,
    solids: centerpieceSolids(faction, { x, z, yaw, scale }),
    lights: lights.map((l) => ({ ...placed(l), radius: l.radius * scale })),
    heat: heat.map((h) => ({ ...placed(h), r: h.r * scale, h: h.h * scale })),
    ready: palette.ready,
    update(dt) { if (!gone) go(dt) },
    setDaylight(k) { palette.clock.uDay.value = Number.isFinite(k) ? Math.min(1, Math.max(0, k)) : 1 },
    info() {
      const out = { triangles: 0, draws: 0, particles: 0 }
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        const g = o.geometry as THREE.BufferGeometry
        const n = o instanceof THREE.InstancedMesh ? o.count : g instanceof THREE.InstancedBufferGeometry ? g.instanceCount : 1
        out.draws++
        out.triangles += ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * n
        if (o.name.startsWith('motes-')) out.particles += n
      })
      return out
    },
    dispose() {
      if (gone) return
      gone = true
      root.removeFromParent()
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        ;(o.geometry as THREE.BufferGeometry).dispose()
        if (o instanceof THREE.InstancedMesh) o.dispose()
      })
      root.clear()
      palette.dispose()
    },
  }
}
