// The forge: a smith who heats a bar in his fire pan and beats it out on the anvil, sparks flying from every blow; an
// apprentice at the great bellows, whose every push wakes the coals; and the smoke over the chimney.
import { Group, type Mesh } from 'three'
import { GEAR, People, makeFireLight } from './figure.ts'
import { HAIRS, LOOKS, SKINS } from './looks.ts'
import { AT, POSE_SIZE, STAND, blend, breathe, passed, pose, sample, track, type Pose, type Step, type Track } from './pose.ts'
import { ANVIL_TOP, FIRE_PAN, HEARTH, PropKit, anvilSet, dropMesh, hearthSet, makePropMotion, propMesh } from './props.ts'
import { from, type Circle, type ForgePlace, type Quality } from './site.ts'
import { lookToward, settle, type Spot3, type Station, type StationKit } from './station.ts'

/** How far behind the anvil's middle the smith stands (m). */
export const SMITH_BACK = 0.62
/** Where hammer and iron meet, in the smith's frame. */
export const BLOW = { x: 0.02, y: ANVIL_TOP + 0.03, z: SMITH_BACK } as const
const BLOWS = 6

const feet = { fL: [0.18, 0.08, 0.13, 0.25, 0], fR: [-0.2, 0.08, -0.2, -0.45, 0] } as const
const hold = { L: [0.31, 0.875, 0.25], tL: [-0.62, -0.05, 0.78] } as const
const READY = pose(STAND, { ...feet, ...hold, hip: [0, -0.05, -0.03], hipRot: [0.1, -0.05, 0], chest: [0.16, -0.12, 0], head: [0.24, 0.05, 0], R: [-0.24, 1.2, 0.26], tR: [0.05, 0.65, 0.5] })
const RAISED = pose(READY, { hip: [-0.02, -0.03, -0.05], hipRot: [0.04, -0.16, 0], chest: [0.02, -0.34, 0.05], head: [0.3, 0.38, 0], R: [-0.33, 1.6, 0.08], tR: [-0.05, 0.75, -0.62], eR: 0.55 })
const STRUCK = pose(READY, { hip: [0.01, -0.08, 0.0], hipRot: [0.17, 0.08, 0], chest: [0.24, 0.16, 0], head: [0.2, -0.16, 0], R: [-0.127, 0.932, 0.303], tR: [0.42, -0.02, 0.905] })
const BOUNCED = pose(STRUCK, { hipRot: [0.14, 0.04, 0], chest: [0.19, 0.08, 0], R: [-0.17, 1.06, 0.3], tR: [0.36, 0.24, 0.85] })
// turned to the fire pan on his left, the bar's end in the coals
const TO_FIRE = pose(READY, { hip: [0.05, -0.05, 0], hipRot: [0.08, 0.34, 0], chest: [0.12, 0.42, 0], head: [0.24, 0.2, 0], L: [0.46, 1.02, 0.3], tL: [0.84, -0.3, -0.08], R: [-0.16, 0.98, 0.3], tR: [0.1, -0.35, 0.9] })
const IN_FIRE = pose(TO_FIRE, { L: [0.5, 0.94, 0.27], tL: [0.95, -0.2, -0.12] })
const LIFTED = pose(TO_FIRE, { hipRot: [0.02, 0.1, 0], chest: [0.02, 0.1, 0], head: [0.1, 0.05, 0], L: [0.24, 1.18, 0.4], tL: [-0.25, 0.42, 0.86] })

export const SMITH: Track = track(READY, [
  ...Array.from({ length: BLOWS }, (): Step[] => [
    { to: RAISED, take: 0.46 },
    { to: STRUCK, take: 0.2, ease: 'strike', hit: 'R' },
    { to: BOUNCED, take: 0.16, ease: 'snap' },
  ]).flat(),
  { to: LIFTED, take: 0.7, hold: 0.5 },
  { to: TO_FIRE, take: 0.7 },
  { to: IN_FIRE, take: 0.3, hold: 1.1 },
  { to: TO_FIRE, take: 0.35 },
  { to: IN_FIRE, take: 0.35, hold: 0.9 },
  { to: LIFTED, take: 0.7, hold: 0.25 },
], 0.6)
const LAST_BLOW = SMITH.hits[BLOWS - 1].at
const FIRE_FROM = LAST_BLOW + 0.16 + 1.2 + 1.0
const FIRE_TO = FIRE_FROM + 2.7

