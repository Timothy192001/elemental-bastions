// The market: merchants who call, spread their wares and hail whoever comes near; townspeople who stroll from stall to stall,
// stop and look the goods over; two who stand and talk; awnings and lanterns in the wind.
import { CatmullRomCurve3, Group, Vector3, type Mesh } from 'three'
import { GEAR, People, makeFireLight, type PersonSpec } from './figure.ts'
import { HAIRS, LOOKS, SKINS, type TownLook } from './looks.ts'
import { AT, POSE_SIZE, STAND, blend, breathe, mirror, pose, sample, track, walk, type Pose, type Track } from './pose.ts'
import { PropKit, STALL, dropMesh, makePropMotion, propMesh, stallSet } from './props.ts'
import { from, type Circle, type MarketPlace, type Place, type Quality } from './site.ts'
import { lookToward, settle, type Spot3, type Station, type StationKit } from './station.ts'

// ---------- the merchants' round ----------

const UPRIGHT = { fL: [0.12, 0.08, 0.05, 0.2, 0], fR: [-0.12, 0.08, -0.03, -0.2, 0] } as const
/** Both hands on the counter. */
const LEAN = pose(STAND, { ...UPRIGHT, hip: [0, -0.01, 0.02], chest: [0.1, 0, 0], head: [-0.02, 0, 0], L: [0.25, 1.06, 0.49], R: [-0.25, 1.06, 0.49], tL: [-0.15, 0, 1], tR: [0.15, 0, 1] })
const OPEN = pose(LEAN, { chest: [0.02, 0, 0], head: [-0.05, 0, 0.05], L: [0.44, 1.2, 0.36], R: [-0.44, 1.2, 0.36], tL: [0.5, 0.35, 0.8], tR: [-0.5, 0.35, 0.8] })
/** The arm sweeps over the goods from one side to the other. */
const SHOW_A = pose(LEAN, { chest: [0.14, -0.35, 0], head: [0.12, -0.15, 0], R: [-0.5, 1.2, 0.42], tR: [-0.4, -0.1, 0.9] })
const SHOW_B = pose(LEAN, { chest: [0.16, 0.3, 0], head: [0.12, 0.2, 0], R: [0.14, 1.2, 0.52], tR: [0.35, -0.1, 0.9] })
const WAVE_A = pose(LEAN, { chest: [-0.02, -0.12, 0.05], head: [-0.08, 0.05, -0.05], R: [-0.44, 1.72, 0.18], tR: [-0.35, 1, 0.05], eR: 0.5 })
const WAVE_B = pose(WAVE_A, { R: [-0.27, 1.76, 0.2], tR: [0.32, 1, 0.05] })
/** Come here: fingers out, fingers in. */
const COME_A = pose(LEAN, { chest: [0.06, 0.1, 0], head: [-0.05, 0, 0.06], R: [-0.2, 1.38, 0.5], tR: [0, 0.35, 1] })
const COME_B = pose(COME_A, { R: [-0.2, 1.42, 0.36], tR: [0.1, 1, -0.35] })
/** Something held up to the light, and turned over. */
const LIFT_A = pose(LEAN, { chest: [0, 0.12, 0], head: [-0.12, -0.1, 0], R: [-0.22, 1.5, 0.42], tR: [0, 1, 0.1], L: [0.12, 1.2, 0.42], tL: [-0.5, 0.6, 0.5] })
const LIFT_B = pose(LIFT_A, { chest: [0.06, -0.12, 0], head: [-0.05, 0.12, 0.08], R: [-0.32, 1.42, 0.46], tR: [-0.4, 0.9, 0.2] })
const THINK = pose(STAND, { ...UPRIGHT, chest: [0.06, 0, 0], head: [0.14, 0.05, 0], R: [-0.07, 1.42, 0.2], tR: [0.25, 0.9, 0.1], L: [-0.1, 1.12, 0.22], tL: [-1, 0, 0.1] })

