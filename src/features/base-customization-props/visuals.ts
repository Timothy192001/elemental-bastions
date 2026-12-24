// What the props look like. Banners and guardians are the city's own (`banners-emblems-water`); braziers and crest shields
// are made here from the same kit, so nothing brings a light or a shader program of its own to every pad: one kit for
// each faction's style, shared by all that stands in it.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Kit, createFactionBanner, createGuardianStatue, emblemGeometry, resolveTheme, type Detail } from '../../bases/city-details/banners-emblems-water/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { BaseCollider, PolyCollider } from '../../bases/walker/index.ts'
import type { Pad, PropChoice } from './props.ts'

export interface PropView {
  readonly object: THREE.Object3D
  readonly colliders: readonly BaseCollider[]
  dispose(): void
}

/** How high each kind stands, for cameras and for bodies up on the walls (m). */
const TALL = { banner: 5, brazier: 2.4, statue: 4.6 } as const

/** What a part is made of, as the kit's `solid` material reads it at every corner. */
interface Finish { color: number; rough: number; metal?: number; glow?: number; grain?: number }
type Profile = readonly (readonly [radius: number, y: number])[]
type At = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number }

class Pieces {
  private readonly list: THREE.BufferGeometry[] = []

  add(shape: THREE.BufferGeometry, f: Finish, at: At = {}): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(at.x ?? 0, at.y ?? 0, at.z ?? 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    ))
    const n = g.attributes.position.count
    const { r, g: green, b } = new THREE.Color(f.color)
    const color = new Float32Array(n * 3)
    const surf = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      color.set([r, green, b], i * 3)
      surf.set([f.rough, f.metal ?? 0, f.glow ?? 0, f.grain ?? 1], i * 4)
    }
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
    g.setAttribute('color', new THREE.BufferAttribute(color, 3))
    g.setAttribute('surf', new THREE.BufferAttribute(surf, 4))
    g.clearGroups()
    this.list.push(g)
    return this
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list)
    for (const p of this.list) p.dispose()
    g.computeBoundingSphere()
    return g
  }
}

/** Turned round the upright axis; flat faces where `sides` is small. */
function turned(p: Profile, sides: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), sides, Math.PI / sides)
  if (sides > 8) return g
  const flat = g.toNonIndexed()
  g.dispose()
  flat.computeVertexNormals()
  return flat
}

const finishes = (kit: Kit) => {
  const p = kit.theme.palette
  return {
    stone: { color: p.stone, rough: 0.9 }, dark: { color: p.stoneDark, rough: 0.92 },
    metal: { color: p.metal, rough: 0.36, metal: 0.85, grain: 0.08 }, iron: { color: p.metalDark, rough: 0.5, metal: 0.75, grain: 0.15 },
    field: { color: p.field, rough: 0.55, grain: 0.12 }, band: { color: p.band, rough: 0.6, grain: 0.15 },
    inlay: { color: p.glow, rough: 0.5, glow: 0.9, grain: 0 },
  } satisfies Record<string, Finish>
}

/** Where the coals of each brazier lie, and how far they reach (m). */
const COALS: Readonly<Record<FactionId, readonly [y: number, r: number]>> = { stone: [1.2, 0.42], tide: [1.14, 0.46], flame: [1.3, 0.4], gale: [1.72, 0.32] }

