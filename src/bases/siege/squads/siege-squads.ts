// All squads of a siege, both sides (pure): orders, marching in formation, keeping clear of each other, hits and morale.
//
// Each step: the leader walks the route; everyone else aims for their slot, a little ahead of it by how fast it moves; the
// steering driver turns that into a push; then nobody is left standing inside anybody else.
import { bodyGone } from '../../../game/bodies.ts'
import { SQUAD, leaderPace, lineSpread } from '../../../game/squad.ts'
import { clamp, type FactionId } from '../../core/index.ts'
import { SQUADS } from './config.ts'
import { slotSpot, type Shape, type Spot } from './formation.ts'
import { isFit, makeSoldier, stepSoldier, strike, type Blow, type Soldier, type Struck } from './soldier.ts'
import { fallIn, goalOf, layOut, leaderOf, leadFrom, leaveTrail, loseMorale, moraleCap, onLastLeg, placeOf, turnToGoal, type Place, type RoutePoint, type Side, type Squad } from './squad.ts'
import { simpleSteering, type Steering } from './steering.ts'

export interface SquadSpec {
  side: Side
  faction: FactionId
  /** 1 to `SQUADS.maxSize` */
  size: number
  x: number
  z: number
  yaw?: number
  shape?: Shape
  speed?: number
  hp?: number
  /** where it falls back to; else where it starts */
  home?: Spot
}

export interface MarchOptions {
  shape?: Shape
  /** which way to face at the end */
  yaw?: number
}

export interface SquadsHost {
  /** Moves a soldier out of walls and rocks: change `s.x` and `s.z`. */
  collide?(s: Soldier): void
}

