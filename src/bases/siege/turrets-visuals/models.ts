// The siege turrets' shapes: four machines, each a standing part, a part that turns to the target and a part that moves
// as it is loaded and fired, and the limbs of their crews. Every part is one merged geometry, and all of them (wood,
// iron, bronze, stone, cloth, skin) wear one material, so the lot is one shader program.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { noiseUniform } from '../../../game/element-glsl.ts'
import type { FactionId } from '../../core/index.ts'
import { BODY, MACHINES } from './rules.ts'

interface Stuff {
  color: number
  rough: number
  metal: number
  /** 0 metal, 1 timber, 2 stone, 3 cloth, 4 skin */
  grain: number
  /** Shines with the machine's glow. */
  glow?: number
  /** Takes the faction's colour. */
  dye?: boolean
}

const OAK: Stuff = { color: 0x7a5233, rough: 0.82, metal: 0, grain: 1 }
const DARK_OAK: Stuff = { color: 0x4a3222, rough: 0.8, metal: 0, grain: 1 }
const PALE_WOOD: Stuff = { color: 0xb08a5a, rough: 0.7, metal: 0, grain: 1 }
const IRON: Stuff = { color: 0x4b4d52, rough: 0.5, metal: 0.8, grain: 0 }
const BLACK_IRON: Stuff = { color: 0x4a4648, rough: 0.58, metal: 0.6, grain: 0 }
const BRONZE: Stuff = { color: 0xa9743a, rough: 0.38, metal: 0.85, grain: 0 }
const SILVER: Stuff = { color: 0xb9c6cc, rough: 0.32, metal: 0.8, grain: 0 }
const STONE: Stuff = { color: 0x8b8678, rough: 0.95, metal: 0, grain: 2 }
const BOULDER: Stuff = { color: 0x75695a, rough: 0.95, metal: 0, grain: 2 }
const ROPE: Stuff = { color: 0xb59d70, rough: 1, metal: 0, grain: 3 }
const PAINT: Stuff = { color: 0xffffff, rough: 0.6, metal: 0, grain: 1, dye: true }
const CLOTH: Stuff = { color: 0xffffff, rough: 0.95, metal: 0, grain: 3, dye: true }
const TROUSERS: Stuff = { color: 0x3a3732, rough: 0.95, metal: 0, grain: 3 }
const LEATHER: Stuff = { color: 0x4d3524, rough: 0.7, metal: 0, grain: 3 }
const STRAW: Stuff = { color: 0xb8a06c, rough: 0.95, metal: 0, grain: 3 }
const SKIN: Stuff = { color: 0xb98562, rough: 0.7, metal: 0, grain: 4 }
const HAIR: Stuff = { color: 0x1c1613, rough: 0.8, metal: 0, grain: 3 }
const COALS: Stuff = { color: 0xf0480c, rough: 1, metal: 0, grain: 2, glow: 1 }
const FROST: Stuff = { color: 0x9fe4ff, rough: 0.2, metal: 0, grain: 2, glow: 0.45 }
const WIND_RUNE: Stuff = { color: 0xcdf6ee, rough: 0.4, metal: 0, grain: 0, glow: 0.6 }

type V3 = readonly [number, number, number]

class Shape {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly m = new THREE.Matrix4()
  private readonly e = new THREE.Euler()

