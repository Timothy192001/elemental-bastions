// Soldiers inside the walls who walk instead of lurching (pure).
//
// A siege's second half reckons with whole squads, 16 times a second. `SiegeMatch.place` stands each soldier in their squad's
// ranks and lets them run for their place at 5.2 m/s: there in two pictures, still for the next two, 16 times a second. Here
// the squad glides from one tick to the next, and each soldier has a body of their own, with legs that need time to start and
// to stop. Only what is drawn (`Figure`) is written. The places the siege itself reckons with stay as they were.
import type { Figure } from '../../bases/integration/stage3/index.ts'
import { turned } from '../../bases/integration/stage3/ground.ts'
import { INNER, type InnerUnit } from '../../bases/siege/inner/index.ts'
import { slotOf, slotSpot, type Slot } from '../../bases/siege/squads/index.ts'
import { RANKS, angle, share } from './rules.ts'

export interface Man { x: number; z: number; yaw: number; fig: Figure }
interface Box { minX: number; maxX: number; minZ: number; maxZ: number }
/** What is read of a siege (private there; the test says so if it changes). */
export interface Inside {
  inner: { units: InnerUnit[]; carry: number; result: unknown } | null
  innerBodies: Map<string, { bodies: Man[] }>
  buildings: readonly Box[]
  place(dt: number): void
}

/** A squad as it is drawn. */
interface Row { yaw: number; spread: number; vx: number; vz: number; slots: Slot[]; laid: number }
/** A soldier's body. `swing`: the siege's own clock of a blow; `shown`: what `Figure` was given; `real`: it hit somebody. */
interface Body { x: number; z: number; vx: number; vz: number; yaw: number; still: boolean; swing: number; shown: number; hide: boolean; real: boolean }

const TURN = 2 * Math.PI

export class Ranks {
  private readonly rows = new WeakMap<InnerUnit, Row>()
  private readonly bodies = new WeakMap<Man, Body>()
  private readonly spot = { x: 0, z: 0 }
  /** This step, and what of a turn a body makes in it (kept here: a broken number handed on leaves garbage behind each time). */
  private readonly now = { dt: 0.5, turn: 0.5 }

  /** Before the siege places its soldiers: it reads the clock of each one's blow, and gets back its own. */
  before(m: Inside): void {
    const units = m.inner?.units
    if (!units) return
    for (let i = 0; i < units.length; i++) {
      const men = m.innerBodies.get(units[i].id)?.bodies
      if (!men) continue
      for (let k = 0; k < men.length; k++) {
        const b = this.bodies.get(men[k])
        const f = men[k].fig
        if (!b) continue
        // (somebody else has set it since: a hero was struck, or this soldier was)
        if (f.swing !== b.shown) {
          b.real = f.swing >= 0
          b.hide = false
        } else f.swing = b.swing
        // (and turned them to whom they strike)
        b.yaw = f.yaw
      }
    }
  }

  /** After it: everybody who stands takes their step. */
  after(m: Inside, dt: number): void {
    const s = m.inner
    if (!s || !(dt > 0)) return
    this.now.dt = dt
    this.now.turn = share(RANKS.yaw, dt)
    // the squads' places are those at the end of the last tick; this much of it is still to be seen
    const late = s.result ? 0 : INNER.tick - s.carry
    for (let i = 0; i < s.units.length; i++) {
      const u = s.units[i]
      const men = m.innerBodies.get(u.id)?.bodies
      if (!men?.length || !u.soldiers) continue
      const r = this.row(u, men.length, dt)
      const x = turned(u.x - u.vx * late)
      const z = turned(u.z - u.vz * late)
      const hx = Math.sin(r.yaw)
      const hz = Math.cos(r.yaw)
      const going = r.vx * r.vx + r.vz * r.vz > RANKS.rest * RANKS.rest
      for (let k = 0; k < men.length; k++) {
        slotSpot(x, z, hx, hz, r.slots[k], this.spot)
        for (let w = 0; w < m.buildings.length; w++) keepOut(this.spot, m.buildings[w])
        this.walk(men[k], r, going)
      }
    }
  }

