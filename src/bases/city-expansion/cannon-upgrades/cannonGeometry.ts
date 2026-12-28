// The cannons' shapes: a barrel, a carriage and the slide it runs on for each of four factions and three tiers, and the
// solid shells. Each part is one merged geometry and all wear one material, so a city's cannons are three draw calls a tier.
// Frames: +z is where it shoots, +x its left. Slide and carriage stand on the platform at y = 0; a barrel hangs by its
// trunnions, which are its origin. Metres.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { noiseUniform } from '../../../game/element-glsl.ts'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { BATTERY } from './cannonBattery.ts'
import type { CannonTier } from './cannonTiers.ts'

interface Stuff {
  color: number
  rough: number
  metal: number
  /** 0 metal, 1 timber, 2 stone, 3 rope, 4 ice */
  grain: number
  /** Shines with the cannon's heat, 0-1. */
  glow?: number
}

const metal = (color: number, rough: number, k = 0.85): Stuff => ({ color, rough, metal: k, grain: 0 })
const IRON = metal(0x4b4d52, 0.52, 0.75)
const DARK: Stuff = { color: 0x0c0b0a, rough: 1, metal: 0, grain: 0 }
const OAK: Stuff = { color: 0x7a5233, rough: 0.82, metal: 0, grain: 1 }
const DARK_OAK: Stuff = { color: 0x4d3423, rough: 0.8, metal: 0, grain: 1 }
const ROPE: Stuff = { color: 0xb59d70, rough: 1, metal: 0, grain: 3 }
const STONE: Stuff = { color: 0x8b8678, rough: 0.95, metal: 0, grain: 2 }
const ICE: Stuff = { color: 0x9fe4ff, rough: 0.15, metal: 0, grain: 4, glow: 0.4 }

interface Look {
  /** The barrel, its bands, its paint, and the light in it. */
  barrel: Stuff
  band: Stuff
  paint: Stuff
  light: Stuff
  sides: number
  /** Radius at the breech, just behind the mouth, at the mouth, and of the bore. */
  breech: number
  neck: number
  mouth: number
  bore: number
  /** How long the flare of the mouth is. */
  flare: number
}

const paint = (f: FactionId): Stuff => ({ color: FACTION_COLORS[f].main, rough: 0.55, metal: 0.15, grain: 0 })
const LOOKS: Readonly<Record<FactionId, Look>> = {
  // black iron and brass, with a furnace's wide mouth
  flame: { barrel: metal(0x3d3836, 0.5, 0.75), band: metal(0xa9743a, 0.36), paint: paint('flame'), light: { color: 0xff5a14, rough: 1, metal: 0, grain: 2, glow: 1 }, sides: 24, breech: 0.32, neck: 0.22, mouth: 0.36, bore: 0.17, flare: 0.36 },
  // slender pale steel ringed in bronze
  tide: { barrel: metal(0x8fa3ad, 0.32), band: metal(0x8a6a3c, 0.4), paint: paint('tide'), light: { color: 0x7fdcff, rough: 0.3, metal: 0, grain: 4, glow: 0.8 }, sides: 24, breech: 0.29, neck: 0.18, mouth: 0.25, bore: 0.13, flare: 0.16 },
  // eight-sided bronze, nearly as thick at the mouth as at the breech
  stone: { barrel: metal(0x7d6a3e, 0.46), band: metal(0x3b3e3a, 0.55, 0.75), paint: paint('stone'), light: { color: 0x9cff6a, rough: 0.6, metal: 0, grain: 2, glow: 0.8 }, sides: 8, breech: 0.36, neck: 0.31, mouth: 0.38, bore: 0.21, flare: 0.22 },
  // light silver with a wide bell
  gale: { barrel: metal(0xb9c1c4, 0.3), band: metal(0xc09a52, 0.34), paint: paint('gale'), light: { color: 0xd4fbf4, rough: 0.4, metal: 0, grain: 0, glow: 0.7 }, sides: 24, breech: 0.27, neck: 0.17, mouth: 0.4, bore: 0.15, flare: 0.5 },
}