  add(g: THREE.BufferGeometry, s: Stuff, at: V3, turn: V3 = [0, 0, 0]): this {
    const n = g.index ? g.toNonIndexed() : g
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal') n.deleteAttribute(name)
    const count = n.attributes.position.count
    // the part's own place before it is set, longest way first: the timber's grain runs along it
    n.computeBoundingBox()
    const size = n.boundingBox!.getSize(new THREE.Vector3())
    const [i, j, k] = size.y >= size.x && size.y >= size.z ? [1, 0, 2] : size.z >= size.x ? [2, 0, 1] : [0, 1, 2]
    const pos = n.attributes.position.array
    const loc = new Float32Array(count * 3), color = new Float32Array(count * 3), stuff = new Float32Array(count * 4), dye = new Float32Array(count)
    const c = new THREE.Color(s.color)
    const shift = this.list.length * 0.37
    for (let v = 0; v < count; v++) {
      loc[v * 3] = pos[v * 3 + i] + shift
      loc[v * 3 + 1] = pos[v * 3 + j] + shift * 1.7
      loc[v * 3 + 2] = pos[v * 3 + k]
      c.toArray(color, v * 3)
      stuff.set([s.rough, s.metal, s.grain, s.glow ?? 0], v * 4)
      dye[v] = s.dye ? 1 : 0
    }
    n.setAttribute('aLoc', new THREE.BufferAttribute(loc, 3))
    n.setAttribute('color', new THREE.BufferAttribute(color, 3))
    n.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 4))
    n.setAttribute('aDye', new THREE.BufferAttribute(dye, 1))
    n.applyMatrix4(this.m.makeRotationFromEuler(this.e.set(...turn)).setPosition(...at))
    this.list.push(n)
    return this
  }

  box(w: number, h: number, d: number, s: Stuff, at: V3, turn?: V3): this {
    return this.add(new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.16), s, at, turn)
  }

  rod(r0: number, r1: number, h: number, s: Stuff, at: V3, turn?: V3, sides = 10): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, sides), s, at, turn)
  }

  hoop(r: number, tube: number, s: Stuff, at: V3, turn?: V3, around = 18): this {
    return this.add(new THREE.TorusGeometry(r, tube, 6, around), s, at, turn)
  }

  turned(outline: readonly (readonly [number, number])[], s: Stuff, at: V3, turn?: V3, around = 16): this {
    return this.add(new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), around), s, at, turn)
  }

  /** The same thing on the left and on the right. */
  pair(put: (side: 1 | -1) => void): this {
    put(1)
    put(-1)
    return this
  }

  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list, false)
    if (!g) throw new Error('turret parts do not merge')
    for (const p of this.list) p.dispose()
    return g
  }
}

export interface MachineShapes {
  /** Stands still. */
  base: THREE.BufferGeometry
  /** Turns to the target. */
  mount: THREE.BufferGeometry
  /** Tips, swings and recoils; its origin is the pivot. */
  arm: THREE.BufferGeometry
}

const LIE = Math.PI / 2

/** A field stone: lumps and flat split faces, no ball. */
function boulder(r: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    let k = 0.94 + 0.08 * Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 - seed * 1.3) + 0.05 * Math.sin(z * 5.3 + x * 2 + seed * 2)
    for (let c = 0; c < 5; c++) {
      const a = c * 2.4 + seed, h = Math.sin(c * 1.9 + seed * 0.7) * 0.8, f = Math.sqrt(1 - h * h)
      const d = x * Math.cos(a) * f + y * h + z * Math.sin(a) * f
      if (d * k > 0.78) k = 0.78 / d
    }
    p.setXYZ(i, x * k * r, y * k * r, z * k * r)
  }
  g.computeVertexNormals()
  return g
}

/** A low round of dressed stone with an iron track for the machine to turn on. */
function platform(s: Shape, track: Stuff): Shape {
  s.rod(1.02, 0.96, 0.16, STONE, [0, 0.08, 0], undefined, 20)
  s.hoop(0.84, 0.045, track, [0, 0.17, 0], [LIE, 0, 0], 26)
  return s
}

function wheel(s: Shape, x: number, y: number, z: number, r: number, stuff: Stuff): void {
  s.hoop(r, 0.025, stuff, [x, y, z], [0, LIE, 0], 14)
  for (let i = 0; i < 3; i++) s.rod(0.014, 0.014, r * 2, stuff, [x, y, z], [(i * Math.PI) / 3, 0, 0], 5)
}