const waves = [WAVE_A, WAVE_B, WAVE_A, WAVE_B, WAVE_A].map((to, i) => ({ to, take: i ? 0.26 : 0.55 }))
const beckon = [COME_A, COME_B, COME_A, COME_B, COME_A].map((to, i) => ({ to, take: i ? 0.3 : 0.6 }))
export const MERCHANTS: readonly Track[] = [
  track(LEAN, [{ to: LEAN, take: 0.1, hold: 1 }, ...waves, ...beckon, { to: LEAN, take: 0.6, hold: 0.8 }, { to: SHOW_A, take: 0.6 }, { to: SHOW_B, take: 1.3, hold: 0.4 }, { to: OPEN, take: 0.6, hold: 0.7 }], 0.8),
  track(LEAN, [{ to: SHOW_A, take: 0.7 }, { to: SHOW_B, take: 1.4 }, { to: SHOW_A, take: 1.2 }, { to: OPEN, take: 0.6, hold: 0.9 }, { to: LEAN, take: 0.7, hold: 1.4 }, { to: mirror(SHOW_A), take: 0.7 }, { to: mirror(SHOW_B), take: 1.3 }, { to: THINK, take: 0.8, hold: 1.2 }], 0.8),
  track(LIFT_A, [{ to: LIFT_B, take: 0.8, hold: 0.3 }, { to: LIFT_A, take: 0.7 }, { to: LIFT_B, take: 0.8 }, { to: pose(OPEN, { R: [-0.36, 1.3, 0.42], tR: [-0.1, 1, 0.1] }), take: 0.7, hold: 0.9 }, { to: pose(LEAN, { R: [-0.25, 1.2, 0.46], tR: [0, 1, 0.1] }), take: 0.7, hold: 1.2 }], 0.8),
]
/** Hailing whoever walks up; the one with a jar in the right hand waves the left. */
const HAIL = track(WAVE_A, [{ to: WAVE_B, take: 0.28 }], 0.28)
const HAIL_LEFT = track(mirror(WAVE_A), [{ to: mirror(WAVE_B), take: 0.28 }], 0.28)
/** A merchant sees somebody from here, waves this long, and does so again only after they have gone (m, s). */
export const HAILING = { from: 6.5, gone: 9, wave: 2.4 } as const

// ---------- talk ----------

const EASY = pose(STAND, { ...UPRIGHT, hip: [0.03, -0.01, 0], hipRot: [0, 0, 0.03], L: [0.2, 1.02, 0.2], R: [-0.16, 1.03, 0.22], tL: [-0.7, 0, 0.7], tR: [0.7, 0, 0.7] })
const TELL_A = pose(EASY, { chest: [0.05, 0.14, 0], head: [0.02, 0, 0.06], R: [-0.24, 1.28, 0.38], tR: [-0.2, 0.6, 0.8] })
const TELL_B = pose(EASY, { chest: [-0.02, -0.12, 0], head: [-0.06, 0, -0.06], R: [-0.4, 1.2, 0.26], tR: [-0.7, 0.4, 0.5], L: [0.38, 1.2, 0.28], tL: [0.7, 0.4, 0.5] })
const NOD = pose(EASY, { head: [0.22, 0, 0] })
export const TALK: Track = track(EASY, [
  { to: TELL_A, take: 0.5 }, { to: TELL_B, take: 0.6 }, { to: TELL_A, take: 0.5 }, { to: TELL_B, take: 0.7, hold: 0.4 }, { to: EASY, take: 0.7, hold: 0.8 },
  { to: NOD, take: 0.25 }, { to: EASY, take: 0.25 }, { to: NOD, take: 0.25 }, { to: EASY, take: 0.3, hold: 1.4 },
], 0.4)

// ---------- buyers ----------

const LOOK_OVER = pose(STAND, { ...UPRIGHT, chest: [0.12, 0, 0], head: [0.26, 0, 0], R: [-0.09, 1.34, 0.22], tR: [0.3, 0.9, 0.1], L: [0.2, 0.95, 0.16] })
const POINT = pose(LOOK_OVER, { chest: [0.16, 0.2, 0], head: [0.2, -0.1, 0], R: [-0.12, 1.18, 0.56], tR: [0.1, -0.2, 1] })
const REACH = pose(LOOK_OVER, { hip: [0, -0.02, 0.05], chest: [0.26, 0.15, 0], R: [-0.14, 1.12, 0.62], tR: [0, -0.3, 1] })
export const BROWSE: Track = track(LOOK_OVER, [{ to: LOOK_OVER, take: 0.1, hold: 1.1 }, { to: POINT, take: 0.5, hold: 0.8 }, { to: LOOK_OVER, take: 0.6, hold: 0.7 }, { to: REACH, take: 0.7, hold: 1 }], 0.8)

const STROLL = { speed: 1.15, speedUp: 1.6, slowDown: 1.5, gap: 1.05, personal: 0.95 } as const
/** Buyers for each quality. */
export const BUYERS: Readonly<Record<Quality, number>> = { low: 3, medium: 5, high: 6 }

/** Where a buyer stops: how far along the round, and the way the stall is. */
interface Halt { at: number; yaw: number }

/** The buyers' round: along the front of the stalls, stopping beside where a customer of the player's size would stand, and
 *  back further out. */