/** How thick a barrel is beside the first tier's, and how far its breech reaches behind the trunnions. */
const GIRTH = { 1: 0.92, 2: 1, 3: 1.08 } as const
const BREECH = { 1: 0.55, 2: 0.62, 3: 0.7 } as const
/** The top of the slide's deck: whatever swings must stay over it. */
export const DECK = 0.24
/** The carriage's cheeks stand this far out. */
const CHEEK = 0.5

type V3 = readonly [number, number, number]
const LIE = Math.PI / 2
const TAU = Math.PI * 2

class Shape {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly m = new THREE.Matrix4()
  private readonly e = new THREE.Euler()

  add(g: THREE.BufferGeometry, s: Stuff, at: V3 = [0, 0, 0], turn: V3 = [0, 0, 0]): this {
    const n = g.index ? g.toNonIndexed() : g
    if (n !== g) g.dispose()
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal') n.deleteAttribute(name)
    const count = n.attributes.position.count
    // The part's own place before it is set, longest way first: a timber's grain runs along it.
    n.computeBoundingBox()
    const size = n.boundingBox!.getSize(new THREE.Vector3())
    const [i, j, k] = size.y >= size.x && size.y >= size.z ? [1, 0, 2] : size.z >= size.x ? [2, 0, 1] : [0, 1, 2]
    const pos = n.attributes.position.array
    const loc = new Float32Array(count * 3), color = new Float32Array(count * 3), stuff = new Float32Array(count * 4)
    const c = new THREE.Color(s.color)
    const shift = this.list.length * 0.37
    for (let v = 0; v < count; v++) {
      loc[v * 3] = pos[v * 3 + i] + shift
      loc[v * 3 + 1] = pos[v * 3 + j] + shift * 1.7
      loc[v * 3 + 2] = pos[v * 3 + k]
      c.toArray(color, v * 3)
      stuff.set([s.rough, s.metal, s.grain, s.glow ?? 0], v * 4)
    }
    n.setAttribute('aLoc', new THREE.BufferAttribute(loc, 3))
    n.setAttribute('color', new THREE.BufferAttribute(color, 3))
    n.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 4))
    n.applyMatrix4(this.m.makeRotationFromEuler(this.e.set(...turn)).setPosition(...at))
    this.list.push(n)
    return this
  }

  box(w: number, h: number, d: number, s: Stuff, at: V3, turn?: V3): this {
    return this.add(new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.16), s, at, turn)
  }

  /** A box too small for its edges to be seen: 12 triangles for 108. */
  chip(w: number, h: number, d: number, s: Stuff, at: V3, turn?: V3): this {
    return this.add(new THREE.BoxGeometry(w, h, d), s, at, turn)
  }

  /** Along y; `r0` at the bottom. */
  rod(r0: number, r1: number, h: number, s: Stuff, at: V3, turn?: V3, sides = 12): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, sides), s, at, turn)
  }

  hoop(r: number, tube: number, s: Stuff, at: V3, turn?: V3, around = 20): this {
    return this.add(new THREE.TorusGeometry(r, tube, 5, around), s, at, turn)
  }

  pair(put: (side: 1 | -1) => void): this {
    put(1)
    put(-1)
    return this
  }

  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list, false)
    if (!g) throw new Error('cannon parts do not merge')
    for (const p of this.list) p.dispose()
    g.computeBoundingSphere()
    return g
  }
}

/** Radius of the barrel's outside at z. */
function radiusAt(l: Look, tier: CannonTier, z: number): number {
  const m = BATTERY.muzzle[tier], b = BREECH[tier], g = GIRTH[tier]
  const start = m - l.flare
  if (z <= start) {
    const u = Math.max(0, (z + b) / (start + b))
    // (thickest over the powder, then an even taper)
    return g * (l.neck + (l.breech - l.neck) * (1 - Math.max(0, u - 0.15) / 0.85))
  }
  const u = Math.min(1, (z - start) / l.flare)
  return g * (l.neck + (l.mouth - l.neck) * u * u)
}