/** A shield before the crew in the faction's colour, with a slot to shoot through. */
function mantlet(s: Shape, z: number, high: number, rim: Stuff): void {
  s.pair((side) => {
    s.box(0.5, high, 0.07, PAINT, [side * 0.62, 0.2 + high / 2, z], [-0.12, side * -0.22, 0])
    s.box(0.54, 0.06, 0.1, rim, [side * 0.62, 0.21 + high, z - high * 0.06], [-0.12, side * -0.22, 0])
    s.add(new THREE.SphereGeometry(0.07, 10, 6, 0, Math.PI * 2, 0, LIE), rim, [side * 0.62, 0.24 + high / 2, z + 0.03], [LIE - 0.12, 0, 0])
  })
}

function flame(): MachineShapes {
  const base = platform(new Shape(), BLACK_IRON)
  // the rack of fire pots, and the brazier they are lit at
  base.box(0.5, 0.06, 0.95, DARK_OAK, [1.98, 0.34, 0.5])
  for (const [dx, dz] of [[-0.2, -0.4], [0.2, -0.4], [-0.2, 0.4], [0.2, 0.4]]) base.box(0.07, 0.34, 0.07, DARK_OAK, [1.98 + dx, 0.17, 0.5 + dz])
  for (let i = 0; i < 5; i++) {
    const x = 1.98 + (i % 2 ? 0.13 : -0.11), z = 0.16 + i * 0.17
    base.add(new THREE.SphereGeometry(0.13, 12, 8), BLACK_IRON, [x, 0.48, z])
    base.rod(0.05, 0.04, 0.06, BRONZE, [x, 0.61, z])
  }
  base.turned([[0.05, 0], [0.12, 0.3], [0.1, 0.5], [0.3, 0.72], [0.33, 0.8], [0.28, 0.8], [0.1, 0.62]], BLACK_IRON, [1.5, 0, 1.55])
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.075 * Math.sqrt(i)
    base.add(boulder(0.085, i), COALS, [1.5 + Math.cos(a) * r, 0.8 - r * 0.18, 1.55 + Math.sin(a) * r], [a, i, 0])
  }

  const mount = new Shape()
  mount.rod(0.82, 0.78, 0.14, BLACK_IRON, [0, 0.27, 0], undefined, 22)
  mount.pair((side) => {
    // cheeks that carry the barrel
    mount.box(0.13, 0.66, 0.86, DARK_OAK, [side * 0.46, 0.62, -0.1])
    mount.box(0.15, 0.08, 0.9, BLACK_IRON, [side * 0.46, 0.96, -0.1])
    mount.box(0.15, 0.62, 0.07, BLACK_IRON, [side * 0.46, 0.62, 0.28])
    mount.rod(0.13, 0.13, 0.2, BRONZE, [side * 0.47, 0.86, -0.1], [0, 0, LIE], 14)
  })
  mount.box(0.8, 0.14, 0.16, DARK_OAK, [0, 0.42, 0.24])
  wheel(mount, -0.66, 1.02, -0.45, 0.2, BRONZE)
  mount.rod(0.03, 0.03, 0.2, BRONZE, [-0.58, 1.02, -0.45], [0, 0, LIE], 8)
  mantlet(mount, 0.74, 0.5, BLACK_IRON)

  // a squat bell-mouthed barrel along +z
  const arm = new Shape()
  arm.turned(
    [[0, -0.52], [0.2, -0.5], [0.34, -0.36], [0.38, -0.1], [0.36, 0.2], [0.33, 0.52], [0.35, 0.72], [0.43, 0.92], [0.44, 1], [0.34, 1], [0.27, 0.8], [0.26, 0.3], [0, 0.25]],
    BLACK_IRON, [0, 0, 0], [LIE, 0, 0], 22,
  )
  for (const [z, r] of [[-0.3, 0.375], [0.12, 0.385], [0.56, 0.35]]) arm.hoop(r, 0.035, BRONZE, [0, 0, z], undefined, 22)
  arm.hoop(0.4, 0.05, BRONZE, [0, 0, 0.98], undefined, 22)
  arm.add(new THREE.CircleGeometry(0.26, 16), COALS, [0, 0, 0.42])
  // vents over the fire chamber
  for (let i = -1; i <= 1; i++) arm.box(0.035, 0.03, 0.22, COALS, [i * 0.13, 0.362 - Math.abs(i) * 0.024, -0.08])
  arm.rod(0.05, 0.07, 0.12, BRONZE, [0, 0, -0.56], [LIE, 0, 0])
  return { base: base.done(), mount: mount.done(), arm: arm.done() }
}

