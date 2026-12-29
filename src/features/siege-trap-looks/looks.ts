// One siege's traps on screen: the ground of each (patch.ts), stones and shards as two instanced meshes, and fire, dust and
// wind out of the game's own pool of soft cards. It is told each frame how every trap looks by the siege itself, in the
// words it always used (`TrapLook`), and gives the siege nothing back.
import * as THREE from 'three'
import type { Trap, TrapLook } from '../../bases/siege/defense/traps/index.ts'
import { rockMaterial, spikeGeometry } from '../../game/earth-visuals.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { waterMaterial } from '../../game/water-visuals.ts'
import { TrapPatch } from './patch.ts'
import { LOOK, PIECES, RISEN, due, isIce, layPieces, riseAt, type Piece } from './rules.ts'

interface Slot {
  trap: Trap | null
  seen: boolean
  pieces: Piece[]
  /** height of the ground under the middle, and under each piece */
  floor: number
  under: number[]
  /** seconds since it went off; -1: it has not */
  t: number
  /** what the pieces were last drawn with: seconds up, and how much of them is left */
  up: number
  left: number
  fire: number
  smoke: number
  coil: number
}

export interface LooksHost {
  scene: THREE.Object3D
  ground: (x: number, z: number) => number
  cards: () => Plumes | null
  /** Reduce motion */
  calm: () => boolean
}

const TAU = Math.PI * 2
const UP = new THREE.Vector3(0, 1, 0)

export class TrapLooks {
  readonly patch = new TrapPatch()
  private readonly rock: THREE.InstancedMesh
  private readonly ice: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly slots: Slot[] = Array.from({ length: LOOK.slots }, () => ({ trap: null, seen: false, pieces: [], floor: 0, under: [], t: -1, up: 0, left: 1, fire: 0, smoke: 0, coil: 0 }))
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly v = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly axis = new THREE.Vector3()
  private readonly host: LooksHost
  private dt = 0
  private dirty = false
  /** times a trap went off (the lab reads it) */
  bursts = 0

  constructor(host: LooksHost) {
    this.host = host
    this.rock = new THREE.InstancedMesh(spikeGeometry(), rockMaterial(), LOOK.slots * PIECES)
    const shard = new THREE.LatheGeometry([new THREE.Vector2(0.8, 0), new THREE.Vector2(1, 0.3), new THREE.Vector2(0.66, 0.76), new THREE.Vector2(0.001, 1)], 5)
    this.ice = new THREE.InstancedMesh(shard, waterMaterial('ice', false, false, 0.86), LOOK.slots * PIECES)
    this.rock.name = 'siege-trap-rock'
    this.ice.name = 'siege-trap-ice'
    for (const mesh of [this.rock, this.ice]) {
      // (there and empty from the start: its program is made behind the loading screen, and nothing is drawn)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.receiveShadow = true
    }
    // (ice lets the light through: its shadows lay over the sheet as black bars)
    this.rock.castShadow = true
    host.scene.add(this.patch.mesh, this.rock, this.ice)
  }

  /** Before the siege says how its traps look. `dt`: seconds since the last picture. */
  begin(dt: number): void {
    this.dt = dt
    for (const s of this.slots) s.seen = false
    const { time } = this.patch
    time.value = (time.value + dt * (this.host.calm() ? LOOK.calm : 1)) % 3600
    const u = this.ice.material.uniforms.uTime
    u.value = time.value
  }