/** How hot the iron is at a time of the smith's round: it cools under the hammer, and glows again out of the fire. */
export function heatOf(time: number): number {
  const t = ((time % SMITH.length) + SMITH.length) % SMITH.length
  if (t >= FIRE_FROM && t < FIRE_TO) return 0.42 + 0.58 * ((t - FIRE_FROM) / (FIRE_TO - FIRE_FROM)) ** 0.7
  const since = t >= FIRE_TO ? t - FIRE_TO : t + SMITH.length - FIRE_TO
  return 0.42 + 0.58 * (1 - since / (SMITH.length - 2.7)) ** 1.2
}

/** A push of the bellows, down and up again (s). */
export const PUMP = { length: 2.5, down: 0.95 } as const
/** How far the bellows are down at a time, 0-1. */
export function pumpAt(time: number): number {
  const t = ((time % PUMP.length) + PUMP.length) % PUMP.length
  const k = t < PUMP.down ? t / PUMP.down : 1 - (t - PUMP.down) / (PUMP.length - PUMP.down)
  return k * k * (3 - 2 * k)
}

const boy = { fL: [0.15, 0.08, 0.2, 0.15, 0], fR: [-0.16, 0.08, -0.16, -0.35, 0], tL: [0, 0, 0], tR: [1, 0, 0] } as const
const UP = pose(STAND, { ...boy, hip: [0, -0.04, 0.02], hipRot: [0.06, 0, 0], chest: [0.1, 0, 0], head: [0.1, 0, 0], L: [0.1, 1.09, 0.5], R: [-0.1, 1.09, 0.5] })
const DOWN = pose(UP, { hip: [0, -0.1, 0.08], hipRot: [0.2, 0, 0], chest: [0.26, 0, 0], head: [-0.05, 0, 0], L: [0.1, 0.9, 0.5], R: [-0.1, 0.9, 0.5] })

export class Smithy implements Station {
  readonly root = new Group()
  readonly at: Spot3
  readonly radius = 7
  private readonly people: People
  private readonly mesh: Mesh | null = null
  private readonly light = makeFireLight()
  private readonly motion = makePropMotion()
  private readonly smith: { x: number; z: number; y: number; yaw: number }
  private readonly boy: { x: number; z: number; y: number; yaw: number }
  private readonly pan: Spot3
  private readonly bed: Spot3
  private readonly top: Spot3
  private readonly p: Pose = new Float32Array(POSE_SIZE)
  private time = 0
  private coal = 0.5
  private flash = 0
  private owed = { smoke: 0, ember: 0, flame: 0 }
  private look = [0, 0, 0, 0]
  private see: Spot3 | null = null
  private readonly kit: StationKit
  private readonly place: ForgePlace

  constructor(place: ForgePlace, kit: StationKit) {
    this.place = place
    this.kit = kit
    const look = LOOKS[kit.faction]
    const { anvil, hearth } = place
    const [ay, hy] = [kit.ground(anvil.x, anvil.z), kit.ground(hearth.x, hearth.z)]
    this.smith = { ...from(anvil, 0, -SMITH_BACK), y: ay, yaw: anvil.yaw }
    this.boy = { ...from(hearth, HEARTH.w / 2 + 0.5, 0.88), y: hy, yaw: hearth.yaw + Math.PI }
    this.pan = { ...from(anvil, FIRE_PAN.side, FIRE_PAN.ahead), y: ay + FIRE_PAN.top }
    this.bed = { ...from(hearth, 0, 0.1), y: hy + HEARTH.bed + 0.1 }
    this.top = { ...from(hearth, 0, -0.06), y: hy + HEARTH.chimney }
    this.at = { x: (anvil.x + hearth.x) / 2, y: ay, z: (anvil.z + hearth.z) / 2 }
    this.people = new People([
      { gear: GEAR.bare | GEAR.apron | GEAR.band | GEAR.beard | GEAR.hammer | GEAR.tongs | GEAR.fist, size: 1.05, colors: [SKINS[1], look.cloths[0], look.under, look.trim, look.leather, HAIRS[0]] },
      { gear: GEAR.short | GEAR.apron | GEAR.bun | GEAR.bellows | GEAR.fist, size: 0.93, colors: [SKINS[2], look.cloths[1], look.under, look.belt, look.leather, HAIRS[1]] },
    ], kit.shapes, this.light, kit.quality !== 'low')
    this.people.bounds(this.at.x, ay, this.at.z, this.radius)
    this.root.add(this.people.mesh)
    this.light.uFire.value.set([this.pan.x, this.pan.y + 0.15, this.pan.z, 0, this.bed.x, this.bed.y + 0.2, this.bed.z, 0])
    if (kit.props) {
      const k = new PropKit()
      anvilSet(k.at(anvil, ay), look)
      hearthSet(k.at(hearth, hy), look)
      this.mesh = propMesh(k, this.motion, this.light, kit.quality !== 'low')
      this.root.add(this.mesh)
    }
  }