// Soldiers in cells of the ground, by linked lists in arrays that are kept: looking for neighbours makes nothing new.
const CELL = 1.6
const BUCKETS = 1024
const bucket = (cx: number, cz: number): number => (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & (BUCKETS - 1)

export class SiegeSquads {
  readonly squads: Squad[] = []
  /** everyone still standing in the way: the living of all squads */
  readonly soldiers: Soldier[] = []
  readonly steering: Steering
  private readonly host: SquadsHost
  private readonly byId = new Map<number, Soldier>()
  private nextSquad = 1
  private nextSoldier = 1
  private readonly head = new Int32Array(BUCKETS)
  private next = new Int32Array(64)
  private readonly push = { x: 0, z: 0 }
  private readonly place: Place = { x: 0, z: 0, hx: 0, hz: 1 }

  constructor(host: SquadsHost = {}, steering: Steering = simpleSteering()) {
    this.host = host
    this.steering = steering
  }

  add(spec: SquadSpec): Squad {
    const yaw = spec.yaw ?? 0
    const size = clamp(Math.floor(spec.size), 1, SQUADS.maxSize)
    const shape = spec.shape ?? 'wedge'
    const here = { x: spec.x, z: spec.z }
    const q: Squad = {
      id: this.nextSquad++, side: spec.side, faction: spec.faction, members: [], fallen: [], size,
      speed: spec.speed ?? SQUADS.speed, morale: 1, calmT: SQUADS.morale.calm, broken: false,
      home: spec.home ?? here, route: [here], leg: 0, arrived: true, shape, endYaw: yaw,
      hx: Math.sin(yaw), hz: Math.cos(yaw), spread: shape === 'line' ? 1 : 0, narrow: shape === 'column' ? 1 : 0,
      slots: [], laidSpread: 0, laidNarrow: 0, lag: 0, reach: 0, trail: new Float64Array(SQUADS.formation.crumbs * 2), steps: 0,
    }
    for (let i = 0; i < size; i++) q.members.push(makeSoldier(this.nextSoldier++, q.id, spec.x, spec.z, yaw, SQUADS.radius, spec.hp ?? SQUADS.hp))
    layOut(q)
    q.members.forEach((s, rank) => {
      s.rank = rank
      slotSpot(spec.x, spec.z, q.hx, q.hz, q.slots[rank], s)
      this.byId.set(s.id, s)
      this.soldiers.push(s)
    })
    this.squads.push(q)
    return q
  }

  /** Takes a whole squad off the field, bodies and all. */
  remove(q: Squad): void {
    for (const s of q.members) this.soldiers.splice(this.soldiers.indexOf(s), 1)
    for (const s of [...q.members, ...q.fallen]) this.byId.delete(s.id)
    this.squads.splice(this.squads.indexOf(q), 1)
  }

  clear(): void {
    this.squads.length = this.soldiers.length = 0
    this.byId.clear()
  }

  soldier(id: number): Soldier | null {
    return this.byId.get(id) ?? null
  }

  squadOf(s: Soldier): Squad | null {
    for (const q of this.squads) if (q.id === s.squad) return q
    return null
  }

  /** Marches along `route` and holds at its end. A broken squad does it once it has rallied. */
  march(q: Squad, route: readonly RoutePoint[], o: MarchOptions = {}): void {
    if (!route.length) return
    q.route = route
    q.shape = o.shape ?? q.shape
    q.endYaw = o.yaw ?? null
    q.arrived = false
    q.leg = q.broken ? -1 : 0
    turnToGoal(q)
  }

  /** Goes to one place and holds it. */
  holdAt(q: Squad, x: number, z: number, o: MarchOptions = {}): void {
    this.march(q, [{ x, z }], o)
  }

  /** A blow lands on a soldier. Null: it does not count (already fallen, or getting up). */
  hit(id: number, blow: Blow): Struck | null {
    const s = this.byId.get(id)
    const q = s && this.squadOf(s)
    if (!s || !q) return null
    const r = strike(s, blow)
    if (!r) return null
    const M = SQUADS.morale
    if (!r.killed) loseMorale(q, r.floored ? M.floored : M.hit)
    else {
      const led = q.members[0] === s
      q.members.splice(q.members.indexOf(s), 1)
      this.soldiers.splice(this.soldiers.indexOf(s), 1)
      q.fallen.push(s)
      // the nearest takes over where the leader was
      if (led) {
        q.steps = 0
        leadFrom(q, s.x, s.z)
      }
      fallIn(q)
      loseMorale(q, M.fallen / q.size + (led ? M.leader : 0))
    }
    if (!q.broken && q.morale < M.breaks) this.fallBack(q)
    return r
  }

  step(dt: number): void {
    if (!(dt > 0)) return
    const n = Math.ceil(dt / SQUADS.maxStep - 1e-9)
    for (let i = 0; i < n; i++) this.tick(dt / n)
  }

  // ---- morale ----

  /** Back the way it came. */
  private fallBack(q: Squad): void {
    q.broken = true
    q.arrived = false
    q.leg = Math.min(q.leg, q.route.length - 1) - 1
    turnToGoal(q)
  }

  private stepMorale(q: Squad, dt: number): void {
    const M = SQUADS.morale
    q.calmT += dt
    if (q.calmT < M.calm) return
    q.morale = Math.min(moraleCap(q), q.morale + (q.broken && q.arrived ? M.backHome : M.back) * dt)
    if (!q.broken || q.morale < M.rallies) return
    q.broken = false
    q.arrived = false
    q.leg = Math.max(0, q.leg)
    turnToGoal(q)
  }

  // ---- marching ----

  private stepSquad(q: Squad, dt: number): void {
    this.stepMorale(q, dt)
    const lead = leaderOf(q)
    if (!lead) return
    const F = SQUADS.formation
    const W = SQUADS.march

    let g = goalOf(q)
    let dx = g.x - lead.x
    let dz = g.z - lead.z
    let d = Math.hypot(dx, dz)
    // (a column keeps to the middle of its road)
    const pass = W.pass + (W.passNarrow - W.pass) * q.narrow
    while (!q.arrived && !onLastLeg(q) && d < pass) {
      q.leg += q.broken ? -1 : 1
      g = goalOf(q)
      dx = g.x - lead.x
      dz = g.z - lead.z
      d = Math.hypot(dx, dz)
    }
    const last = onLastLeg(q)
    if (last && d < W.arrived) q.arrived = true

    // which way the formation faces: along the way, at the end where it was told to
    let wx = q.hx
    let wz = q.hz
    if (q.arrived) {
      if (!q.broken && q.endYaw !== null) {
        wx = Math.sin(q.endYaw)
        wz = Math.cos(q.endYaw)
      }
    } else if (d > W.arrived) {
      wx = dx / d
      wz = dz / d
    }
    const off = Math.atan2(wx * q.hz - wz * q.hx, wx * q.hx + wz * q.hz)
    // (no faster than the outermost can walk round)
    const most = Math.min(F.turn, (q.speed * F.wheel) / Math.max(1, q.reach)) * dt
    const a = clamp(off, -most, most)
    if (Math.abs(a) > 1e-6) {
      const c = Math.cos(a)
      const s = Math.sin(a)
      const hx = q.hx * c + q.hz * s
      q.hz = q.hz * c - q.hx * s
      q.hx = hx
    }

    // its shape: a wedge opens into a line toward the end, a tight spot makes any of them a column
    const from = q.route[q.broken ? q.leg + 1 : q.leg - 1]
    const tight = !q.arrived && ((g.width ?? Infinity) < F.wide || (from?.width ?? Infinity) < F.wide)
    const narrow = q.shape === 'column' || tight ? 1 : 0
    const spread = q.shape === 'line' ? 1 : q.shape === 'wedge' && last && q.route.length > 1 && !q.broken ? lineSpread(Math.max(d, SQUAD.formUntil)) : 0
    q.narrow += clamp(narrow - q.narrow, -F.morph * dt, F.morph * dt)
    // (the flanks have to overtake to get into line: it opens no faster than they manage)
    const open = F.morph * Math.max(0, 1 - q.lag / F.loose) * dt
    q.spread += clamp(spread - q.spread, -F.morph * dt, open)
    if (Math.abs(q.narrow - q.laidNarrow) > F.grain || Math.abs(q.spread - q.laidSpread) > F.grain) layOut(q)

    // everyone else to their slot, aimed ahead so that braking for it means keeping up with it
    leaveTrail(q, lead)
    const { brake } = SQUADS.steer
    const ahead = q.arrived ? 0 : Math.hypot(lead.vx, lead.vz) * brake
    const p = this.place
    // (and by how fast it wheels, as far as the formation is stiff)
    const wheel = (a / dt) * brake * (1 - q.narrow)
    q.lag = 0
    for (let i = 1; i < q.members.length; i++) {
      const s = q.members[i]
      placeOf(q, q.arrived ? g : lead, q.slots[i], p)
      if (isFit(s)) q.lag = Math.max(q.lag, Math.hypot(p.x - s.x, p.z - s.z))
      s.mode = 'arrive'
      // the slot moves as the leader does, in a column as the trail runs there
      const k = q.arrived ? 1 : q.narrow
      s.tx = p.x + lead.vx * brake * (1 - k) + p.hx * ahead * k + (p.z - lead.z) * wheel
      s.tz = p.z + lead.vz * brake * (1 - k) + p.hz * ahead * k - (p.x - lead.x) * wheel
      s.speed = q.speed
    }
    lead.mode = last ? 'arrive' : 'seek'
    lead.tx = g.x
    lead.tz = g.z
    // (nobody waits for stragglers on the way back)
    lead.speed = q.speed * W.pace * (q.broken ? 1 : leaderPace(q.lag))
  }

  private tick(dt: number): void {
    for (let i = this.squads.length - 1; i >= 0; i--) {
      const q = this.squads[i]
      this.stepSquad(q, dt)
      for (let j = q.fallen.length - 1; j >= 0; j--) {
        const s = q.fallen[j]
        s.x += s.kx * dt
        s.z += s.kz * dt
        this.host.collide?.(s)
        stepSoldier(s, dt)
        if (!bodyGone(s.deadT)) continue
        q.fallen.splice(j, 1)
        this.byId.delete(s.id)
      }
      if (!q.members.length && !q.fallen.length) this.squads.splice(i, 1)
    }

    const all = this.soldiers
    this.sort()
    for (const s of all) if (isFit(s)) this.findNear(s)
    for (const s of all) {
      if (isFit(s)) {
        this.stepAside(s)
        this.steering.steer(s, dt, this.push)
        s.vx += this.push.x * dt
        s.vz += this.push.z * dt
        const v = Math.hypot(s.vx, s.vz)
        if (v > s.speed) {
          s.vx *= s.speed / v
          s.vz *= s.speed / v
        }
      } else s.vx = s.vz = 0
    }
    // (only now: everyone decided from where the others were)
    for (const s of all) {
      s.pace = -s.x * s.vx - s.z * s.vz
      s.x += (s.vx + s.kx) * dt
      s.z += (s.vz + s.kz) * dt
    }
    this.sort()
    for (let k = 0; k < SQUADS.pushes; k++) {
      this.pushApart()
      if (this.host.collide) for (const s of all) this.host.collide(s)
    }
    for (const s of all) {
      // how much of the walk came true
      const v = Math.hypot(s.vx, s.vz)
      s.pace = v > 0.05 ? clamp((s.pace + s.x * s.vx + s.z * s.vz) / (v * dt), 0, v) : 0
      this.turn(s, dt)
      stepSoldier(s, dt)
    }
  }

  /** Someone of another squad is in the way and not going the same way: pass them on the right, as they do. Without this two
   *  squads that meet head on stand there pushing. */
  private stepAside(s: Soldier): void {
    const dx = s.tx - s.x
    const dz = s.tz - s.z
    const d = Math.hypot(dx, dz)
    if (d < SQUADS.steer.room) return
    for (let i = 0; i < s.near.length; i++) {
      const o = s.near[i] as Soldier
      if (o.squad === s.squad) continue
      const ex = o.x - s.x
      const ez = o.z - s.z
      if (ex * dx + ez * dz < 0.4 * d * Math.hypot(ex, ez) || o.vx * dx + o.vz * dz > 0.3 * d * s.speed) continue
      const c = Math.cos(SQUADS.steer.aside)
      const r = Math.sin(SQUADS.steer.aside)
      s.tx = s.x + dx * c + dz * r
      s.tz = s.z + dz * c - dx * r
      return
    }
  }

  private turn(s: Soldier, dt: number): void {
    if (!isFit(s)) return
    let want = Math.atan2(s.vx, s.vz)
    if (s.pace < SQUADS.march.face) {
      const q = this.squadOf(s)
      if (q) want = Math.atan2(q.hx, q.hz)
    }
    const off = Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw))
    const yaw = s.yaw + off * (1 - Math.exp(-SQUADS.march.yaw * dt))
    s.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))
  }

  // ---- who is near ----

  private sort(): void {
    const all = this.soldiers
    if (this.next.length < all.length) this.next = new Int32Array(all.length * 2)
    this.head.fill(-1)
    for (let i = 0; i < all.length; i++) {
      const b = bucket(Math.floor(all[i].x / CELL), Math.floor(all[i].z / CELL))
      this.next[i] = this.head[b]
      this.head[b] = i
    }
  }

  private findNear(s: Soldier): void {
    const { room, near: most } = SQUADS.steer
    const cx = Math.floor(s.x / CELL)
    const cz = Math.floor(s.z / CELL)
    let n = 0
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iz = cz - 1; iz <= cz + 1; iz++) {
        for (let j = this.head[bucket(ix, iz)]; j >= 0 && n < most; j = this.next[j]) {
          const o = this.soldiers[j]
          // (two cells may share a bucket: only take those who are really in this one)
          if (o === s || Math.floor(o.x / CELL) !== ix || Math.floor(o.z / CELL) !== iz) continue
          if ((o.x - s.x) ** 2 + (o.z - s.z) ** 2 < room * room) s.near[n++] = o
        }
      }
    }
    s.near.length = n
  }

  private pushApart(): void {
    const all = this.soldiers
    for (let i = 0; i < all.length; i++) {
      const a = all[i]
      const cx = Math.floor(a.x / CELL)
      const cz = Math.floor(a.z / CELL)
      for (let ix = cx - 1; ix <= cx + 1; ix++) {
        for (let iz = cz - 1; iz <= cz + 1; iz++) {
          for (let j = this.head[bucket(ix, iz)]; j >= 0; j = this.next[j]) {
            if (j <= i) continue
            const b = all[j]
            const dx = b.x - a.x
            const dz = b.z - a.z
            const min = a.radius + b.radius
            const dd = dx * dx + dz * dz
            if (dd >= min * min) continue
            const d = Math.sqrt(dd)
            // (on the very same spot: apart by who they are, so it is the same every time)
            const nx = d > 1e-5 ? dx / d : Math.sin(a.id)
            const nz = d > 1e-5 ? dz / d : Math.cos(a.id)
            const by = (min - d) / 2
            a.x -= nx * by
            a.z -= nz * by
            b.x += nx * by
            b.z += nz * by
          }
        }
      }
    }
  }
}
