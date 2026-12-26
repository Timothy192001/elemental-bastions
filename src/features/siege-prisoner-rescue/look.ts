// The cage as it is seen: a timber deck, four sides of iron bars, a shingled lid with a pennant in the player's colours. Four
// draw calls, one material, no light. In the scene from the siege's start, so its shader is made behind the loading screen.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { CAGE } from './rules.ts'

const WOOD = 0x6a4a2c
const DARK = 0x3a2a1c
const IRON = 0x565c64
const RUST = 0x7a4a30
const { half: H, tall: T, deck: D } = CAGE

/** Boxes and rods in one geometry, each face its own tone. */
class Joiner {
  private readonly parts: THREE.BufferGeometry[] = []

  put(g: THREE.BufferGeometry, hex: number, shade = 1): this {
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    flat.deleteAttribute('uv')
    const c = new THREE.Color(hex).multiplyScalar(shade)
    const n = flat.getAttribute('position').count
    const rgb = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const k = 0.88 + 0.24 * ((Math.floor(i / 6) * 0.618 + this.parts.length * 0.37) % 1)
      rgb[i * 3] = c.r * k
      rgb[i * 3 + 1] = c.g * k
      rgb[i * 3 + 2] = c.b * k
    }
    flat.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
    this.parts.push(flat)
    return this
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, hex = WOOD, shade = 1): this {
    return this.put(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex, shade)
  }

  done(): THREE.BufferGeometry {
    const all = mergeGeometries(this.parts)!
    for (const g of this.parts) g.dispose()
    return all
  }
}

function deck(): THREE.BufferGeometry {
  const j = new Joiner()
  // (its feet go into the ground, which rolls a little)
  for (const x of [-H + 0.1, 0, H - 0.1]) j.box(0.24, 0.7, H * 2 + 0.3, x, D - 0.45, 0, DARK)
  const n = 8
  for (let i = 0; i < n; i++) j.box(H * 2 + 0.2, 0.1, (H * 2) / n - 0.03, 0, D - 0.05, -H + ((i + 0.5) * H * 2) / n, WOOD, i % 2 ? 0.92 : 1)
  // straw
  for (let i = 0; i < 9; i++) j.put(new THREE.BoxGeometry(0.7, 0.03, 0.09).rotateY(i * 1.7).translate(Math.sin(i * 2.4) * 0.9, D + 0.015, Math.cos(i * 3.1) * 0.9), 0xb99a52, 0.9)
  return j.done()
}

/** One side, hinged at its foot (y 0), its outer face to +z. */
function bars(door: boolean): THREE.BufferGeometry {
  const j = new Joiner()
  for (const s of [-1, 1]) j.box(0.2, T, 0.2, s * (H - 0.1), T / 2, 0, WOOD, 0.9)
  for (const y of [0.1, T - 0.1]) j.box(H * 2 - 0.4, 0.18, 0.16, 0, y, 0, WOOD)
  j.box(H * 2 - 0.3, 0.09, 0.1, 0, T * 0.52, 0, IRON, 0.85)
  const n = 9
  for (let i = 0; i < n; i++) j.put(new THREE.CylinderGeometry(0.032, 0.032, T - 0.2, 6).translate(-H + 0.3 + (i * (H * 2 - 0.6)) / (n - 1), T / 2, 0), i % 4 === 1 ? RUST : IRON)
  for (const s of [-1, 1]) for (const y of [0.12, T - 0.12]) j.box(0.26, 0.24, 0.26, s * (H - 0.1), y, 0, IRON, 0.8)
  if (door) {
    for (const s of [-1, 1]) j.box(0.1, T - 0.3, 0.12, s * 0.62, T / 2, 0.03, IRON, 0.7)
    // the lock on its plate, and the chain across
    j.box(0.42, 0.5, 0.1, 0.62, T * 0.5, 0.09, IRON, 1.15).box(0.26, 0.3, 0.16, 0.62, T * 0.46, 0.2, 0xb08a3c)
    for (let i = 0; i < 9; i++) j.put(new THREE.TorusGeometry(0.075, 0.022, 5, 8).rotateY((i % 2) * (Math.PI / 2)).translate(-0.62 + i * 0.145, T * 0.52 - Math.sin((i / 8) * Math.PI) * 0.16, 0.13), IRON, 1.2)
  }
  return j.done()
}