function brazierBody(kit: Kit): THREE.BufferGeometry {
  const { faction, detail } = kit.theme
  const f = finishes(kit)
  const round = detail === 'low' ? 14 : 28
  const m = new Pieces()
  const bowl = (y: number, r: number, sides = round): void => {
    // (its outside, over the lip, and down the inside to the coals)
    m.add(turned([[0.1, y - 0.42], [r * 0.62, y - 0.32], [r * 1.02, y - 0.06], [r * 1.16, y + 0.1], [r * 1.22, y + 0.12], [r * 1.22, y + 0.17], [r * 1.08, y + 0.17], [r * 0.96, y - 0.04]], sides), f.iron)
    m.add(new THREE.TorusGeometry(r * 1.2, 0.028, 6, round), f.metal, { y: y + 0.15, rx: Math.PI / 2 })
  }
  const [y, r] = COALS[faction]
  if (faction === 'stone') {
    m.add(turned([[0, 0], [0.72, 0], [0.72, 0.16], [0.62, 0.22], [0.62, 0.28], [0.44, 0.36], [0.4, 0.78], [0.6, 0.9], [0.66, 0.96], [0.66, 1.3], [0.58, 1.34], [0.5, 1.34], [0.46, 1.16]], 4), f.stone)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      m.add(new THREE.BoxGeometry(0.34, 0.09, 0.04), f.inlay, { x: Math.sin(a) * 0.46, y: 1.12, z: Math.cos(a) * 0.46, ry: a })
    }
  } else if (faction === 'tide') {
    m.add(turned([[0, 0], [0.62, 0], [0.62, 0.1], [0.5, 0.2], [0.24, 0.34], [0.17, 0.52], [0.24, 0.7], [0.1, 0.8]], round), f.stone)
    m.add(turned([[0.18, 0.5], [0.23, 0.53], [0.18, 0.56]], round), f.inlay)
    bowl(y, r)
    // the shell's ribs, fanned up round the bowl
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2
      m.add(new THREE.ConeGeometry(0.13, 0.62, 5), f.stone, { x: Math.sin(a) * r * 1.12, y: y + 0.04, z: Math.cos(a) * r * 1.12, ry: a, rx: 0.42 })
    }
  } else if (faction === 'flame') {
    bowl(y, r)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      const [sx, cz] = [Math.sin(a), Math.cos(a)]
      const leg = new THREE.CatmullRomCurve3([[0.62, 0], [0.4, 0.34], [0.3, 0.72], [0.44, 1.12], [0.62, 1.62]].map(([d, h]) => new THREE.Vector3(sx * d, h, cz * d)))
      m.add(new THREE.TubeGeometry(leg, detail === 'low' ? 10 : 18, 0.042, 6), f.iron)
      m.add(new THREE.ConeGeometry(0.06, 0.24, 6), f.metal, { x: sx * 0.66, y: 1.7, z: cz * 0.66, ry: a, rx: 0.32 })
      m.add(new THREE.BoxGeometry(0.24, 0.06, 0.24), f.iron, { x: sx * 0.62, y: 0.03, z: cz * 0.62, ry: a })
    }
    m.add(new THREE.TorusGeometry(0.3, 0.025, 6, round), f.metal, { y: 0.72, rx: Math.PI / 2 })
  } else {
    m.add(turned([[0, 0], [0.5, 0], [0.5, 0.1], [0.36, 0.18], [0.14, 0.26], [0.1, 0.34]], 8), f.stone)
    m.add(new THREE.CylinderGeometry(0.05, 0.07, 1.2, 8), f.metal, { y: 0.86 })
    m.add(new THREE.TorusGeometry(0.11, 0.03, 6, round), f.metal, { y: 0.9, rx: Math.PI / 2 })
    bowl(y, r)
    // six reeds round the fire, bent outwards
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const reed = new THREE.CatmullRomCurve3([[0.34, 1.7], [0.44, 2.0], [0.4, 2.26], [0.52, 2.42]].map(([d, h]) => new THREE.Vector3(Math.sin(a) * d, h, Math.cos(a) * d)))
      m.add(new THREE.TubeGeometry(reed, 8, 0.018, 5), f.metal)
    }
  }
  const count = detail === 'low' ? 16 : 30
  for (let i = 0; i < count; i++) {
    const d = r * 0.88 * Math.sqrt((i + 0.5) / count)
    const a = i * 2.39996
    // (what glows does so in the faction's own light, green for Stone: only Flame's is a coal's)
    m.add(new THREE.IcosahedronGeometry(0.085 + (i % 3) * 0.018, 0), { color: i % 4 ? 0x8a2408 : 0x2a2320, rough: 0.95, glow: i % 4 && faction === 'flame' ? 0.7 : 0, grain: 0.4 },
      { x: Math.sin(a) * d, y: y - 0.05 + (i % 2) * 0.05, z: Math.cos(a) * d, rx: i, ry: i * 1.7 })
  }
  return m.build()
}