  /** One trap. `mine`: laid by the player's own side. */
  draw(trap: Trap, look: Readonly<TrapLook>, mine: boolean): void {
    let i = -1
    for (let k = 0; k < LOOK.slots; k++) {
      if (this.slots[k].trap === trap) {
        i = k
        break
      }
      if (i < 0 && !this.slots[k].trap) i = k
    }
    if (i < 0) return
    const s = this.slots[i]
    if (s.trap !== trap) this.lay(i, trap)
    s.seen = true
    this.patch.state[i].set(look.open, look.glow, look.opacity, mine ? 1 : 0)
    const off = trap.phase === 'active' || trap.phase === 'spent'
    if (off && s.t < 0) {
      s.t = 0
      this.bursts++
      this.burst(s, trap)
    } else if (off) s.t += this.dt
    if (off) this.alive(s, trap, look)
    const up = Math.max(0, Math.min(s.t, RISEN))
    if (up !== s.up || look.opacity !== s.left) {
      s.up = up
      s.left = look.opacity
      this.dirty = true
    }
  }

  /** After the last one. */
  end(): void {
    let last = 0
    for (let i = 0; i < LOOK.slots; i++) {
      const s = this.slots[i]
      if (s.trap && !s.seen) {
        s.trap = null
        s.pieces = []
        this.patch.state[i].set(0, 0, 0, 0)
        this.dirty = true
      }
      if (s.trap) last = i + 1
    }
    this.patch.show(last)
    if (this.dirty) this.stand()
    this.dirty = false
  }

  private lay(i: number, trap: Trap): void {
    const { ground } = this.host
    const s = this.slots[i]
    const seed = Math.abs(Math.round(trap.x * 7) + Math.round(trap.z * 13) * 31 + trap.id * 101)
    s.trap = trap
    s.t = -1
    s.up = 0
    s.left = 1
    s.fire = s.smoke = s.coil = 0
    s.floor = ground(trap.x, trap.z)
    s.pieces = layPieces(trap.kind, seed)
    s.under = s.pieces.map((p) => ground(trap.x + p.x, trap.z + p.z))
    this.patch.lay(i, trap.kind, trap.x, trap.z, (seed % 97) * 0.173, ground)
  }

  /** Every stone and shard in its place: only while some of them move. */
  private stand(): void {
    let rocks = 0
    let shards = 0
    for (const s of this.slots) {
      const { trap } = s
      if (!trap || s.t < 0) continue
      const ice = isIce(trap.kind)
      for (let k = 0; k < s.pieces.length; k++) {
        const p = s.pieces[k]
        const up = riseAt(s.up, p.late) * s.left
        if (up <= 0.01) continue
        this.axis.set(Math.cos(p.out), 0, -Math.sin(p.out))
        this.q.setFromAxisAngle(this.axis, p.lean).multiply(this.q2.setFromAxisAngle(UP, p.turn))
        const sunk = p.high * (1 - up) + p.wide * 0.35
        this.m.compose(this.v.set(trap.x + p.x, s.under[k] - sunk, trap.z + p.z), this.q, this.s.set(p.wide, p.high + p.wide * 0.35, p.wide * 0.85))
        if (ice) this.ice.setMatrixAt(shards++, this.m)
        else this.rock.setMatrixAt(rocks++, this.m)
      }
    }
    this.rock.count = rocks
    this.ice.count = shards
    this.rock.instanceMatrix.needsUpdate = this.ice.instanceMatrix.needsUpdate = true
  }

  /** The moment it goes off, beside what the siege throws up itself. */
  private burst(s: Slot, { kind, x, z }: Trap): void {
    const c = this.host.cards()
    if (!c) return
    const y = s.floor
    if (kind === 'wind-mine') return c.gust(x, z, y, 1.5)
    const ice = kind === 'frost-snare'
    const lava = kind === 'lava-pit'
    for (let i = c.count(ice ? 14 : 10); i > 0; i--) {
      const a = Math.random() * TAU
      const v = 1.6 + Math.random() * 2.4
      const d = 0.5 + Math.random() * 0.8
      c.smoke(x + Math.sin(a) * d, y + 0.25, z + Math.cos(a) * d, Math.sin(a) * v, 0.5 + Math.random() * (ice ? 0.5 : 1.6), Math.cos(a) * v, 0.9 + Math.random() * 0.9, 1 + Math.random() * 0.9, y, ice ? 0xdcecf2 : lava ? 0x5a4a42 : 0x9a8767, ice ? 0.3 : 0.42, ice ? 0.05 : 0.4)
    }
    if (lava) for (let i = c.count(9); i > 0; i--) {
      const a = Math.random() * TAU
      const d = Math.random() * 1.4
      c.flame(x + Math.sin(a) * d, y + 0.2, z + Math.cos(a) * d, Math.sin(a) * 1.2, 2.2 + Math.random() * 2.4, Math.cos(a) * 1.2, 0.5 + Math.random() * 0.3, 0.9 + Math.random() * 0.6, y, 1.6, 2.6)
    }
  }

