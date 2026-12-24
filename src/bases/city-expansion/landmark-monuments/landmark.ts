// One landmark, ready to stand in a city: build it, move it on every frame, give it back.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { BaseCollider } from '../../walker/index.ts'
import { Builder, type Quality } from './builder.ts'
import { buildFlame } from './flame.ts'
import { buildGale } from './gale.ts'
import { LANDMARKS, cleanSeed, isFactionId, landmarkBuff, type LandmarkBuff, type LandmarkLevel } from './specs.ts'
import { buildStone } from './stone.ts'
import { holdSurfaces } from './surfaces.ts'
import { buildTide } from './tide.ts'

export interface LandmarkOptions {
  faction: FactionId
  /** The same seed always gives the same landmark. */
  seed?: number
  /** 4 as first raised, 5 finished. Default 5. */
  level?: LandmarkLevel
  /** 'low' for phones: about half the triangles and particles. */
  quality?: Quality
  /** Meshes cast and receive shadows. Default: only at 'high'. */
  shadows?: boolean
  /** Where the game's scanned stone lies. Default './textures/'. */
  textures?: string
}

/** Somewhere light comes from, for a host that places its own lamps (the landmark adds none). */
export interface LandmarkLight { x: number; y: number; z: number; color: number; radius: number }

export interface FactionLandmark {
  /** Stands on y = 0, its front to +z. Place, turn and scale this. */
  group: THREE.Group
  faction: FactionId
  level: LandmarkLevel
  name: string
  /** Metres to the highest solid point. */
  height: number
  radius: number
  buff: LandmarkBuff
  /** What stops a walker, in the landmark's own metres. For its place in a city: `placeSolids`. */
  solids: readonly BaseCollider[]
  lights: readonly LandmarkLight[]
  /** Every frame, seconds. With the camera, fine detail is left out from afar. */
  update(dt: number, camera?: THREE.Camera): void
  /** 0 night .. 1 day: lamps and runes burn brighter in the dark, smoke and mist dim. For every landmark of this faction. */
  setDaylight(k: number): void
  /** The unlock: it rises out of the ground over this long. `onDone` when it stands. */
  reveal(seconds?: number, onDone?: () => void): void
  info(): { triangles: number; meshes: number; instances: number }
  dispose(): void
}

const BUILD: Readonly<Record<FactionId, (b: Builder) => void>> = { tide: buildTide, stone: buildStone, flame: buildFlame, gale: buildGale }

/** Fine detail goes past this many of the landmark's own metres, and comes back a little nearer. */
export const FINE_RANGE = { low: 90, high: 170, back: 0.9 } as const

export function buildFactionLandmark(options: LandmarkOptions): FactionLandmark {
  const { faction } = options
  if (!isFactionId(faction)) throw new Error(`no such faction: ${String(faction)}`)
  const level: LandmarkLevel = options.level === 4 ? 4 : 5
  const quality: Quality = options.quality ?? 'high'
  const surfaces = holdSurfaces(faction, options.textures ?? './textures/')
  const b = new Builder(surfaces, cleanSeed(options.seed), level, quality, options.shadows ?? quality === 'high')
  BUILD[faction](b)
  const ownMaterials = b.done()

  const group = new THREE.Group()
  group.name = `landmark-${faction}`
  // What the reveal moves, so the host's own placing of `group` is never touched.
  group.add(b.group)

  const spec = LANDMARKS[faction]
  const fineAt = FINE_RANGE[quality]
  const eye = new THREE.Vector3()
  const here = new THREE.Vector3()
  const size = new THREE.Vector3()
  let time = 0
  let rising: { t: number; seconds: number; done?: () => void } | null = null
  let gone = false
  for (const move of b.movers) move(0, 0)

  const lay = (): void => {
    if (!rising) { b.group.position.set(0, 0, 0); return }
    const t = Math.min(1, rising.t / rising.seconds)
    const k = t * t * (3 - 2 * t)
    const shake = (1 - t) * Math.min(1, t * 12) * 0.12
    b.group.position.set(shake * Math.sin(time * 43), -(spec.height[level] + 3) * (1 - k), shake * Math.cos(time * 37))
  }

  return {
    group, faction, level, name: spec.name, height: spec.height[level], radius: spec.radius,
    buff: landmarkBuff(faction, level)!,
    solids: b.solids, lights: b.lights,
    update(dt, camera) {
      if (gone) return
      const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0
      time += step
      surfaces.time.value = time
      if (rising) {
        rising.t += step
        const over = rising.t >= rising.seconds ? rising : null
        if (over) rising = null
        lay()
        over?.done?.()
        if (gone) return
      }
      if (camera) {
        camera.getWorldPosition(eye)
        group.getWorldPosition(here)
        group.getWorldScale(size)
        // To the nearest point of its axis: someone at the top is as near as someone at its foot.
        here.y = Math.min(Math.max(eye.y, here.y), here.y + spec.height[level] * size.y)
        const far = eye.distanceTo(here) / (size.x || 1)
        b.fine.visible = far < fineAt * (b.fine.visible ? 1 : FINE_RANGE.back)
      }
      for (const move of b.movers) move(time, step)
    },
    setDaylight(k) {
      const day = Number.isFinite(k) ? Math.min(1, Math.max(0, k)) : 1
      surfaces.glow.value = 1.5 - 0.5 * day
      surfaces.day.value = 0.16 + 0.84 * day
    },
    reveal(seconds = 9, onDone) {
      if (gone) return
      rising = { t: 0, seconds: Math.max(0.1, seconds), done: onDone }
      lay()
    },
    info() {
      let triangles = 0, meshes = 0, instances = 0
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        const g = o.geometry as THREE.BufferGeometry
        const n = o instanceof THREE.InstancedMesh ? o.count : g instanceof THREE.InstancedBufferGeometry ? g.instanceCount : 1
        meshes++
        if (n > 1) instances += n
        triangles += ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * n
      })
      return { triangles, meshes, instances }
    },
    dispose() {
      if (gone) return
      gone = true
      rising = null
      group.removeFromParent()
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        ;(o.geometry as THREE.BufferGeometry).dispose()
        if (o instanceof THREE.InstancedMesh) o.dispose()
      })
      group.clear()
      for (const m of ownMaterials) m.dispose()
      surfaces.drop()
    },
  }
}

/** A landmark's solids where it stands: moved to (x, z), turned by `yaw`, scaled. */
export function placeSolids(solids: readonly BaseCollider[], x: number, z: number, yaw = 0, scale = 1): BaseCollider[] {
  const c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale
  return solids.map((o) => {
    const pts = o.kind === 'poly' ? o.points : ([[o.minX, o.minZ], [o.maxX, o.minZ], [o.maxX, o.maxZ], [o.minX, o.maxZ]] as const)
    return {
      kind: 'poly' as const,
      points: pts.map(([px, pz]) => [x + px * c + pz * s, z - px * s + pz * c] as const),
      ...(o.height === undefined ? {} : { height: o.height * scale }),
    }
  })
}