function stone(): MachineShapes {
  const base = platform(new Shape(), IRON)
  // the heap of boulders
  const heap: V3[] = [[2.1, 0.22, -0.55], [2.2, 0.2, -0.05], [1.78, 0.2, -0.28], [2.02, 0.56, -0.3]]
  heap.forEach((at, i) => base.add(boulder(0.3 - i * 0.012, i), BOULDER, at, [i, i * 2, 0]))

  const mount = new Shape()
  mount.pair((side) => {
    mount.box(0.16, 0.2, 2.9, OAK, [side * 0.52, 0.3, -0.35])
    // the A of the frame
    mount.box(0.13, 1.5, 0.15, OAK, [side * 0.52, 0.98, 0.34], [-0.4, 0, 0])
    mount.box(0.13, 1.5, 0.15, OAK, [side * 0.52, 0.98, -0.34], [0.4, 0, 0])
    mount.box(0.1, 0.1, 0.72, DARK_OAK, [side * 0.52, 0.82, 0])
    mount.box(0.19, 0.24, 0.24, IRON, [side * 0.52, 1.56, 0])
    mount.box(0.18, 0.05, 0.22, IRON, [side * 0.52, 0.41, 0.95])
    mount.box(0.18, 0.05, 0.22, IRON, [side * 0.52, 0.41, -1.6])
    mount.hoop(0.075, 0.03, ROPE, [side * 0.52, 1.36, 0.17], [1.1, 0, 0], 10)
  })
  mount.box(1.2, 0.16, 0.16, OAK, [0, 0.34, 1.0]).box(1.2, 0.16, 0.16, OAK, [0, 0.34, -1.7])
  mount.rod(0.055, 0.055, 1.3, IRON, [0, 1.55, 0], [0, 0, LIE])
  // the windlass
  mount.rod(0.1, 0.1, 0.94, DARK_OAK, [0, 0.94, -0.8], [0, 0, LIE], 12)
  for (let i = 0; i < 4; i++) mount.hoop(0.115, 0.022, ROPE, [-0.12 + i * 0.05, 0.94, -0.8], [0, LIE, 0], 12)
  mount.pair((side) => mount.box(0.1, 0.62, 0.14, OAK, [side * 0.52, 0.68, -0.8]))
  wheel(mount, -0.72, 0.94, -0.8, 0.24, IRON)
  mantlet(mount, 1.12, 0.62, IRON)

  // the throwing arm, lying back along -z
  const arm = new Shape()
  arm.box(0.17, 0.19, 1.5, OAK, [0, 0, -0.75]).box(0.13, 0.13, 0.6, OAK, [0, 0, -1.6]).box(0.2, 0.22, 0.75, OAK, [0, 0, 0.3])
  for (const z of [-0.45, -1.1, -1.42]) arm.box(0.2, 0.22, 0.08, IRON, [0, 0, z])
  arm.turned([[0, -0.13], [0.2, -0.1], [0.32, 0.03], [0.36, 0.15], [0.32, 0.15], [0.18, -0.02], [0, -0.05]], IRON, [0, 0.03, -1.85], undefined, 14)
  // its counterweight: a boulder bound in iron
  arm.add(boulder(0.4, 7), BOULDER, [0, -0.14, 0.72])
  arm.hoop(0.37, 0.035, IRON, [0, -0.14, 0.72]).hoop(0.37, 0.035, IRON, [0, -0.14, 0.72], [0, LIE, 0])
  return { base: base.done(), mount: mount.done(), arm: arm.done() }
}

