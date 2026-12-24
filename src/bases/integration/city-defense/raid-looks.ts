// The raid as it is seen: the men in another city's colours, their covered rams and the fire pots in the air.
import * as THREE from 'three'
import type { Plumes } from '../../../game/plume-visuals.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GarrisonVisuals } from '../../city-expansion/wall-defense/index.ts'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { RAID, type FirePot, type Raid, type Raider } from './raid.ts'

/** Most drawn at once: the living and those who lie there still. */
const MEN = 72
const RAMS = 6
const POTS = 16
const G = 12

/** Where a pot is after `t` seconds: thrown from the shoulder, down on its mark. */
export function potAt(p: FirePot): { x: number; y: number; z: number } {
  const T = RAID.torch.flight
  const k = Math.min(1, p.t / T)
  const up = (p.toY - 1.7 + (G * T * T) / 2) / T
  const t = k * T
  return { x: p.x + (p.toX - p.x) * k, y: 1.7 + up * t - (G * t * t) / 2, z: p.z + (p.toZ - p.z) * k }
}

export class RaidLooks {
  readonly group = new THREE.Group()
  private readonly men: GarrisonVisuals
  private readonly body: THREE.InstancedMesh
  private readonly beam: THREE.InstancedMesh
  private readonly pots: THREE.InstancedMesh
  private readonly mats: THREE.Material[]
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly one = new THREE.Vector3(1, 1, 1)
  private owed = 0

  constructor(faction: FactionId, shadows: boolean) {
    this.group.name = 'city-raid'
    this.men = new GarrisonVisuals(faction, MEN)
    this.group.add(this.men.group)
    const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, name: 'raid-ram' })
    const clay = new THREE.MeshStandardMaterial({ color: 0x3a1c10, emissive: 0xff7a24, emissiveIntensity: 1.6, roughness: 0.7, name: 'raid-pot' })
    this.mats = [wood, clay]
    const make = (g: THREE.BufferGeometry, m: THREE.Material, n: number, name: string): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(g, m, n)
      o.name = name
      o.count = 0
      o.frustumCulled = false
      o.castShadow = shadows
      o.receiveShadow = true
      this.group.add(o)
      return o
    }
    this.body = make(shed(FACTION_COLORS[faction].main), wood, RAMS, 'raid-ram-shed')
    this.beam = make(trunk(), wood, RAMS, 'raid-ram-beam')
    this.pots = make(new THREE.IcosahedronGeometry(0.24, 1), clay, POTS, 'raid-pots')
  }

  update(raid: Raid, dt: number, time: number, cards: Plumes): void {
    const men: Raider[] = []
    let rams = 0
    for (const r of raid.raiders) {
      if (r.kind !== 'ram') {
        if (men.length < MEN) men.push(r)
        continue
      }
      if (rams >= RAMS) continue
      // its wheels give way when it is beaten, and it goes down
      const down = r.hp > 0 ? 0 : Math.min(1, r.dead / 0.6)
      this.e.set(0, Math.PI, down * 0.22)
      this.q.setFromEuler(this.e)
      this.body.setMatrixAt(rams, this.m.compose(this.p.set(r.x, r.y - down * 0.35 - Math.max(0, r.dead - 3.6) * 1.8, r.z), this.q, this.one))
      // drawn back slowly, let go at once
      const wait = Math.max(0, r.wait) / RAID.siege.every
      const back = r.arrived && r.hp > 0 ? Math.sin((1 - wait) * Math.PI * 0.5) * 0.95 * (wait > 0.06 ? 1 : wait / 0.06) : 0
      this.beam.setMatrixAt(rams++, this.m.compose(this.p.set(r.x, this.p.y, r.z + back), this.q, this.one))
    }
    this.men.update(men, dt, time)
    this.body.count = this.beam.count = rams
    this.body.instanceMatrix.needsUpdate = this.beam.instanceMatrix.needsUpdate = true

    const n = Math.min(POTS, raid.pots.length)
    this.owed += dt * 26
    const puffs = Math.floor(this.owed)
    this.owed -= puffs
    for (let i = 0; i < n; i++) {
      const at = potAt(raid.pots[i])
      this.pots.setMatrixAt(i, this.m.makeTranslation(at.x, at.y, at.z))
      for (let k = 0; k < puffs; k++) cards.flame(at.x, at.y, at.z, 0, 0.6, 0, 0.35, 0.5, 0)
    }
    this.pots.count = n
    this.pots.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.group.removeFromParent()
    this.men.dispose()
    for (const o of [this.body, this.beam, this.pots]) {
      o.geometry.dispose()
      o.dispose()
    }
    for (const m of this.mats) m.dispose()
  }
}

const WOOD = new THREE.Color(0x4d3823)
const DARK = new THREE.Color(0x2b2119)
const IRON = new THREE.Color(0x45484d)

function tinted(g: THREE.BufferGeometry, c: THREE.Color, k = 1): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g
  flat.deleteAttribute('uv')
  const n = flat.getAttribute('position').count
  const at = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) at.set([c.r * k, c.g * k, c.b * k], i * 3)
  flat.setAttribute('color', new THREE.BufferAttribute(at, 3))
  return flat
}

/** A hide roof on posts and four wheels, 4.4 m long, looking along +z. */
function shed(cloth: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: THREE.Color, k = 1, roll = 0): void => {
    parts.push(tinted(new THREE.BoxGeometry(w, h, d).rotateZ(roll).translate(x, y, z), c, k))
  }
  const hide = new THREE.Color(cloth).multiplyScalar(0.45)
  for (const s of [-1, 1]) {
    box(0.18, 0.2, 4.2, s * 0.95, 0.72, 0, WOOD)
    for (const z of [-1.9, -0.65, 0.65, 1.9]) box(0.15, 1.7, 0.15, s * 0.95, 1.5, z, WOOD, 0.85)
    for (const z of [-1.35, 1.35]) parts.push(tinted(new THREE.CylinderGeometry(0.46, 0.46, 0.16, 14).rotateZ(Math.PI / 2).translate(s * 1.14, 0.46, z), DARK))
    // three rows of boards down each side of the roof, hides over them
    for (let i = 0; i < 3; i++) box(0.56, 0.09, 4.5, s * (0.24 + i * 0.42), 2.98 - i * 0.3, 0, i === 1 ? hide : WOOD, 1 - i * 0.08, -s * 0.62)
  }
  box(0.16, 0.16, 4.6, 0, 3.12, 0, DARK)
  for (const z of [-1.9, 1.9]) box(1.9, 0.14, 0.14, 0, 2.3, z, WOOD, 0.8)
  return mergeGeometries(parts)
}

function trunk(): THREE.BufferGeometry {
  const parts = [
    tinted(new THREE.CylinderGeometry(0.27, 0.31, 4.6, 10).rotateX(Math.PI / 2).translate(0, 1.35, 0.55), WOOD, 0.75),
    tinted(new THREE.ConeGeometry(0.42, 0.8, 6).rotateX(Math.PI / 2).translate(0, 1.35, 3.15), IRON),
    tinted(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10).rotateX(Math.PI / 2).translate(0, 1.35, 2.65), IRON, 0.8),
  ]
  for (const z of [-1.3, 1.5]) for (const s of [-1, 1]) parts.push(tinted(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 5).rotateZ(s * 0.35).translate(s * 0.2, 1.95, z), DARK))
  return mergeGeometries(parts)
}
