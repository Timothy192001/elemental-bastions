// Getting from one formation to the next (pure): everybody jogs from wherever they are to the nearest free place of the
// new plan, stands ready, and joins the drill where their own part of it next begins from that place.
import { clamp } from '../../core/index.ts'
import { PACE, YARD_SIZE, musterTime, newPose, poseAt, type Plan, type SoldierPose, type Travel } from './choreography.ts'

interface Runner {
  /** The body this is: its looks stay its own whatever place it takes. */
  who: number
  from: SoldierPose
  /** Seconds into the drill at which its part begins. */
  joins: number
  x: number
  z: number
  run: number
}

const TURN = 0.25
const near = (a: number, b: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a))
const ease = (u: number): number => u * u * (3 - 2 * u)

/** Seconds after `0` at which a slot's soldier next begins a step standing in the slot itself. */
export function joinTime(plan: Plan, slot: number): number {
  const s = plan.slots[slot]
  const { beats, length } = s.track
  const t = ((s.ahead % length) + length) % length
  let best = Infinity
  for (const b of beats) {
    if (Math.hypot(b.forward, b.left) > 0.02 || (b.from ?? 0) > 0) continue
    const wait = (b.at - t + length) % length
    // (within a breath of the start counts as the start)
    best = Math.min(best, wait > length - 0.2 ? 0 : wait)
  }
  return Number.isFinite(best) ? best : 0
}

export class Muster {
  /** Seconds the runs take; the drill's own clock starts after them. */
  readonly seconds: number
  readonly plan: Plan
  private readonly runners: Runner[]

  /** `now`: the soldiers as they stand, `who[i]` the body in place i. New ones come in at the gate. */
  constructor(plan: Plan, now: readonly SoldierPose[], who: readonly number[], at: boolean) {
    this.plan = plan
    const used = new Set<number>()
    const left = now.map((p, i) => ({ p, who: who[i] }))
    for (const l of left) used.add(l.who)
    let next = 0
    let late = 0
    this.runners = plan.slots.map((s, i) => {
      let best = -1
      let far = Infinity
      left.forEach((l, k) => {
        const d = Math.hypot(l.p.x - s.x, l.p.z - s.z)
        if (d < far) {
          far = d
          best = k
        }
      })
      let from: SoldierPose
      let id: number
      if (best >= 0) {
        const [l] = left.splice(best, 1)
        from = { ...l.p }
        id = l.who
      } else {
        while (used.has(next)) next++
        used.add((id = next))
        from = { ...newPose(), yaw: Math.PI, clip: 'jog', was: 'jog', x: late % 2 ? 0.55 : -0.55, z: YARD_SIZE.half + 0.8 + late * 0.75 }
        late++
      }
      if (at) from = { ...newPose(), x: s.x, z: s.z, yaw: s.yaw }
      return { who: id, from, joins: joinTime(plan, i), x: s.x, z: s.z, run: Math.hypot(s.x - from.x, s.z - from.z) }
    })
    this.seconds = at ? 0 : musterTime(this.runners.map((r) => r.from), plan)
  }

  who(i: number): number {
    return this.runners[i].who
  }

  /** Soldier `i`, `time` seconds after the order was given. */
  pose(i: number, time: number, travel: Travel, out: SoldierPose): SoldierPose {
    const r = this.runners[i]
    const slot = this.plan.slots[i]
    const drill = time - this.seconds
    const ready = this.plan.kit === 'sword' ? 'swordIdle' : this.plan.kit === 'shield' ? 'shieldGuard' : this.plan.program === 'off-duty' ? 'idle' : 'guard'
    if (drill >= r.joins) {
      poseAt(slot, drill, travel, out)
      const u = clamp((drill - r.joins) / 0.3, 0, 1)
      if (u < 1) {
        out.was = ready
        out.wasTime = time
        out.blend = ease(u)
      }
      return out
    }
    const { from } = r
    out.y = 0
    out.x = slot.x
    out.z = slot.z
    const runs = r.run > 0.35
    const took = runs ? r.run / PACE.jog : 0.4
    const start = runs ? TURN * 0.6 : 0
    const u = clamp((time - start) / took, 0, 1)
    const heading = runs ? Math.atan2(slot.x - from.x, slot.z - from.z) : slot.yaw
    out.x = from.x + (slot.x - from.x) * u
    out.z = from.z + (slot.z - from.z) * u
    // (whoever was in the air when the order came lands first)
    out.y = from.y * Math.max(0, 1 - time / 0.22) ** 2
    const over = time - start - took
    if (runs && over < 0) {
      out.yaw = from.yaw + (near(from.yaw, heading) - from.yaw) * ease(clamp(time / TURN, 0, 1))
      out.clip = 'jog'
      out.time = time
      out.was = from.clip
      out.wasTime = from.time + time
      out.blend = ease(clamp(time / 0.25, 0, 1))
      return out
    }
    const back = runs ? heading : from.yaw
    out.yaw = back + (near(back, slot.yaw) - back) * ease(clamp(over / 0.35 + (runs ? 0 : 1), 0, 1))
    out.clip = ready
    out.time = time
    out.was = runs ? 'jog' : from.clip
    out.wasTime = runs ? time : from.time + time
    out.blend = ease(clamp((runs ? over : time) / 0.25, 0, 1))
    return out
  }
}