export class Round {
  readonly length: number
  readonly halts: readonly Halt[]
  private readonly x: Float64Array
  private readonly z: Float64Array

  constructor(stalls: readonly Place[]) {
    const pts: { x: number; z: number; yaw?: number }[] = []
    const [first, last] = [stalls[0], stalls[stalls.length - 1]]
    // which way along the counters the row of stalls runs
    const along = (last.x - first.x) * Math.cos(first.yaw) - (last.z - first.z) * Math.sin(first.yaw) < 0 ? -1 : 1
    // in to the first stall and out from the last at a slant: a tighter turn would swing into the counter
    pts.push(from(first, 1.02 - along * 0.8, STALL.d / 2 + 1.7))
    for (const s of stalls) pts.push({ ...from(s, 1.02, STALL.d / 2 + 0.74), yaw: s.yaw + Math.PI })
    pts.push(from(last, 1.02 + along * 0.8, STALL.d / 2 + 1.7))
    const back = 4.1
    pts.push(from(last, 0, back))
    if (stalls.length > 2) pts.push(from(stalls[Math.floor(stalls.length / 2)], 0, back + 0.3))
    pts.push(from(first, 0.4, back))
    const curve = new CatmullRomCurve3(pts.map((p) => new Vector3(p.x, 0, p.z)), true, 'centripetal')
    curve.arcLengthDivisions = 600
    this.length = curve.getLength()
    const n = Math.ceil(this.length / 0.1)
    this.x = new Float64Array(n)
    this.z = new Float64Array(n)
    const v = new Vector3()
    for (let i = 0; i < n; i++) {
      curve.getPointAt(i / n, v)
      this.x[i] = v.x
      this.z[i] = v.z
    }
    const halts: Halt[] = []
    for (const p of pts) {
      if (p.yaw === undefined) continue
      let best = 0
      for (let i = 1; i < n; i++) if (Math.hypot(this.x[i] - p.x, this.z[i] - p.z) < Math.hypot(this.x[best] - p.x, this.z[best] - p.z)) best = i
      halts.push({ at: (best / n) * this.length, yaw: p.yaw })
    }
    this.halts = halts.sort((a, b) => a.at - b.at)
  }

  /** The place at a distance along the round, and the way it goes there. */
  on(d: number, out: Place): Place {
    const n = this.x.length
    const f = ((((d / this.length) % 1) + 1) % 1) * n
    const i = Math.floor(f) % n
    const [a, b, c, k] = [(i + n - 2) % n, (i + 1) % n, (i + 3) % n, f - Math.floor(f)]
    out.x = this.x[i] + (this.x[b] - this.x[i]) * k
    out.z = this.z[i] + (this.z[b] - this.z[i]) * k
    out.yaw = Math.atan2(this.x[c] - this.x[a], this.z[c] - this.z[a])
    return out
  }
}

export interface Buyer extends Place { d: number; speed: number; halt: number; wait: number; browse: number; walked: number }

/** The buyers on their round (pure: only the way they go). Nobody walks into anybody, the player least of all. */
export class Strollers {
  readonly all: Buyer[]
  readonly round: Round
  private readonly rnd: () => number

  constructor(stalls: readonly Place[], n: number, rnd: () => number) {
    this.round = new Round(stalls)
    this.rnd = rnd
    this.all = Array.from({ length: n }, (_, i) => {
      const d = ((i + 0.35) / n) * this.round.length
      const b: Buyer = { x: 0, z: 0, yaw: 0, d, speed: 0, halt: 0, wait: 0, browse: 0, walked: i * 0.37 }
      this.round.on(d, b)
      b.halt = this.after(d)
      return b
    })
  }

  private after(d: number): number {
    const at = d % this.round.length
    const i = this.round.halts.findIndex((h) => h.at > at + 0.05)
    return i < 0 ? 0 : i
  }