/** A ring round the barrel: round, or eight-sided like it. */
function band(s: Shape, l: Look, tier: CannonTier, z: number, wide: number, proud: number, stuff: Stuff): void {
  const r = Math.max(radiusAt(l, tier, z - wide / 2), radiusAt(l, tier, z + wide / 2)) + proud
  const g = new THREE.LatheGeometry([[r - proud - 0.03, -wide / 2], [r - 0.006, -wide / 2], [r, -wide / 2 + 0.012], [r, wide / 2 - 0.012], [r - 0.006, wide / 2], [r - proud - 0.03, wide / 2]].map(([a, b]) => new THREE.Vector2(a, b)), l.sides)
  s.add(l.sides < 12 ? faceted(g) : g, stuff, [0, 0, z], [LIE, l.sides < 12 ? Math.PI / 8 : 0, 0])
}

/** Flat faces: each triangle its own normal. */
function faceted(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.toNonIndexed()
  n.computeVertexNormals()
  g.dispose()
  return n
}

function barrel(f: FactionId, tier: CannonTier): THREE.BufferGeometry {
  const l = LOOKS[f]
  const s = new Shape()
  const m = BATTERY.muzzle[tier], b = BREECH[tier], g = GIRTH[tier]
  const outline: THREE.Vector2[] = [new THREE.Vector2(0.001, -b - 0.1), new THREE.Vector2(l.breech * g * 0.6, -b - 0.075), new THREE.Vector2(l.breech * g * 0.93, -b - 0.02)]
  for (let i = 0; i <= 14; i++) {
    const z = -b + ((m + b) * i) / 14
    outline.push(new THREE.Vector2(radiusAt(l, tier, z), z))
  }
  const bore = l.bore * g
  const lip = l.mouth * g
  outline.push(new THREE.Vector2(lip - 0.025, m + 0.012), new THREE.Vector2(bore + (lip - bore) * 0.35, m - 0.01), new THREE.Vector2(bore, m - 0.12))
  const tube = new THREE.LatheGeometry(outline, l.sides)
  s.add(l.sides < 12 ? faceted(tube) : tube, l.barrel, [0, 0, 0], [LIE, l.sides < 12 ? Math.PI / 8 : 0, 0])
  // the bore, and the glow far down in it
  s.add(new THREE.CylinderGeometry(bore, bore, 0.6, 18, 1, true).scale(-1, 1, 1), DARK, [0, 0, m - 0.4], [LIE, 0, 0])
  s.add(new THREE.CircleGeometry(bore, 18), l.light, [0, 0, m - 0.66])

  // knob and neck behind the breech
  s.rod(0.05, 0.075, 0.1, l.band, [0, 0, -b - 0.13], [LIE, 0, 0]).add(new THREE.SphereGeometry(0.078, 14, 10), l.band, [0, 0, -b - 0.19])
  // the pins it hangs by, with their caps
  s.rod(0.095, 0.095, CHEEK * 2 + 0.22, l.band, [0, 0, 0], [0, 0, LIE], 16)
  s.pair((side) => s.rod(0.115, 0.1, 0.05, l.band, [side * (CHEEK + 0.12), 0, 0], [0, 0, side * -LIE], 16))
  // bands: more of them, and heavier, with every tier
  const start = m - l.flare
  band(s, l, tier, -b + 0.05, 0.09, 0.03, l.band)
  band(s, l, tier, start, 0.05, 0.022, l.band)
  const rings = { 1: [0.3], 2: [0.22, 0.62], 3: [0.2, 0.52, 0.84] }[tier]
  for (const u of rings) band(s, l, tier, 0.1 + (start - 0.1) * u, 0.07 + tier * 0.018, 0.02 + tier * 0.005, l.band)
  // the vent, and the sight at the mouth
  const top = (z: number): number => radiusAt(l, tier, z) * (l.sides < 12 ? Math.cos(Math.PI / 8) : 1)
  s.box(0.08, 0.05, 0.14, l.band, [0, top(-b + 0.24) + 0.012, -b + 0.24]).rod(0.02, 0.02, 0.012, l.light, [0, top(-b + 0.24) + 0.04, -b + 0.24], undefined, 8)
  s.box(0.03, 0.08, 0.05, l.band, [0, top(start - 0.05) + 0.045, start - 0.05])

  if (tier >= 2) {
    // two lifting handles over the pins
    s.pair((side) => {
      const y = top(0.1) - 0.01
      s.add(new THREE.TorusGeometry(0.1, 0.022, 7, 12, Math.PI), l.band, [side * 0.1, y, 0.1], [0, LIE, side * -0.35])
    })
    // slits that show its fire, both sides
    s.pair((side) => {
      for (let i = 0; i < tier; i++) {
        const z = -b + 0.24 + i * 0.16
        s.chip(0.016, 0.05, 0.11, l.light, [side * (top(z) + 0.001), 0.03, z])
      }
    })
  }
  if (tier === 3) {
    // the cylinders that take up its kick, slung beneath
    const under = -(radiusAt(l, tier, 0.3) + 0.075)
    s.pair((side) => {
      s.rod(0.068, 0.068, 0.92, l.barrel, [side * 0.13, under, 0.42], [LIE, 0, 0], 14)
      s.rod(0.034, 0.034, 0.36, metal(0xd6dadc, 0.18), [side * 0.13, under, 1.02], [LIE, 0, 0], 10)
      for (const z of [-0.02, 0.86]) s.hoop(0.07, 0.018, l.band, [side * 0.13, under, z], undefined, 14)
    })
    s.box(0.42, 0.13, 0.08, l.band, [0, under + 0.05, 1.18]).box(0.42, 0.12, 0.08, l.band, [0, under + 0.06, 0.02])
    // the core in its cage, behind the breech
    s.add(new THREE.IcosahedronGeometry(0.1, 1), l.light, [0, 0, -b - 0.2])
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4
      s.rod(0.018, 0.018, 0.18, l.band, [Math.cos(a) * 0.14, Math.sin(a) * 0.14, -b - 0.16], [LIE, 0, 0], 6)
    }
    s.hoop(0.14, 0.022, l.band, [0, 0, -b - 0.25], undefined, 16)
  }
  if (tier >= 2) ORNAMENT[f](s, l, tier, start, m)
  return s.done()
}