  private row(u: InnerUnit, men: number, dt: number): Row {
    const yaw = u.yaw + Math.PI
    const spread = u.doing === 'march' ? 0 : 1
    let r = this.rows.get(u)
    if (!r) this.rows.set(u, (r = { yaw, spread, vx: 0, vz: 0, slots: [], laid: -1 }))
    const most = RANKS.wheel * dt
    const round = angle(r.yaw, yaw)
    // (about face: the ranks do not wheel, everybody turns and finds their place)
    r.yaw += Math.abs(round) > RANKS.about ? round : Math.max(-most, Math.min(most, round * share(RANKS.turn, dt)))
    r.spread += Math.max(-RANKS.open * dt, Math.min(RANKS.open * dt, spread - r.spread))
    const k = share(1 / RANKS.settle, dt)
    r.vx += (turned(u.vx) - r.vx) * k
    r.vz += (turned(u.vz) - r.vz) * k
    if (r.slots.length < men || Math.abs(r.spread - r.laid) > RANKS.grain || (r.spread === spread && r.laid !== spread)) {
      r.laid = r.spread
      const n = Math.max(men, r.slots.length)
      for (let i = 0; i < n; i++) r.slots[i] = slotOf(i, r.spread, 0)
    }
    return r
  }

  private walk(man: Man, r: Row, going: boolean): void {
    const { dt } = this.now
    const f = man.fig
    let b = this.bodies.get(man)
    if (!b) this.bodies.set(man, (b = { x: f.x, z: f.z, vx: r.vx, vz: r.vz, yaw: f.yaw, still: false, swing: f.swing, shown: f.swing, hide: false, real: false }))
    let ex = this.spot.x - b.x
    let ez = this.spot.z - b.z
    // (a blow meets them where the siege has them: whoever is far from there makes for it first)
    const rx = man.x - b.x
    const rz = man.z - b.z
    if (rx * rx + rz * rz > RANKS.stray * RANKS.stray) {
      ex = rx
      ez = rz
    }
    const off = Math.sqrt(ex * ex + ez * ez)
    const was = Math.sqrt(b.vx * b.vx + b.vz * b.vz)

    // ---- the blow ----
    const begins = f.swing >= 0 && (b.swing < 0 || f.swing < b.swing)
    if (begins) b.hide = !b.real && was > RANKS.strike
    if (f.swing < 0) b.real = false
    const strikes = f.swing >= 0 && !b.hide

    // ---- the way ----
    if (going || off > RANKS.leave) b.still = false
    else if (off < RANKS.there) b.still = true
    let vx = 0
    let vz = 0
    if (!b.still && !(strikes && off < RANKS.plant)) {
      vx = r.vx + ex / RANKS.close
      vz = r.vz + ez / RANKS.close
      const v = Math.sqrt(vx * vx + vz * vz)
      if (v > RANKS.fast) {
        vx *= RANKS.fast / v
        vz *= RANKS.fast / v
      }
    }
    vx -= b.vx
    vz -= b.vz
    const more = Math.sqrt(vx * vx + vz * vz)
    const k = more > RANKS.push * dt ? (RANKS.push * dt) / more : 1
    b.vx += vx * k
    b.vz += vz * k
    b.x += b.vx * dt
    b.z += b.vz * dt

    // ---- the body ----
    const pace = Math.sqrt(b.vx * b.vx + b.vz * b.vz)
    if (!strikes) {
      const round = (pace > RANKS.face ? Math.atan2(b.vx, b.vz) : r.yaw) - b.yaw
      b.yaw += (round - Math.round(round / TURN) * TURN) * this.now.turn
    }
    b.swing = f.swing
    b.shown = b.hide ? -1 : f.swing
    f.x = b.x
    f.z = b.z
    f.yaw = b.yaw
    f.pace = pace
    f.swing = b.shown
  }
}

/** Out of a house by the shortest way, as the siege does it with their places (match.ts `push`). */
function keepOut(p: { x: number; z: number }, b: Box): void {
  const l = p.x - (b.minX - RANKS.room)
  const e = b.maxX + RANKS.room - p.x
  const n = p.z - (b.minZ - RANKS.room)
  const f = b.maxZ + RANKS.room - p.z
  if (l <= 0 || e <= 0 || n <= 0 || f <= 0) return
  const m = Math.min(l, e, n, f)
  if (m === l) p.x -= l
  else if (m === e) p.x += e
  else if (m === n) p.z -= n
  else p.z += f
}