  step(dt: number, n: number, player: { x: number; z: number } | null): void {
    const { length, halts } = this.round
    for (let i = 0; i < n; i++) {
      const b = this.all[i]
      const here = b.d % length
      const halt = halts[b.halt]
      let left = (((halt.at - here) % length) + length) % length
      if (b.wait > 0) {
        b.wait -= dt
        b.speed = 0
        if (b.wait <= 0) {
          b.halt = (b.halt + 1) % halts.length
          // now and then a stall has nothing for them
          if (halts.length > 2 && this.rnd() < 0.3) b.halt = (b.halt + 1) % halts.length
        }
      } else {
        // the one in front, and the player in the way
        for (let j = 0; j < n; j++) if (j !== i) left = Math.min(left, Math.max(0, ((((this.all[j].d - here) % length) + length) % length) - STROLL.gap))
        if (player) {
          const [dx, dz] = [player.x - b.x, player.z - b.z]
          const ahead = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)
          const beside = Math.abs(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw))
          if (ahead > -0.1 && beside < 0.75) left = Math.min(left, Math.max(0, ahead - STROLL.personal))
        }
        const want = Math.min(STROLL.speed * (0.9 + 0.2 * ((i * 0.37) % 1)), Math.sqrt(2 * STROLL.slowDown * left))
        b.speed = want < b.speed ? want : Math.min(want, b.speed + STROLL.speedUp * dt)
        const go = Math.min(left, b.speed * dt)
        b.d += go
        b.walked += go
        if ((((halt.at - (b.d % length)) % length) + length) % length < 0.02) b.wait = 3 + 4 * this.rnd()
      }
      // turning to the stall, and back to the way
      const stopping = b.wait > 0.7
      b.browse = settle(b.browse, stopping ? 1 : 0, 5, dt)
      const yaw = b.yaw
      this.round.on(b.d, b)
      const to = stopping ? halt.yaw : b.yaw
      const turn = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw))
      b.yaw = yaw + turn * (1 - Math.exp(-7 * dt))
    }
  }
}

function townsfolk(look: TownLook, i: number, gear: number): PersonSpec {
  return {
    gear, size: 0.95 + 0.09 * ((i * 0.618) % 1),
    colors: [SKINS[(i * 3 + 1) % SKINS.length], look.cloths[i % look.cloths.length], look.under, i % 2 ? look.trim : look.belt, look.leather, HAIRS[(i * 2) % HAIRS.length]],
  }
}

export class Market implements Station {
  readonly root = new Group()
  readonly at: Spot3
  readonly radius: number
  private readonly people: People
  private readonly mesh: Mesh | null = null
  private readonly motion = makePropMotion()
  private readonly merchants: (Spot3 & { yaw: number; hail: number; wave: number; seen: boolean; look: number; down: number })[]
  private readonly talkers: (Spot3 & { yaw: number })[] = []
  private readonly strollers: Strollers
  private readonly p: Pose = new Float32Array(POSE_SIZE)
  private readonly q: Pose = new Float32Array(POSE_SIZE)
  private buyers: number
  private time = 0
  private readonly kit: StationKit
  private readonly place: MarketPlace

  constructor(place: MarketPlace, kit: StationKit, rnd: () => number) {
    this.place = place
    this.kit = kit
    const look = LOOKS[kit.faction]
    const { stalls, chat } = place
    this.merchants = stalls.map((s) => {
      const p = from(s, 0, STALL.merchant)
      return { ...p, y: kit.ground(p.x, p.z), yaw: s.yaw, hail: 0, wave: 0, seen: false, look: 0, down: 0 }
    })
    if (chat) for (const s of [1, -1]) {
      const p = from(chat, 0, s * 0.52)
      this.talkers.push({ ...p, y: kit.ground(p.x, p.z), yaw: chat.yaw + (s > 0 ? Math.PI : 0) })
    }
    this.buyers = BUYERS[kit.quality]
    this.strollers = new Strollers(stalls, BUYERS.high, rnd)
    const mid = { x: stalls.reduce((a, s) => a + s.x, 0) / stalls.length, z: stalls.reduce((a, s) => a + s.z, 0) / stalls.length }
    this.at = { ...mid, y: kit.ground(mid.x, mid.z) }
    this.radius = 5 + Math.max(...[...stalls, ...(chat ? [chat] : [])].map((s) => Math.hypot(s.x - mid.x, s.z - mid.z)))
    const heads = [GEAR.straw, GEAR.bun, GEAR.band | GEAR.beard]
    const clothes = [GEAR.jacket, GEAR.robe | GEAR.sleeves, GEAR.jacket, GEAR.robe | GEAR.sleeves]
    this.people = new People([
      ...stalls.map((_, i) => townsfolk(look, i * 2, GEAR.robe | GEAR.sleeves | GEAR.palm | heads[i % 3] | (i % 3 === 2 ? GEAR.ware : 0))),
      ...this.talkers.map((_, i) => townsfolk(look, i + 3, GEAR.robe | GEAR.sleeves | GEAR.palm | (i ? GEAR.bun : GEAR.hood))),
      ...this.strollers.all.map((_, i) => townsfolk(look, i + 1, clothes[i % 4] | GEAR.palm | [GEAR.hood, GEAR.bun, GEAR.straw, GEAR.bun, GEAR.band, GEAR.hood][i % 6] | (i % 2 ? GEAR.basket : 0))),
    ], kit.shapes, makeFireLight(), kit.quality !== 'low')
    this.people.bounds(this.at.x, this.at.y, this.at.z, this.radius)
    this.people.show(this.merchants.length + this.talkers.length + this.buyers)
    this.root.add(this.people.mesh)
    if (kit.props) {
      const k = new PropKit()
      stalls.forEach((s, i) => stallSet(k.at(s, kit.ground(s.x, s.z)), look, i))
      this.mesh = propMesh(k, this.motion, makeFireLight(), kit.quality !== 'low')
      this.root.add(this.mesh)
    }
  }