/** What marks each faction's better guns, along the chase and at the mouth. */
const ORNAMENT: Readonly<Record<FactionId, (s: Shape, l: Look, tier: CannonTier, start: number, m: number) => void>> = {
  flame(s, l, tier, _start, m) {
    // tongues of iron licking forward round the mouth
    const n = tier === 3 ? 10 : 6
    const r = l.mouth * GIRTH[tier]
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, long = i % 2 ? 0.16 : 0.24
      const t = new THREE.ConeGeometry(0.052, long, 4).scale(1, 1, 0.45).toNonIndexed()
      t.computeVertexNormals()
      // (its point leans outward)
      t.rotateX(LIE - 0.3).translate(0, r + 0.035, m - 0.02 + long * 0.3).rotateZ(a)
      s.add(t, l.band)
    }
  },
  tide(s, l, tier, start, m) {
    // a pipe of cold water wound round the chase
    const turns = tier === 3 ? 4 : 2.5
    const from = 0.32, to = start - 0.08
    const path = new (class extends THREE.Curve<THREE.Vector3> {
      constructor() {
        super()
      }

      override getPoint(t: number, out = new THREE.Vector3()): THREE.Vector3 {
        const z = from + (to - from) * t, r = radiusAt(l, tier, z) + 0.022
        return out.set(Math.cos(t * turns * TAU) * r, Math.sin(t * turns * TAU) * r, z)
      }
    })()
    s.add(new THREE.TubeGeometry(path, Math.round(turns * 14), 0.024, 5), l.band)
    // and ice that grows at the mouth
    const n = tier === 3 ? 9 : 5
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.3, long = 0.12 + ((i * 7) % 5) * 0.03
      const t = new THREE.ConeGeometry(0.034, long, 5).toNonIndexed()
      t.computeVertexNormals()
      t.rotateX(LIE - 0.55).translate(0, l.mouth * GIRTH[tier] + 0.02, m - 0.05).rotateZ(a)
      s.add(t, ICE)
    }
  },
  stone(s, l, tier, start) {
    // dressed slabs clamped along four of its eight faces, a rune cut in each
    const from = 0.16, long = start - from - 0.1
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4
      const mid = from + long / 2
      const r = radiusAt(l, tier, from) * Math.cos(Math.PI / 8) + 0.02
      const g = new RoundedBoxGeometry(0.17, 0.08, long * (tier === 3 ? 0.86 : 0.5), 1, 0.014).translate(0, r, mid).rotateZ(a)
      s.add(g, STONE)
      if (tier === 3) for (const u of [-0.24, 0, 0.24]) s.add(new THREE.BoxGeometry(0.05, 0.012, 0.09).translate(0, r + 0.041, mid + u * long).rotateZ(a), l.light)
    }
  },
  gale(s, l, tier, start, m) {
    // swept vanes, and at the best a ring held off the bell
    const n = tier === 3 ? 6 : 4
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.PI / n
      const fin = new THREE.Shape([[0, 0], [0.42, 0], [0.12, 0.17], [-0.06, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)))
      const g = new THREE.ExtrudeGeometry(fin, { depth: 0.014, bevelEnabled: false }).translate(0, 0, -0.007).rotateY(-LIE)
      s.add(g.translate(0, radiusAt(l, tier, start - 0.35) - 0.015, start - 0.5).rotateZ(a), l.paint)
    }
    if (tier === 3) {
      const r = l.mouth * GIRTH[3] + 0.07
      s.hoop(r, 0.022, l.band, [0, 0, m - 0.05], undefined, 32)
      for (let i = 0; i < 6; i++) s.add(new THREE.BoxGeometry(0.014, 0.09, 0.09).rotateY(0.5).translate(0, r - 0.04, m - 0.05).rotateZ((i / 6) * TAU), l.light)
    }
  },
}