function gale(): MachineShapes {
  const base = platform(new Shape(), SILVER)
  base.box(0.42, 0.3, 1, PALE_WOOD, [1.75, 0.15, -0.3]) // the chest of bolts
  for (let i = 0; i < 6; i++) base.rod(0.018, 0.018, 1.1, DARK_OAK, [1.6 + i * 0.06, 0.34, -0.3], [LIE, 0, 0], 6)

  const mount = new Shape()
  mount.rod(0.3, 0.16, 0.8, PALE_WOOD, [0, 0.58, 0], undefined, 12)
  mount.hoop(0.2, 0.035, SILVER, [0, 0.72, 0], [LIE, 0, 0], 16).rod(0.42, 0.4, 0.1, SILVER, [0, 0.24, 0], undefined, 18)
  mount.box(0.3, 0.12, 0.4, SILVER, [0, 0.99, 0])
  // the stock, its groove and rails
  mount.box(0.2, 0.13, 2.1, PALE_WOOD, [0, 1.09, 0.02])
  mount.pair((side) => mount.box(0.035, 0.07, 2.02, SILVER, [side * 0.075, 1.17, 0.04]))
  // the limbs, bent back and tipped with vanes
  mount.pair((side) => {
    mount.box(0.62, 0.1, 0.13, PALE_WOOD, [side * 0.36, 1.13, 0.82], [0, side * 0.12, 0])
    mount.box(0.56, 0.085, 0.09, PALE_WOOD, [side * 0.88, 1.13, 0.67], [0, side * 0.42, 0])
    mount.box(0.1, 0.13, 0.17, SILVER, [side * 0.65, 1.13, 0.77], [0, side * 0.25, 0])
    mount.box(0.1, 0.12, 0.12, SILVER, [side * 1.13, 1.13, 0.56], [0, side * 0.42, 0])
    mount.box(0.3, 0.22, 0.018, CLOTH, [side * 1.22, 1.26, 0.5], [0, side * 0.8, side * 0.3])
    mount.box(0.02, 0.03, 0.9, WIND_RUNE, [side * 0.103, 1.1, 0.12])
  })
  mount.box(0.3, 0.24, 0.26, SILVER, [0, 1.13, 0.86])
  // the box the bolts drop from, and the winch
  mount.box(0.13, 0.34, 0.62, PAINT, [0, 1.44, -0.12]).box(0.17, 0.05, 0.66, SILVER, [0, 1.63, -0.12])
  mount.rod(0.07, 0.07, 0.3, SILVER, [0, 1.06, -0.95], [0, 0, LIE], 12)
  wheel(mount, -0.3, 1, -0.95, 0.17, SILVER)

  // The string: its tips on the limbs, its middle one metre back; drawn by stretching it along z.
  const arm = new Shape()
  const long = Math.hypot(1.13, 1)
  arm.pair((side) => arm.rod(0.013, 0.013, long, ROPE, [side * 0.565, 0, -0.5], [LIE, 0, side * -Math.atan2(1.13, 1)], 5))
  return { base: base.done(), mount: mount.done(), arm: arm.done() }
}