  /** What goes on over a trap that went off. */
  private alive(s: Slot, trap: Trap, look: Readonly<TrapLook>): void {
    const c = this.host.cards()
    if (!c || !(this.dt > 0)) return
    const { x, z } = trap
    const y = s.floor
    const calm = this.host.calm() ? 0.5 : 1
    if (trap.kind === 'lava-pit' && look.glow > 0.05) {
      const share = calm * look.glow * this.dt
      s.fire += LOOK.flames * share
      s.smoke += LOOK.smoke * share
      const n = due(s.fire)
      s.fire -= n
      for (let i = n ? c.count(n) : 0; i > 0; i--) {
        // (more of them in the middle, and those the taller)
        const u = Math.random()
        const a = Math.random() * TAU
        const d = u * look.radius * 0.8
        const size = 0.95 - 0.35 * u + Math.random() * 0.35
        c.burning(x + Math.sin(a) * d, y + 0.12, z + Math.cos(a) * d, 0, 0, size, 1.5 - 0.75 * u, y)
      }
      const r = due(s.smoke)
      s.smoke -= r
      for (let i = r ? c.count(r) : 0; i > 0; i--) c.smoke(x + (Math.random() - 0.5) * 2, y + 1.1, z + (Math.random() - 0.5) * 2, 0, 1.1 + Math.random() * 0.6, 0, 1.8 + Math.random() * 0.8, 1.3 + Math.random() * 0.7, y, 0x4a413b, 0.3, 0.6)
    } else if (trap.kind === 'wind-mine' && s.t < LOOK.whirls) {
      s.coil += LOOK.coils * calm * this.dt
      const n = due(s.coil)
      s.coil -= n
      const k = 1 - s.t / LOOK.whirls
      for (let i = n ? c.count(n) : 0; i > 0; i--) {
        const h = Math.random()
        c.coil(x, y + 0.15 + h * 2.7, z, 0.5 + 1.5 * h, 7 - 2.5 * h, 1.2, 0.6 + Math.random() * 0.4, 0.7 + 0.55 * h, y, 2 + Math.random() * 1.4, h < 0.45 ? 0xc4ae88 : 0xe8eef0, 0.4 + 0.45 * k, 0.4)
      }
    } else if (trap.kind === 'frost-snare' && look.opacity > 0.6) {
      s.smoke += 3 * calm * this.dt
      const n = due(s.smoke)
      s.smoke -= n
      for (let i = n ? c.count(n) : 0; i > 0; i--) {
        const a = Math.random() * TAU
        const d = Math.random() * look.radius * 0.8
        c.smoke(x + Math.sin(a) * d, y + 0.2, z + Math.cos(a) * d, Math.sin(a) * 0.35, 0.12, Math.cos(a) * 0.35, 1.6 + Math.random(), 1.1 + Math.random() * 0.6, y, 0xdcecf2, 0.16, 0.02)
      }
    }
  }

  info(): { traps: number; rocks: number; shards: number; bursts: number } {
    let traps = 0
    for (const s of this.slots) if (s.trap) traps++
    return { traps, rocks: this.rock.count, shards: this.ice.count, bursts: this.bursts }
  }

  dispose(): void {
    this.patch.dispose()
    for (const mesh of [this.rock, this.ice]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.dispose()
    }
    // (the rock's material is the game's)
    this.ice.material.dispose()
  }
}