/** An iron-shod wheel on an axle along x. */
function truck(s: Shape, x: number, y: number, z: number, r: number, wide: number, tread: Stuff, rim: Stuff): void {
  s.rod(r, r, wide, tread, [x, y, z], [0, 0, LIE], 18)
  s.hoop(r - 0.012, 0.022, rim, [x + Math.sign(x) * wide * 0.5, y, z], [0, LIE, 0], 18)
  s.rod(0.045, 0.045, wide + 0.05, rim, [x, y, z], [0, 0, LIE], 8)
}

/** The side of a carriage, cut from [z, y] points. */
function cheek(points: readonly (readonly [number, number])[], thick: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y))), { depth: thick - 0.02, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 })
  // (the outline's x runs along the barrel)
  return g.translate(0, 0, -(thick - 0.02) / 2).rotateY(-LIE)
}

function handwheel(s: Shape, x: number, y: number, z: number, r: number, stuff: Stuff): void {
  s.hoop(r, 0.02, stuff, [x, y, z], [0, LIE, 0], 18)
  for (let i = 0; i < 3; i++) s.rod(0.012, 0.012, r * 2, stuff, [x, y, z], [(i * Math.PI) / 3, 0, 0], 5)
  s.rod(0.026, 0.026, Math.abs(x) - CHEEK, stuff, [(x + Math.sign(x) * CHEEK) / 2, y, z], [0, 0, LIE], 8)
}