/** The flames, as the kit's own cards. */
function flames(kit: Kit): THREE.InstancedMesh {
  const [y, r] = COALS[kit.theme.faction]
  const n = kit.theme.detail === 'low' ? 4 : 6
  const card = kit.shared('decor-fire', () => new THREE.PlaneGeometry(1, 1, 1, 6))
  const fire = new THREE.InstancedMesh(card, kit.fire, n)
  const seeds = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const d = i ? r * 0.5 : 0
    const a = i * 2.39996
    fire.setMatrixAt(i, new THREE.Matrix4().makeTranslation(Math.sin(a) * d, y - 0.04, Math.cos(a) * d))
    seeds.set([(i * 0.37) % 1, i ? r * 1.5 : r * 2, i ? 0.78 + (i % 3) * 0.14 : 1.3, (i % 2 ? 1 : -1) * 0.05], i * 4)
  }
  card.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4))
  fire.computeBoundingSphere()
  // (the cards are stood up in the shader)
  if (fire.boundingSphere) fire.boundingSphere.radius += 1.4
  fire.name = 'fire'
  return fire
}

/** Each faction's shield as an outline, 1 from its middle to its top. */
const OUTLINES: Readonly<Record<FactionId, readonly (readonly [number, number])[]>> = {
  stone: [[-0.78, 1], [0.78, 1], [0.86, 0.9], [0.86, -0.3], [0.5, -0.86], [0, -1.08], [-0.5, -0.86], [-0.86, -0.3], [-0.86, 0.9]],
  tide: Array.from({ length: 28 }, (_, i) => [Math.sin((i / 28) * Math.PI * 2) * 0.96, Math.cos((i / 28) * Math.PI * 2) * 0.96] as const),
  flame: [[0, 1.12], [0.36, 0.8], [0.84, 0.94], [0.8, 0.1], [0.56, -0.5], [0, -1.14], [-0.56, -0.5], [-0.8, 0.1], [-0.84, 0.94], [-0.36, 0.8]],
  gale: [[0, 1.16], [0.34, 0.92], [0.62, 0.46], [0.7, 0], [0.62, -0.46], [0.34, -0.92], [0, -1.16], [-0.34, -0.92], [-0.62, -0.46], [-0.7, 0], [-0.62, 0.46], [-0.34, 0.92]],
}
/** Half a shield's height (m). */
const SHIELD = 0.74

/** Looks along +z, its back at z = 0. */
function shieldBody(kit: Kit): THREE.BufferGeometry {
  const { faction } = kit.theme
  const f = finishes(kit)
  const m = new Pieces()
  const slab = (k: number, depth: number, bevel: number): THREE.BufferGeometry => {
    const shape = new THREE.Shape(OUTLINES[faction].map(([x, y]) => new THREE.Vector2(x * k, y * k)))
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, steps: 1 })
  }
  m.add(slab(SHIELD, 0.1, 0.035), f.metal, { z: 0.04 })
  m.add(slab(SHIELD * 0.88, 0.05, 0.02), f.band, { z: 0.16 })
  m.add(slab(SHIELD * 0.79, 0.05, 0.02), f.field, { z: 0.19 })
  m.add(emblemGeometry(faction, SHIELD * 0.46, 0.05), f.metal, { z: 0.27 })
  const rivet = kit.theme.detail === 'low' ? 5 : 8
  OUTLINES[faction].forEach(([x, y], i) => {
    if (faction === 'tide' && i % 4) return
    m.add(new THREE.SphereGeometry(0.036, rivet, 4), f.iron, { x: x * SHIELD * 0.93, y: y * SHIELD * 0.93, z: 0.18 })
  })
  return m.build()
}

