// A fighter whose health runs out shows it: they sink into their knees, fold over the hurt side with a hand on their
// ribs, breathe hard and look pained. You and the opponent of a duel, in every match mode. Looks only: whatever the body
// has to do (a run, a blow, a block, a dodge, a hit) takes it back at once. No buttons, nothing on the page. README.md.
import type { CaptainState } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { breathAt } from '../../game/motion-follow.ts'
import { getSettings } from '../../game/settings.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { layWound, spareArm } from './lay.ts'
import { Bearing, WOUND, atRest, woundOf } from './rules.ts'

/** Screens without a fight of the motion library's. */
const ELSEWHERE: readonly string[] = ['menu', 'city', 'base', 'visit']
const DUEL: readonly string[] = ['duel', 'trial', 'trial2']
/** How often health is read (s), and how near to where a fighter was then their body stands (m). */
const LOOK = 0.15
const NEAR = 0.4
/** One laboured breath, and one sway there and back (s). */
const BREATH = 1.7
const SWAY = 3.1

/** One of the two fighters that are followed. */
export class Patient {
  readonly bearing = new Bearing()
  drive: MotionDrive | null = null
  wound = 0
  x = 0
  z = 0
  /** read since the body was last matched to it */
  fresh = false
  side: 0 | 1 = 1
  breaths = 0
  sways = 0

  tell(x: number, z: number, hp: number, maxHp: number): void {
    this.x = x
    this.z = z
    this.wound = woundOf(hp, maxHp)
    this.fresh = true
  }
  forget(): void {
    this.drive = null
    this.wound = 0
    this.fresh = false
    this.bearing.reset()
  }
}

interface Duel {
  active: boolean
  foe?: { x: number; z: number; hp: number; maxHp: number }
}

export function createWoundedBearing(): FeaturePlugin & { readonly patients: readonly Patient[] } {
  const patients = [new Patient(), new Patient()] as const
  const [me, foe] = patients
  let since = LOOK
  let broken = false

  const forget = (): void => {
    for (const p of patients) p.forget()
    since = LOOK
  }

  /** Whose body this is, if it is one of the two. */
  const whose = (drive: MotionDrive): Patient | null => {
    const m = drive.body.root.parent?.matrixWorld.elements
    if (!m) return null
    for (const p of patients) {
      if (!p.fresh || p.drive === drive) continue
      const dx = m[12] - p.x
      const dz = m[14] - p.z
      if (dx * dx + dz * dz > NEAR * NEAR) continue
      const other = p === me ? foe : me
      if (other.drive === drive) continue
      p.drive = drive
      p.bearing.reset()
    }
    for (const p of patients) {
      if (p.drive !== drive) continue
      if (p.fresh) {
        p.fresh = false
        const dx = m[12] - p.x
        const dz = m[14] - p.z
        // (the body was given to somebody else)
        if (dx * dx + dz * dz > 9) {
          p.drive = null
          p.bearing.reset()
          return null
        }
      }
      return p
    }
    return null
  }

  const lay = (ctx: FeatureContext, drive: MotionDrive, dt: number, s: CaptainState): void => {
    const p = whose(drive)
    if (!p) return
    const { bearing } = p
    if (p.wound === 0 && bearing.hurt === 0) return
    const { graph, rest } = drive.body
    const { vx, vz } = drive.place
    const free = s.alive && s.grounded && !s.flying && !s.dodging && !s.blocking && !s.charging && !s.stunned && s.downT < 0 && atRest(graph.state)
    if (bearing.free < 0.02) p.side = free ? spareArm(graph.pose, rest) : p.side
    bearing.step(dt, ctx.phase === 'play' ? p.wound : 0, free, Math.sqrt(vx * vx + vz * vz))
    p.breaths = (p.breaths + dt / BREATH) % 1
    p.sways = (p.sways + dt / SWAY) % 1
    const { shown } = bearing
    if (shown <= 0.001) return
    const calm = getSettings().reduceMotion
    layWound(graph.pose, rest, shown, p.side, calm ? 0 : breathAt(p.breaths), calm ? 0 : Math.sin(p.sways * Math.PI * 2))
    drive.body.write(graph.pose, graph.loose)
  }

  return {
    id: 'wounded-bearing',
    label: 'Fighters show their wounds',
    patients,

    mount(ctx) {
      let on = true
      const posed = MotionDrive.prototype.update
      const hurting = (MotionDrive.prototype.update = function (this: MotionDrive, dt: number, s: CaptainState): void {
        posed.call(this, dt, s)
        if (!on || broken || !(dt > 0) || ELSEWHERE.includes(ctx.mode)) return
        try {
          lay(ctx, this, dt, s)
        } catch (e) {
          broken = true
          console.error('wounded-bearing is switched off', e)
        }
      })
      // the face of the same body: its clock is given the body's graph
      const step = Performance.prototype.step
      const pained: typeof step = function (this: Performance, dt, s, mood, w, casting, graph, quiet, fine) {
        const was = this.open
        step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
        if (!on || !graph || !(dt > 0) || mood === 'smirk' || mood === 'out') return
        for (const p of patients) {
          if (!p.drive || (p.drive.body.graph as unknown) !== graph) continue
          const k = p.bearing.shown
          if (k <= 0.001) return
          const F = WOUND.face
          const f = this.weights
          f.inner += F.inner * k
          f.knit += F.knit * k
          f.lid += (1 - f.lid) * F.lid * k
          f.press *= 1 - k
          f.jaw *= 1 - k
          const out = quiet ? 0 : 0.5 - 0.5 * breathAt(p.breaths)
          const open = fine ? (F.open[0] + (F.open[1] - F.open[0]) * out) * k : 0
          this.open = Math.max(this.open, open + (was - open) * Math.exp(-dt / 0.07))
          return
        }
      }
      Performance.prototype.step = pained
      return () => {
        on = false
        forget()
        if (MotionDrive.prototype.update === hurting) MotionDrive.prototype.update = posed
        if (Performance.prototype.step === pained) Performance.prototype.step = step
      }
    },

    update(ctx, dt) {
      since += dt
      if (since < LOOK || ELSEWHERE.includes(ctx.mode)) return
      since = 0
      const p = ctx.player()
      if (p) me.tell(p.x, p.z, p.hp, p.maxHp)
      if (!DUEL.includes(ctx.mode)) return
      const d = ctx.hook<Duel>('duelInfo')
      if (d.active && d.foe) foe.tell(d.foe.x, d.foe.z, d.foe.hp, d.foe.maxHp)
    },

    onModeChange: forget,
  }
}

export default createWoundedBearing()