function carriage(f: FactionId, tier: CannonTier): THREE.BufferGeometry {
  const l = LOOKS[f]
  const s = new Shape()
  const h = BATTERY.hinge[tier]
  if (tier === 1) {
    // a ship's truck carriage: stepped oak cheeks on four small wheels
    s.pair((side) => {
      s.add(cheek([[-0.86, 0.42], [0.5, 0.42], [0.5, h - 0.12], [0.36, h + 0.02], [0.12, h + 0.02], [0.09, h - 0.06], [-0.09, h - 0.06], [-0.12, h + 0.02], [-0.3, h + 0.02], [-0.3, h - 0.2], [-0.56, h - 0.2], [-0.56, h - 0.42], [-0.86, h - 0.42]], 0.12), OAK, [side * CHEEK, 0, 0])
      s.box(0.13, 0.035, 0.36, IRON, [side * CHEEK, h + 0.105, 0]) // the cap over the pin
      s.pair((z) => s.box(0.1, 0.12, 0.05, IRON, [side * CHEEK, h + 0.05, z * 0.14]))
      for (const z of [-0.66, 0.36]) {
        truck(s, side * 0.5, DECK + 0.15, z, 0.15, 0.13, DARK_OAK, IRON)
        s.rod(0.022, 0.022, 0.02, IRON, [side * (CHEEK + 0.065), 0.6, z], [0, 0, LIE], 8)
      }
      s.hoop(0.05, 0.014, IRON, [side * (CHEEK + 0.07), 0.62, -0.2], [0, LIE, 0], 12)
    })
    s.box(1.1, 0.14, 0.15, DARK_OAK, [0, 0.44, 0.36]).box(1.1, 0.12, 0.13, DARK_OAK, [0, 0.4, -0.72])
    s.box(0.88, 0.3, 0.08, OAK, [0, 0.62, 0.42])
    return s.done()
  }
  // an iron slide carriage: braced cheeks on rollers
  const plate = tier === 3 ? l.barrel : IRON
  s.pair((side) => {
    s.add(cheek([[-0.8, DECK + 0.14], [0.62, DECK + 0.14], [0.6, DECK + 0.3], [0.22, h + 0.02], [0.11, h + 0.1], [-0.11, h + 0.1], [-0.22, h + 0.02], [-0.74, DECK + 0.42]], tier === 3 ? 0.1 : 0.075), plate, [side * CHEEK, 0, 0])
    // its edge, a raised rib to the pin, and rivets
    s.box(0.13, 0.05, 1.42, l.band, [side * CHEEK, DECK + 0.16, -0.09])
    const lean = Math.atan2(0.4, h - DECK - 0.35)
    for (const k of [1, -1]) s.box(0.03, h - DECK - 0.3, 0.06, l.band, [side * (CHEEK + 0.05), (h + DECK + 0.2) / 2, k * 0.21], [k * -lean, 0, 0])
    for (let i = 0; i < 6; i++) s.add(new THREE.SphereGeometry(0.02, 5, 3), l.band, [side * (CHEEK + 0.055), DECK + 0.23, -0.68 + i * 0.25])
    s.hoop(0.125, 0.03, l.band, [side * (CHEEK + 0.045), h, 0], [0, LIE, 0], 18)
    for (const z of [-0.6, 0.45]) truck(s, side * 0.5, DECK + 0.075, z, 0.075, 0.1, l.barrel, l.band)
    handwheel(s, side * 0.72, h - 0.42, -0.34, 0.17, l.band)
    // shields for the crew, in the city's colour
    s.box(0.36, tier === 3 ? 0.86 : 0.62, 0.045, l.paint, [side * 0.78, DECK + (tier === 3 ? 0.62 : 0.5), 0.56], [-0.14, side * 0.3, 0])
    s.box(0.4, 0.045, 0.07, l.band, [side * 0.78, DECK + (tier === 3 ? 1.05 : 0.81), 0.5], [-0.14, side * 0.3, 0])
    if (tier === 3) s.rod(0.05, 0.05, 0.02, l.light, [side * 0.785, DECK + 0.7, 0.58], [LIE - 0.14, 0, side * -0.3], 10)
  })
  s.box(0.98, 0.1, 0.1, plate, [0, DECK + 0.2, 0.52]).box(0.98, 0.1, 0.1, plate, [0, DECK + 0.2, -0.74])
  if (tier === 3)
    // a toothed arc on the left cheek that lifts the barrel
    for (let i = 0; i < 9; i++) {
      const a = -0.35 - i * 0.17
      s.chip(0.035, 0.05, 0.035, l.band, [CHEEK - 0.075, h + Math.sin(a) * 0.36, Math.cos(a) * -0.36], [a, 0, 0])
    }
  return s.done()
}