function lid(colours: { main: number; accent: number }): THREE.BufferGeometry {
  const j = new Joiner()
  for (const s of [-1, 1]) {
    j.box(H * 2 + 0.3, 0.2, 0.2, 0, 0.1, s * (H - 0.05), WOOD, 0.85).box(0.2, 0.2, H * 2 + 0.3, s * (H - 0.05), 0.1, 0, WOOD, 0.85)
    for (let i = 0; i < 4; i++) j.put(new THREE.BoxGeometry(H * 2 + 0.6, 0.07, 0.56).rotateX(s * 0.42).translate(0, 0.86 - i * 0.2, s * (0.24 + i * 0.46)), i % 2 ? DARK : WOOD, 0.95)
  }
  j.box(H * 2 + 0.7, 0.14, 0.18, 0, 0.98, 0, DARK)
  // whose they are: seen over the base's roofs
  j.put(new THREE.CylinderGeometry(0.045, 0.055, 2.2, 6).translate(0, 2, 0), DARK)
  j.box(1.1, 0.62, 0.03, 0.6, 2.72, 0, colours.main).box(0.18, 0.62, 0.04, 1.02, 2.72, 0, colours.accent)
  return j.done()
}

/** How far a side has fallen, 0-1: quicker and quicker, then one small bounce. */
export function fallen(t: number): number {
  const u = t / CAGE.fall
  if (u <= 0) return 0
  if (u < 1) return u * u
  const b = Math.min(1, (u - 1) / 0.5)
  return 1 - 0.07 * 4 * b * (1 - b)
}

export interface CageState { at: { x: number; z: number }; yaw: number; hp: number; hitT: number; brokenT: number }

export class CageLook {
  readonly group = new THREE.Group()
  private readonly material = new THREE.MeshStandardMaterial({ name: 'prisoner-cage', vertexColors: true, roughness: 0.78, metalness: 0.12 })
  private readonly deck: THREE.Mesh
  private readonly sides: THREE.InstancedMesh
  private readonly door: THREE.Mesh
  private readonly lid: THREE.Mesh
  private readonly y: number
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly one = new THREE.Vector3(1, 1, 1)
  private drawn = NaN

  constructor(state: CageState, own: FactionId, ground: (x: number, z: number) => number) {
    this.group.name = 'prisoner-cage'
    this.deck = new THREE.Mesh(deck(), this.material)
    this.sides = new THREE.InstancedMesh(bars(false), this.material, 3)
    this.door = new THREE.Mesh(bars(true), this.material)
    this.lid = new THREE.Mesh(lid(FACTION_COLORS[own]), this.material)
    for (const o of [this.deck, this.sides, this.door, this.lid]) {
      o.castShadow = o.receiveShadow = true
      this.group.add(o)
    }
    // (they fall outwards: the sphere measured once while they stand would lose them)
    this.sides.frustumCulled = false
    this.y = ground(state.at.x, state.at.z)
    this.group.position.set(state.at.x, this.y, state.at.z)
    this.group.rotation.y = state.yaw
    this.update(state, false)
  }

  /** Once a frame; touches nothing while nothing has changed. `calm`: Reduce motion. */
  update(s: CageState, calm: boolean): void {
    const g = this.group
    const t = s.brokenT
    const shakes = !calm && t < 0 && s.hitT < CAGE.shudder
    const key = t >= 0 ? t : shakes ? -2 - s.hitT : -1
    if (key === this.drawn) return
    this.drawn = key
    const k = shakes ? 1 - s.hitT / CAGE.shudder : 0
    g.rotation.z = Math.sin(s.hitT * 55) * 0.03 * k
    const away = t - CAGE.lies
    g.visible = away < CAGE.sinks
    if (!g.visible) return
    g.position.y = this.y - (away > 0 ? (away / CAGE.sinks) * 0.8 : 0)
    // the sides lie down round the deck, the door last
    for (let i = 0; i < 4; i++) {
      const turn = (i * Math.PI) / 2
      const f = fallen(t - (i ? (3 - i) * 0.07 : 0.2))
      // (hinged at the deck's edge, then flat on the ground)
      this.p.set(Math.sin(turn) * (H + f * 0.15), D * (1 - f) + 0.08 * f, Math.cos(turn) * (H + f * 0.15))
      this.e.set(f * (Math.PI / 2), turn, 0)
      if (i === 0) {
        this.door.position.copy(this.p)
        this.door.rotation.copy(this.e)
      } else this.sides.setMatrixAt(i - 1, this.m.compose(this.p, this.q.setFromEuler(this.e), this.one))
    }
    this.sides.instanceMatrix.needsUpdate = true
    // the lid is thrown off to the back, and leans there on its edge
    const u = Math.max(0, Math.min(1, t / 0.9))
    this.lid.position.set(0, (D + T) * (1 - u * u) + 1.6 * 4 * u * (1 - u) + 0.35 * u, -4.6 * u)
    this.lid.rotation.x = -u * 1.75
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of [this.deck, this.sides, this.door, this.lid]) o.geometry.dispose()
    this.sides.dispose()
    this.material.dispose()
  }
}