/** A ring of corners round a pad, for what brings no collider of its own. */
const round = (pad: Pad, r: number, height: number): PolyCollider => ({
  kind: 'poly', height,
  points: Array.from({ length: 8 }, (_, i) => [pad.x + Math.sin(((i + 0.5) / 8) * Math.PI * 2) * r, pad.z + Math.cos(((i + 0.5) / 8) * Math.PI * 2) * r] as const),
})

/** Makes props, and keeps what they share. */
export class PropWorkshop {
  private readonly kits = new Map<FactionId, { kit: Kit; used: number }>()
  private readonly detail: Detail
  private readonly shadows: boolean

  constructor(detail: Detail, shadows: boolean) {
    this.detail = detail
    this.shadows = shadows
  }

  /** The prop, standing on its pad. One for a wall is hung by the stage (stage.ts). */
  make(pad: Pad, { kind, style }: PropChoice): PropView {
    let held = this.kits.get(style)
    if (!held) this.kits.set(style, (held = { kit: new Kit(resolveTheme({ faction: style, detail: this.detail })), used: 0 }))
    const { kit } = held
    held.used++
    let made: { object: THREE.Object3D; colliders: readonly BaseCollider[]; dispose(): void }
    try {
      made = kind === 'banner' || kind === 'statue' ? this.landmark(kit, pad, kind) : this.own(kit, pad, kind)
    } catch (e) {
      this.leave(style)
      throw e
    }
    const { object, colliders } = made
    object.name = `decor-${pad.id}`
    object.traverse((o) => {
      if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) {
        o.castShadow = this.shadows
        o.receiveShadow = true
      }
    })
    let there = true
    return {
      object, colliders,
      dispose: () => {
        if (!there) return
        there = false
        object.removeFromParent()
        made.dispose()
        this.leave(style)
      },
    }
  }

  private landmark(kit: Kit, pad: Pad, kind: 'banner' | 'statue') {
    const placements = [{ x: pad.x, z: pad.z, yaw: pad.yaw, scale: kind === 'statue' ? 0.95 : 1 }]
    const l = kind === 'statue' ? createGuardianStatue(kit, { placements }) : createFactionBanner(kit, { kind: 'war', placements })
    return { object: l.object, colliders: l.colliders.map((c) => ({ ...c, height: TALL[kind] })), dispose: () => l.dispose() }
  }

  private own(kit: Kit, pad: Pad, kind: 'brazier' | 'shield') {
    const object = new THREE.Group()
    const body = new THREE.Mesh(kit.shared(`decor-${kind}`, () => (kind === 'brazier' ? brazierBody(kit) : shieldBody(kit))), kit.solid)
    object.add(body)
    const fire = kind === 'brazier' ? flames(kit) : null
    if (fire) object.add(fire)
    object.position.set(pad.x, 0, pad.z)
    object.rotation.y = pad.yaw
    return { object, colliders: kind === 'brazier' ? [round(pad, 0.66, TALL.brazier)] : [], dispose: () => void fire?.dispose() }
  }

  /** The last one out frees the kit's pictures and geometry. */
  private leave(style: FactionId): void {
    const held = this.kits.get(style)
    if (!held || --held.used > 0) return
    this.kits.delete(style)
    held.kit.dispose()
  }

  /** Cloth, fire and water, once a frame. */
  update(dt: number): void {
    for (const { kit } of this.kits.values()) kit.update(dt)
  }

  get kitsInUse(): number {
    return this.kits.size
  }

  dispose(): void {
    for (const { kit } of this.kits.values()) kit.dispose()
    this.kits.clear()
  }
}