function tide(): MachineShapes {
  const base = platform(new Shape(), BRONZE)
  // jars of water the crew draw from
  base.pair((side) => {
    base.turned([[0, 0], [0.2, 0.02], [0.3, 0.24], [0.27, 0.46], [0.17, 0.58], [0.21, 0.66], [0.17, 0.66], [0.13, 0.58], [0, 0.5]], PAINT, [side * 1.55, 0, 0.85])
    base.hoop(0.185, 0.03, BRONZE, [side * 1.55, 0.65, 0.85], [LIE, 0, 0], 14)
    base.add(new THREE.CircleGeometry(0.16, 14), FROST, [side * 1.55, 0.62, 0.85], [-LIE, 0, 0])
  })

  const mount = new Shape()
  mount.rod(0.74, 0.66, 0.16, BRONZE, [0, 0.27, 0], undefined, 22)
  mount.pair((side) => {
    mount.box(0.12, 0.86, 0.34, SILVER, [side * 0.46, 0.74, -0.1], [0, 0, side * 0.08])
    mount.box(0.1, 0.62, 0.12, SILVER, [side * 0.46, 0.56, -0.42], [0.5, 0, 0])
    mount.rod(0.14, 0.14, 0.16, BRONZE, [side * 0.44, 1.05, -0.1], [0, 0, LIE], 14)
    // ice that has grown up the mount
    for (let i = 0; i < 4; i++) mount.rod(0.055, 0, 0.26 + (i % 3) * 0.12, FROST, [side * (0.5 + (i % 2) * 0.1), 0.42, -0.34 + i * 0.2], [i * 0.1 - 0.2, 0, side * -0.35], 5)
  })
  mantlet(mount, 0.72, 0.5, BRONZE)

  // the launcher along +z: a ribbed trough with an open cradle where the ice grows
  const arm = new Shape()
  arm.turned([[0, -0.72], [0.14, -0.7], [0.27, -0.55], [0.3, -0.2], [0.27, 0.2], [0.27, 0.52], [0.21, 0.52], [0.2, 0.1], [0, 0.05]], SILVER, [0, 0, 0], [LIE, 0, 0], 20)
  for (const [z, r] of [[-0.5, 0.285], [-0.15, 0.31], [0.22, 0.285], [0.5, 0.285]]) arm.hoop(r, 0.032, BRONZE, [0, 0, z], undefined, 20)
  arm.add(new THREE.CircleGeometry(0.2, 16), FROST, [0, 0, 0.3])
  for (let i = 0; i < 4; i++) {
    // four claws hold it
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    arm.box(0.055, 0.055, 0.62, BRONZE, [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.78], [Math.sin(a) * -0.12, Math.cos(a) * 0.12, 0])
    arm.rod(0.04, 0, 0.24, FROST, [Math.cos(a) * 0.33, Math.sin(a) * 0.33, 1.16], [LIE, 0, 0], 5)
  }
  arm.hoop(0.33, 0.026, BRONZE, [0, 0, 0.8], undefined, 20)
  return { base: base.done(), mount: mount.done(), arm: arm.done() }
}

export const machineShapes = (kind: FactionId): MachineShapes => ({ flame, stone, gale, tide })[kind]()

/** The Skypiercer's bolt, along +z. */
export function boltShape(): THREE.BufferGeometry {
  const s = new Shape()
  s.rod(0.022, 0.022, 1.15, PALE_WOOD, [0, 0, 0], [LIE, 0, 0], 7)
  s.rod(0.05, 0, 0.26, SILVER, [0, 0, 0.68], [LIE, 0, 0], 4)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    s.box(0.012, 0.1, 0.26, CLOTH, [Math.sin(a) * 0.06, Math.cos(a) * 0.06, -0.45], [0, 0, -a])
  }
  return s.done()
}

/** A clay fire pot is not seen for its fire: the core of a cinder is only a ball (its look is a shader). */
export const cinderShape = (): THREE.BufferGeometry => new THREE.IcosahedronGeometry(1, 3)