/** What the carriage runs back on; it turns on a ring let into the platform. */
function slide(f: FactionId, tier: CannonTier): THREE.BufferGeometry {
  const l = LOOKS[f]
  const s = new Shape()
  const rail = tier === 1 ? OAK : IRON
  s.rod(1.12, 1.08, 0.07, tier === 1 ? STONE : l.barrel, [0, 0.035, 0], undefined, 32)
  s.hoop(0.98, 0.028, l.band, [0, 0.075, 0], [LIE, 0, 0], 36)
  if (tier === 3) for (let i = 0; i < 24; i++) s.chip(0.05, 0.04, 0.08, l.band, [Math.sin((i / 24) * TAU) * 1.1, 0.06, Math.cos((i / 24) * TAU) * 1.1], [0, (i / 24) * TAU, 0])
  s.pair((side) => {
    s.box(tier === 1 ? 0.2 : 0.14, DECK - 0.08, 2.5, rail, [side * 0.5, 0.08 + (DECK - 0.08) / 2, -0.42])
    if (tier > 1) s.box(0.06, 0.03, 2.5, l.band, [side * 0.42, DECK - 0.005, -0.42])
    // stops at both ends
    for (const z of [0.78, -1.62]) s.box(0.18, 0.16, 0.09, tier === 1 ? DARK_OAK : l.band, [side * 0.5, DECK + 0.05, z])
    // T1: the breeching rope lies ready; later tiers have a spring
    if (tier === 1) for (let i = 0; i < 3; i++) s.hoop(0.12 - i * 0.03, 0.02, ROPE, [side * 0.84, 0.095 + i * 0.012, -0.5], [LIE, 0, 0], 16)
    else for (let i = 0; i < 4; i++) s.hoop(0.045, 0.016, l.band, [side * 0.5, DECK + 0.07, -1.55 + i * 0.055], undefined, 8)
  })
  for (const z of tier === 1 ? [-1.3, -0.9, -0.5, 0.5] : [-1.4, 0.55]) s.box(0.86, 0.06, 0.16, tier === 1 ? DARK_OAK : rail, [0, 0.13, z])
  // a wheel under the tail
  s.pair((side) => truck(s, side * 0.32, 0.1, -1.62, 0.1, 0.08, IRON, l.band))
  return s.done()
}

export interface CannonShapes {
  slide: THREE.BufferGeometry
  carriage: THREE.BufferGeometry
  barrel: THREE.BufferGeometry
}

export const cannonShapes = (f: FactionId, tier: CannonTier): CannonShapes => ({ slide: slide(f, tier), carriage: carriage(f, tier), barrel: barrel(f, tier) })

// ---- solid shells, each about 1 m across and pointing along +z ----

/** A field stone: lumps and flat split faces, no ball. */
export function rock(seed: number, detail = 2): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    let k = 0.95 + 0.09 * Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 - seed * 1.3) + 0.05 * Math.sin(z * 5.3 + x * 2 + seed * 2)
    for (let c = 0; c < 6; c++) {
      const a = c * 2.4 + seed, h = Math.sin(c * 1.9 + seed * 0.7) * 0.8, f = Math.sqrt(1 - h * h)
      const d = x * Math.cos(a) * f + y * h + z * Math.sin(a) * f
      if (d * k > 0.78) k = 0.78 / d
    }
    p.setXYZ(i, (x * k) / 2, (y * k) / 2, (z * k) / 2)
  }
  g.computeVertexNormals()
  return g
}

const BOULDER: Stuff = { color: 0x84786a, rough: 0.95, metal: 0, grain: 2 }

export function boulderShape(): THREE.BufferGeometry {
  return new Shape().add(rock(3, 3), BOULDER).done()
}