  step(dt: number, player: Spot3 | null): void {
    this.time += dt
    this.motion.uTime.value = this.time
    for (const m of this.merchants) {
      const far = player ? Math.hypot(player.x - m.x, player.z - m.z) : Infinity
      const l = player && far < HAILING.gone ? lookToward({ ...m, y: m.y + 1.6 }, m.yaw, { ...player, y: player.y + 1.6 }) : null
      if (!m.seen && l?.front && far < HAILING.from) {
        m.seen = true
        m.wave = HAILING.wave
        this.kit.say({ kind: 'hail', x: m.x, y: m.y + 1.6, z: m.z, power: 1 - far / HAILING.gone })
      } else if (far > HAILING.gone) m.seen = false
      m.wave = Math.max(0, m.wave - dt)
      m.hail = settle(m.hail, m.wave > 0 ? 1 : 0, 6, dt)
      m.look = settle(m.look, l?.front ? l.yaw : 0, 5, dt)
      m.down = settle(m.down, l?.front ? l.pitch : 0, 5, dt)
    }
    this.strollers.step(dt, this.buyers, player)
  }

  draw(): void {
    const { p, q, people, time } = this
    let i = 0
    this.merchants.forEach((m, n) => {
      sample(MERCHANTS[n % MERCHANTS.length], time + n * 3.7, p)
      if (m.hail > 0.01) blend(p, sample(n % 3 === 2 ? HAIL_LEFT : HAIL, time, q), m.hail)
      breathe(p, time, n * 0.31)
      people.set(i++, p, m.x, m.y, m.z, m.yaw, m.look, m.down)
    })
    this.talkers.forEach((t, n) => {
      sample(TALK, time + (n * TALK.length) / 2, p)
      breathe(p, time, 0.4 + n * 0.3)
      people.set(i++, p, t.x, t.y, t.z, t.yaw)
    })
    for (let n = 0; n < this.buyers; n++) {
      const b = this.strollers.all[n]
      const basket = n % 2 === 1
      p.set(STAND)
      if (b.browse > 0.01) blend(p, sample(BROWSE, time + n * 1.9, q), b.browse)
      const k = Math.min(1, b.speed / STROLL.speed)
      walk(p, b.walked, k, basket ? 0 : 1, 1)
      if (basket) {
        // the left forearm through the basket's handle
        p.set([0.2, 1.11, 0.17], AT.L)
        p.set([-0.3, 0.1, 1], AT.tL)
      }
      breathe(p, time, n * 0.17)
      people.set(i++, p, b.x, this.kit.ground(b.x, b.z), b.z, b.yaw, 0.12 * Math.sin(time * 0.6 + n * 2) * (1 - b.browse))
    }
    people.flush()
  }

  detail(near: boolean): void { this.people.detail(near) }

  setQuality(q: Quality): void {
    this.buyers = BUYERS[q]
    this.people.show(this.merchants.length + this.talkers.length + this.buyers)
    this.people.mesh.castShadow = q !== 'low'
    if (this.mesh) this.mesh.castShadow = q !== 'low'
  }

  colliders(out: Circle[]): void {
    for (const m of [...this.merchants, ...this.talkers]) out.push({ x: m.x, z: m.z, r: 0.35 })
    for (let n = 0; n < this.buyers; n++) out.push({ x: this.strollers.all[n].x, z: this.strollers.all[n].z, r: 0.32, moves: true })
    if (!this.mesh) return
    for (const s of this.place.stalls) {
      for (const side of [-1.12, -0.38, 0.38, 1.12]) out.push({ ...from(s, side, 0), r: 0.52 })
      for (const side of [1, -1]) for (const ahead of [0.52, -1.4]) out.push({ ...from(s, side * STALL.post, ahead), r: 0.08 })
    }
  }

  dispose(): void {
    this.root.removeFromParent()
    this.people.dispose()
    if (this.mesh) dropMesh(this.mesh)
  }
}