/** A block of ice grown to a point along +z, its faces flat. */
export function iceShape(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.78, 1, 1.5, 6, 1).toNonIndexed()
  const tip = new THREE.CylinderGeometry(0, 0.78, 1.2, 6, 1).toNonIndexed()
  tip.translate(0, 1.35, 0)
  const tail = new THREE.CylinderGeometry(1, 0.25, 0.6, 6, 1).toNonIndexed()
  tail.translate(0, -1.05, 0)
  const all = mergeGeometries([g, tip, tail], false)!
  const p = all.attributes.position
  // (a crystal has no two edges alike; equal corners move alike)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const k = 1 + 0.16 * Math.sin(Math.round(x * 50) * 1.7 + Math.round(z * 50) * 2.3) * (y > 1.8 ? 0 : 1)
    p.setXYZ(i, x * k, y, z * k)
  }
  all.rotateX(LIE)
  all.computeVertexNormals()
  return all
}

export const shardShape = (): THREE.BufferGeometry => new THREE.OctahedronGeometry(1, 0).scale(0.42, 1.5, 0.5)

export interface CrewShapes {
  /** Hips up, the hips at the origin. */
  body: THREE.BufferGeometry
  /** Each hangs down -y from the joint above it. */
  upperArm: THREE.BufferGeometry
  foreArm: THREE.BufferGeometry
  thigh: THREE.BufferGeometry
  shin: THREE.BufferGeometry
}

export function crewShapes(): CrewShapes {
  const body = new Shape()
  // a quilted coat to mid-thigh, belted; chest and back deeper than they are flat
  const coat = new THREE.LatheGeometry(
    [[0.215, -0.3], [0.2, -0.12], [0.165, 0.04], [0.175, 0.2], [0.2, 0.36], [0.19, 0.47], [0.12, 0.54], [0.06, 0.57]].map(([r, y]) => new THREE.Vector2(r, y)), 14,
  )
  body.add(coat.scale(1.08, 1, 0.74), CLOTH, [0, 0, 0])
  body.add(new THREE.CylinderGeometry(0.172, 0.176, 0.07, 14).scale(1.08, 1, 0.76), LEATHER, [0, 0.05, 0])
  body.pair((side) => {
    body.add(new THREE.SphereGeometry(0.085, 10, 8), CLOTH, [side * 0.18, 0.47, 0])
  })
  // coat fronts crossed over, and a strap
  body.box(0.045, 0.42, 0.02, LEATHER, [0.02, 0.3, 0.138], [-0.05, 0, 0.5]).box(0.045, 0.42, 0.02, LEATHER, [0.02, 0.3, -0.138], [0.05, 0, -0.5])
  body.rod(0.055, 0.05, 0.1, SKIN, [0, 0.6, 0.005])
  body.add(new THREE.SphereGeometry(0.1, 14, 12).scale(0.86, 1.14, 0.98), SKIN, [0, 0.725, 0.02])
  body.box(0.026, 0.045, 0.035, SKIN, [0, 0.71, 0.115])
  body.add(new THREE.SphereGeometry(0.104, 12, 8, 0, Math.PI * 2, 0, 1.75).scale(0.9, 1.1, 1), HAIR, [0, 0.74, -0.004], [-0.35, 0, 0])
  body.turned([[0.29, 0], [0.2, 0.06], [0.09, 0.14], [0, 0.17], [0, 0.15], [0.08, 0.11], [0.28, -0.01]], STRAW, [0, 0.795, 0], [0.06, 0, 0])

  const limb = (r0: number, r1: number, long: number): THREE.BufferGeometry => {
    const g = new THREE.CapsuleGeometry(1, long * 10, 4, 10)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      const half = long * 5
      const k = Math.min(1, Math.max(0, 0.5 - y / (2 * half))) // 0 at the top
      const r = r0 + (r1 - r0) * k
      const over = Math.max(0, Math.abs(y) - half) * Math.sign(y)
      p.setXYZ(i, p.getX(i) * r, -k * long + over * r, p.getZ(i) * r)
    }
    g.computeVertexNormals()
    return g
  }
  const upperArm = new Shape().add(limb(0.07, 0.058, BODY.upperArm), CLOTH, [0, 0, 0])
  const foreArm = new Shape().add(limb(0.052, 0.036, BODY.foreArm - 0.07), LEATHER, [0, 0, 0])
  foreArm.add(new THREE.SphereGeometry(0.045, 8, 7).scale(0.8, 1.3, 1), SKIN, [0, -BODY.foreArm + 0.02, 0.008])
  const thigh = new Shape().add(limb(0.098, 0.072, BODY.thigh), TROUSERS, [0, 0, 0])
  const shin = new Shape().add(limb(0.07, 0.05, BODY.shin - 0.08), LEATHER, [0, 0, 0])
  shin.box(0.095, 0.085, 0.26, LEATHER, [0, -BODY.shin + 0.04, 0.05])
  return { body: body.done(), upperArm: upperArm.done(), foreArm: foreArm.done(), thigh: thigh.done(), shin: shin.done() }
}