/** A stone drum bound in iron, runes alight on its faces. */
export function quakeShape(): THREE.BufferGeometry {
  const s = new Shape()
  const light = LOOKS.stone.light
  s.add(faceted(new THREE.SphereGeometry(0.47, 8, 6)), BOULDER)
  s.hoop(0.45, 0.05, IRON, [0, 0, 0], undefined, 16).hoop(0.45, 0.05, IRON, [0, 0, 0], [LIE, 0, 0], 16)
  for (let i = 0; i < 4; i++) for (const up of [-1, 1]) s.add(new THREE.BoxGeometry(0.12, 0.12, 0.05).translate(0, 0, 0.44).rotateX(up * 0.7).rotateY((i / 4) * TAU + Math.PI / 4), light)
  return s.done()
}

/** A lance of ice: long, six-sided, with splinters grown along it. */
export function lanceShape(): THREE.BufferGeometry {
  const s = new Shape()
  const crystal = (r: number, long: number): THREE.BufferGeometry =>
    faceted(new THREE.LatheGeometry([[0.001, -long * 0.45], [r * 0.7, -long * 0.32], [r, 0], [r * 0.8, long * 0.25], [0.001, long * 0.55]].map(([a, b]) => new THREE.Vector2(a, b)), 6)).rotateX(LIE)
  s.add(crystal(0.26, 3.4), ICE)
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4
    s.add(crystal(0.1, 1.2).rotateX(-0.35).translate(0, 0.2, -0.5 + i * 0.16).rotateZ(a), ICE)
  }
  return s.done()
}

export const splinterShape = (ice: boolean): THREE.BufferGeometry =>
  new Shape().add(ice ? faceted(new THREE.OctahedronGeometry(0.5, 0).scale(0.4, 1.4, 0.5)) : rock(5, 1), ice ? ICE : BOULDER).done()

/**
 * The one material of cannons, solid shells and splinters. `aHeat` per copy says how its lit parts shine (0 dark,
 * 1 ready, more in the flash of a shot).
 */
export function cannonMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = noiseUniform()
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aLoc;\nattribute vec4 aStuff;\nattribute float aHeat;\nvarying vec3 vLoc;\nvarying vec4 vStuff;\nvarying float vHeat;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvLoc = aLoc;\nvStuff = aStuff;\nvHeat = aHeat;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise;\nvarying vec3 vLoc;\nvarying vec4 vStuff;\nvarying float vHeat;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float cuG = vStuff.z, cuR = vStuff.x, cuH;
        vec2 cuA = vec2(vLoc.y + vLoc.z * 0.83, vLoc.x);
        if (cuG > 0.5 && cuG < 1.5) {
          // timber: long fibres, darker rings
          cuH = texture2D(uNoise, vec2(cuA.x * 1.9, cuA.y * 0.16)).r * 0.6 + texture2D(uNoise, vec2(cuA.x * 5.0, cuA.y * 0.3)).g * 0.4;
          diffuseColor.rgb *= 0.55 + 0.8 * cuH;
        } else {
          float sc = cuG < 0.5 ? 0.9 : cuG < 2.5 ? 0.6 : 1.6;
          vec4 n = texture2D(uNoise, cuA * sc) * 0.6 + texture2D(uNoise, (cuA.yx + vLoc.z) * sc * 2.7) * 0.4;
          cuH = n.r;
          if (cuG < 0.5) {
            // metal: handled bright here, dull and sooty there
            cuR = clamp(cuR + (n.g - 0.45) * 0.45, 0.16, 1.0);
            diffuseColor.rgb *= 0.74 + 0.5 * cuH;
            cuH *= 0.3;
          } else if (cuG > 3.5) {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), smoothstep(0.55, 0.9, n.b) * 0.7);
          } else diffuseColor.rgb *= 0.62 + 0.68 * cuH;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cuR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vStuff.y;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          float hx = dFdx(cuH), hy = dFdy(cuH);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          vec3 g = sign(det) * (hx * r1 + hy * r2) * 0.012;
          normal = normalize(abs(det) * normal - g + normal * 1e-9);
        }`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor * vStuff.w * max(vHeat, 0.0) * (0.35 + 1.5 * cuH);`)
  }
  m.customProgramCacheKey = () => 'eb-wall-cannon'
  return m
}
