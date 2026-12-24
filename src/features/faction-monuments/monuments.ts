// A monument in the city's scene: the design's meshes, what moves on it, and its light when it blesses somebody. It adds
// no light source, and nothing that would make another shader compile again.
import * as THREE from 'three'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { grain, type SurfaceId } from './carving.ts'
import { DESIGNS } from './designs.ts'
import { REACH } from './place.ts'

/** Metres of landmark for each of the tokens' `landmarkToWallHeight`: between the outpost's walls (5) and a man. */
const SCALE = 3
export const heightOf = (f: FactionId): number => FACTION_TOKENS[f].proportions.landmarkToWallHeight * SCALE

/** Seconds a blessing is seen for, and what is left of the movement for people who asked for less. */
const BLESS = 2.2
const CALM = 0.25

export interface Monument {
  readonly group: THREE.Group
  readonly height: number
  update(dt: number): void
  /** The player carries this one's blessing: it burns brighter. */
  setHeld(on: boolean): void
  /** The moment it is given. */
  bless(): void
  dispose(): void
}

function materialsOf(f: FactionId, map: THREE.Texture): Record<SurfaceId, THREE.MeshStandardMaterial> {
  const { materials: m } = FACTION_TOKENS[f]
  // (the colour itself is in the vertices)
  const make = (name: SurfaceId, s: { roughness: number; metalness: number; emissive?: string; emissiveIntensity?: number }, relief = 0): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({
      name: `monument-${name}`, vertexColors: true, map, roughness: s.roughness, metalness: s.metalness,
      emissive: s.emissive ?? 0, emissiveIntensity: s.emissiveIntensity ?? 0, ...(relief ? { bumpMap: map, bumpScale: relief } : {}),
    })
  return {
    stone: make('stone', { ...m.primaryStone, emissive: undefined }, 1.6),
    trim: make('trim', { ...m.trim, emissive: undefined }, 1),
    metal: make('metal', { ...m.metal, emissive: undefined }, 0.6),
    glow: make('glow', m.glow),
    cloth: make('cloth', { roughness: 0.9, metalness: 0 }),
    // (ice holds a little of the glow in it)
    ice: make('ice', { roughness: 0.14, metalness: 0, emissive: m.glow.emissive, emissiveIntensity: m.glow.emissiveIntensity * 0.16 }, 0.5),
  }
}

export function buildMonument(f: FactionId, calm = false): Monument {
  const height = heightOf(f)
  const { carving, moving } = DESIGNS[f](height)
  const group = new THREE.Group()
  group.name = `faction-monument-${f}`
  const map = grain()
  const mats = materialsOf(f, map)
  const geometries: THREE.BufferGeometry[] = []
  const parts: { o: THREE.Object3D; move: (o: THREE.Object3D, t: number) => void }[] = []
  for (const [part, bin] of carving.finish()) {
    const o = part ? new THREE.Group() : group
    if (part) {
      const { at, move } = moving[part]
      o.position.set(...at)
      group.add(o)
      parts.push({ o, move })
    }
    for (const [surface, g] of bin) {
      const mesh = new THREE.Mesh(g, mats[surface])
      mesh.castShadow = surface !== 'glow'
      mesh.receiveShadow = true
      geometries.push(g)
      o.add(mesh)
    }
  }
  // a ring of light on the ground: faint while the blessing is carried, and it runs out as it is given
  const { emissive, emissiveIntensity } = FACTION_TOKENS[f].materials.glow
  const ringMat = new THREE.MeshBasicMaterial({ name: 'monument-ring', color: emissive, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  const ring = new THREE.Mesh(new THREE.RingGeometry(REACH + 0.08, REACH + 0.24, 64).rotateX(-Math.PI / 2), ringMat)
  ring.position.y = 0.05
  ring.visible = false
  geometries.push(ring.geometry)
  group.add(ring)

  let time = 0
  let held = false
  let left = 0
  const pace = calm ? CALM : 1
  const pose = (): void => {
    for (const { o, move } of parts) move(o, time)
    const k = left / BLESS
    const breath = calm ? 0 : 0.12 * Math.sin(time * 1.7)
    mats.glow.emissiveIntensity = emissiveIntensity * ((held ? 1.35 : 1) + breath + 1.8 * k * k)
    ring.visible = held || left > 0
    ringMat.opacity = Math.min(1, (held ? 0.4 : 0) + breath + 0.9 * k)
    ring.scale.setScalar(left > 0 && !calm ? 1 + 1.4 * k * (1 - k) * 2 : 1)
  }
  pose()
  return {
    group, height,
    update(dt) {
      time += dt * pace
      left = Math.max(0, left - dt)
      pose()
    },
    setHeld(on) {
      held = on
    },
    bless() {
      left = BLESS
    },
    dispose() {
      group.removeFromParent()
      for (const g of geometries) g.dispose()
      for (const m of [...Object.values(mats), ringMat]) m.dispose()
      map.dispose()
    },
  }
}