  step(dt: number, player: Spot3 | null): void {
    this.see = player
    this.time += dt
    const { motes, say } = this.kit
    const heat = heatOf(this.time)
    for (const h of SMITH.hits) if (passed(this.time, dt, h.at, SMITH.length)) this.sparks(heat)
    const pump = pumpAt(this.time)
    if (passed(this.time, dt, 0, PUMP.length)) say({ kind: 'bellows', ...this.bed, power: 0.5 })
    // the coals answer the bellows, and cool between
    const blowing = this.time % PUMP.length < PUMP.down
    this.coal = settle(this.coal, blowing ? 1 : 0.38, blowing ? 2.6 : 1.1, dt)
    this.flash = Math.max(0, this.flash - dt * 7)
    this.motion.uTime.value = this.time
    this.motion.uPump.value = pump
    this.motion.uCoal.value = this.coal
    this.light.uHot.value = heat
    const waver = 0.9 + 0.1 * Math.sin(this.time * 11) * Math.sin(this.time * 7.3)
    this.light.uFire.value[3] = (0.35 + 0.45 * this.coal) * waver + this.flash * 1.6
    this.light.uFire.value[7] = (0.7 + 1.3 * this.coal) * waver

    this.owed.flame += dt * (3 + 9 * this.coal)
    for (; this.owed.flame >= 1; this.owed.flame--) {
      const big = Math.random() < 0.72
      if (motes.count(1) === 0) continue
      const s = big ? this.bed : this.pan
      const r = big ? 0.32 : 0.13
      motes.add({
        kind: 'flame', x: s.x + (Math.random() - 0.5) * 2 * r, y: s.y + 0.06, z: s.z + (Math.random() - 0.5) * 2 * r, vx: 0, vy: 0.35 + 0.5 * this.coal, vz: 0,
        life: 0.4 + 0.3 * Math.random(), size: big ? 0.3 : 0.17, color: Math.random() < 0.5 ? 0xff7a24 : 0xffa03c, drag: 0.5,
      })
    }
    this.owed.ember += dt * (blowing ? 7 : 1)
    for (; this.owed.ember >= 1; this.owed.ember--) {
      if (motes.count(1) === 0) continue
      motes.add({
        kind: 'spark', x: this.bed.x + (Math.random() - 0.5) * 0.6, y: this.bed.y + 0.1, z: this.bed.z + (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * 0.7, vy: 0.6 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.7, life: 0.8 + Math.random() * 0.9, size: 0.014, color: 0xff8a30, pull: -0.3, drag: 0.8,
      })
    }

    // whoever comes near is noticed: between two blows, not in the middle of one
    const near = player && Math.hypot(player.x - this.smith.x, player.z - this.smith.z) < 5.5
    const free = this.time % SMITH.length > LAST_BLOW + 0.3 && this.time % SMITH.length < FIRE_FROM - 0.4
    this.turnHead(0, this.smith, near && free ? 0.8 : 0, dt)
    this.turnHead(2, this.boy, near && !blowing ? 0.9 : 0, dt)
  }

  private turnHead(at: number, who: Spot3 & { yaw: number }, k: number, dt: number): void {
    const l = this.see && k > 0 ? lookToward({ ...who, y: who.y + 1.6 }, who.yaw, { ...this.see, y: this.see.y + 1.6 }) : null
    this.look[at] = settle(this.look[at], l?.front ? l.yaw * k : 0, 6, dt)
    this.look[at + 1] = settle(this.look[at + 1], l?.front ? l.pitch - 0.2 : 0, 6, dt)
  }

  private sparks(heat: number): void {
    const { motes, ground, say } = this.kit
    const at = { ...from(this.place.anvil, BLOW.x, 0), y: this.smith.y + BLOW.y }
    const floor = ground(at.x, at.z) + 0.01
    this.flash = heat
    say({ kind: 'anvil', ...at, power: 0.6 + 0.4 * heat })
    motes.add({ kind: 'glow', ...at, vx: 0, vy: 0, vz: 0, life: 0.13, size: 0.75, color: 0xff9a45 })
    for (let i = motes.count(14 + 22 * heat); i > 0; i--) {
      const a = Math.random() * Math.PI * 2
      const out = 0.8 + 2.6 * Math.random() ** 1.6
      motes.add({
        kind: 'spark', ...at, vx: Math.sin(a) * out, vy: 0.5 + 2.4 * Math.random(), vz: Math.cos(a) * out,
        life: 0.25 + 0.55 * Math.random(), size: 0.012 + 0.012 * Math.random(), color: Math.random() < 0.4 ? 0xffc566 : 0xff7b22, pull: 8.5, drag: 1.1, floor,
      })
    }
  }

  smoke(dt: number, back = 0): void {
    this.owed.smoke += (dt + back) * 3.4
    const n = this.owed.smoke
    for (; this.owed.smoke >= 1; this.owed.smoke--) {
      const v = Math.random()
      this.kit.motes.add({
        kind: 'smoke', x: this.top.x + (v - 0.5) * 0.2, y: this.top.y, z: this.top.z, vx: 0.75 + 0.3 * v, vy: 1.45 + 0.4 * Math.random(), vz: 0.3 * (v - 0.2),
        life: 6 + 2 * v, size: 1.5 + 0.5 * v, color: v < 0.5 ? 0x6f6863 : 0x857e78, drag: 0.09, pull: 0.05, age: back > 0 ? (back * this.owed.smoke) / n : 0,
      })
    }
  }

  draw(): void {
    const { p, people, smith, boy, look } = this
    sample(SMITH, this.time, p)
    breathe(p, this.time, 0.2)
    people.set(0, p, smith.x, smith.y, smith.z, smith.yaw, look[0], look[1])
    p.set(UP)
    blend(p, DOWN, pumpAt(this.time))
    // the shorter lad reaches as far up as the handles are
    for (const at of [AT.L, AT.R]) p[at + 1] /= 0.93
    people.set(1, p, boy.x, boy.y, boy.z, boy.yaw, look[2], look[3])
    people.flush()
  }

  detail(near: boolean): void { this.people.detail(near) }

  setQuality(q: Quality): void {
    this.people.mesh.castShadow = q !== 'low'
    if (this.mesh) this.mesh.castShadow = q !== 'low'
  }

  colliders(out: Circle[]): void {
    const { anvil, hearth } = this.place
    out.push({ x: this.smith.x, z: this.smith.z, r: 0.35 }, { x: this.boy.x, z: this.boy.z, r: 0.32 })
    if (!this.mesh) return
    out.push({ x: anvil.x, z: anvil.z, r: 0.4 }, { x: this.pan.x, z: this.pan.z, r: 0.33 }, { ...from(anvil, -0.95, -0.35), r: 0.32 })
    for (const s of [-0.45, 0, 0.45]) out.push({ ...from(hearth, s, 0), r: 0.6 })
    out.push({ ...from(hearth, HEARTH.w / 2 + 0.5, 0), r: 0.42 })
  }

  dispose(): void {
    this.root.removeFromParent()
    this.people.dispose()
    if (this.mesh) dropMesh(this.mesh)
  }
}