/**
 * The one material of machines and crews. Per copy: `instanceColor` (the faction's colour, on dyed parts only) and
 * `aHeat` (0-1 how the glowing parts shine; below 0 the thing is burnt out).
 */
export function turretMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = noiseUniform()
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aLoc;\nattribute vec4 aStuff;\nattribute float aDye;\nattribute float aHeat;\nvarying vec3 vLoc;\nvarying vec4 vStuff;\nvarying float vHeat;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor = color;\n#ifdef USE_INSTANCING_COLOR\nvColor *= mix(vec3(1.0), instanceColor, aDye);\n#endif\nvLoc = aLoc;\nvStuff = aStuff;\nvHeat = aHeat;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise;\nvarying vec3 vLoc;\nvarying vec4 vStuff;\nvarying float vHeat;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float tuG = vStuff.z, tuH, tuR = vStuff.x;
        vec2 tuA = vec2(vLoc.y + vLoc.z * 0.83, vLoc.x);
        if (tuG > 0.5 && tuG < 1.5) {
          // timber: long fibres, darker rings
          vec4 n = texture2D(uNoise, vec2(tuA.x * 1.9, tuA.y * 0.16));
          tuH = n.r * 0.6 + texture2D(uNoise, vec2(tuA.x * 5.0, tuA.y * 0.3)).g * 0.4;
          diffuseColor.rgb *= 0.55 + 0.8 * tuH;
        } else {
          float sc = tuG < 0.5 ? 1.1 : tuG < 2.5 ? 0.7 : 1.6;
          vec4 n = texture2D(uNoise, tuA * sc) * 0.6 + texture2D(uNoise, (tuA.yx + vLoc.z) * sc * 2.7) * 0.4;
          tuH = n.r;
          if (tuG < 0.5) {
            // metal: worn brighter and duller in patches
            tuR = clamp(tuR + (n.g - 0.45) * 0.5, 0.18, 1.0);
            diffuseColor.rgb *= 0.72 + 0.55 * tuH;
            tuH *= 0.35;
          } else diffuseColor.rgb *= tuG > 3.5 ? 0.92 + 0.14 * tuH : 0.66 + 0.62 * tuH;
        }
        diffuseColor.rgb *= vHeat < 0.0 ? 0.16 : 1.0;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tuR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vHeat < 0.0 ? 0.0 : vStuff.y;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          float hx = dFdx(tuH), hy = dFdy(tuH);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          vec3 g = sign(det) * (hx * r1 + hy * r2) * 0.012;
          // (a sliver seen edge-on has neither: no length, no number, and the bloom makes the whole picture black of it)
          normal = normalize(abs(det) * normal - g + normal * 1e-9);
        }`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor * vStuff.w * max(vHeat, 0.0) * (0.12 + 3.2 * tuH * tuH * tuH) * 1.7;`)
  }
  m.customProgramCacheKey = () => 'eb-siege-turret'
  return m
}

/** Where the string's tips are, in the mount's frame. */
export const STRING_Z = 0.56
export const STRING_Y = MACHINES.gale.pivotY + 0.02
