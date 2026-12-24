// The city's watch as a whole: patrols on the walls and streets, the guards at the War Gate, and the relief that marches
// up to take over from them. Pure: it moves plain numbers; `visuals.ts` draws them.
import { clamp } from '../../core/index.ts'
import {
  DRILL_SECONDS, SCHEDULE, drillAt, hourOf, torchLight, watchAt, watchPlan,
  type CityWatchState, type GuardAction, type Watch, type WatchPlan,
} from './drillSchedules.ts'
import { GATE, SHIFT_SECONDS, gatePosts, gateSpot, nextStep, patrolKind, postKind, type GuardPost, type ShiftStep, type SoldierKind } from './gatehouseGuards.ts'
import { PATHS, laneLoop, makePath, reversed, roundCorners, type PatrolPath, type PatrolSite } from './patrolPaths.ts'
import { Traffic, placeIn, type Column } from './traffic.ts'

export type SoldierAction = GuardAction | 'walk' | 'walk-salute'

export const WATCH = {
  /** Metres a second on patrol, on the march, and at most when somebody has to catch up. */
  patrolPace: 1.25,
  marchPace: 1.45,
  topPace: 2.1,
  turn: 5.5,
  /** Metres one walk cycle covers: boots stay where they are put. */
  stride: 1.44,
  /** Between two soldiers of a file. */
  file: 1.3,
  /** Soldiers this near the player salute; they do so again only once the player has been further off than `forget`. */
  salute: 5.5,
  forget: 9,
  saluteSeconds: 2.3,
  /** Eyes follow the player from here. */
  notice: 7.5,
  /** A patrol halts for a player standing in its way, and after this long walks round. */
  halt: 4,
  /** Seconds a soldier takes to appear or go. */
  fade: 0.9,
  /** No spears are levelled with the player this near. */
  drillClear: 8,
} as const

export interface Soldier {
  kind: SoldierKind
  x: number
  y: number
  z: number
  yaw: number
  /** Where the head is turned, from straight ahead; to the left is positive. */
  look: number
  action: SoldierAction
  /** 0-1 through the action's clip. */
  phase: number
  /** What it did before, while `blend` runs from 0 to 1. */
  before: SoldierAction
  beforePhase: number
  blend: number
  /** 0-1: marching off duty or just come on. */
  shown: number
  /** Always the same for the same soldier, 0-1. */
  seed: number
}

interface Member extends Soldier {
  tx: number
  ty: number
  tz: number
  tyaw: number
  /** Smoothed metres a second over the ground. */
  going: number
  leaving: boolean
  want: GuardAction
  wantTime: number
  back: number
  aside: number
}

export type WatchEventKind = 'salute' | 'stomp' | 'march-step' | 'shift-begins' | 'shift-done' | 'torches-lit' | 'torches-out'

/** For the host's sounds and messages. */
export interface WatchEvent {
  kind: WatchEventKind
  x: number
  y: number
  z: number
  /** How many soldiers took part. */
  count: number
}

interface Squad {
  members: Member[]
  /** Seconds since it last saluted the player; the player has to go before it does so again. */
  saluted: number
  met: boolean
}

interface Patrol extends Squad {
  column: Column
  lane: number
  halted: number
  round: number
}

interface Shift {
  step: ShiftStep
  time: number
  watch: Watch
  relief: Squad
  inward: Column
  homeward: Column | null
  escort: Member[]
  /** Relief members by post. */
  taking: Member[]
}

export interface PlayerAt {
  x: number
  y?: number
  z: number
}

export interface WatchInfo {
  plan: WatchPlan
  hour: number
  watch: Watch
  soldiers: number
  shift: ShiftStep | null
  drilling: boolean
}

const TAU = Math.PI * 2
const turnTo = (from: number, to: number): number => {
  const d = (((to - from) % TAU) + TAU) % TAU
  return d > Math.PI ? d - TAU : d
}
const STAND_SECONDS = 5.2
const THRUST_SECONDS = 1.4

export class CityWatch {
  readonly site: PatrolSite
  readonly soldiers: Soldier[] = []
  private readonly onEvent: (e: WatchEvent) => void
  private everybody: Member[] = []
  private patrols: Patrol[] = []
  private guards: Squad = { members: [], saluted: Infinity, met: false }
  private posts: GuardPost[] = []
  private traffic: Traffic
  private readonly loops: PatrolPath[]
  private readonly wayIn: PatrolPath
  private readonly wayHome: PatrolPath
  private shift: Shift | null = null
  private called = false
  private plan: WatchPlan
  private hour = 10
  private ownClock = true
  private watch: Watch
  private sinceShift = 0
  private drill = -SCHEDULE.drillEvery * 0.4
  private drillStep = -1
  private lit: boolean
  private step = 0
  private seeds = 0

  constructor(site: PatrolSite, state: CityWatchState, onEvent: (e: WatchEvent) => void = () => {}, hour?: number) {
    this.site = site
    this.onEvent = onEvent
    this.loops = site.beats.map((b) => laneLoop(b.line, b.lane))
    this.wayIn = makePath(roundCorners(site.relief, PATHS.corner, false), false)
    this.wayHome = reversed(this.wayIn)
    if (hour !== undefined) this.hour = hourOf(hour)
    this.watch = watchAt(this.hour)
    this.lit = this.torches > 0.3
    this.plan = watchPlan(state)
    this.traffic = new Traffic(site.crossings)
    this.build()
  }

  get torches(): number {
    return torchLight(this.hour)
  }

  info(): WatchInfo {
    return { plan: this.plan, hour: this.hour, watch: this.watch, soldiers: this.soldiers.length, shift: this.shift?.step ?? null, drilling: this.drill >= 0 }
  }

  /** The hour from the host's own clock, 0-24. From the first call on, the module's clock rests. */
  setHour(hour: number): void {
    this.ownClock = false
    this.hour = hourOf(hour)
  }

  /** The city or its army grew: the whole watch is posted anew. Nothing happens if the numbers stay the same. */
  setState(state: CityWatchState): void {
    const next = watchPlan(state)
    if (JSON.stringify(next) === JSON.stringify(this.plan)) return
    this.plan = next
    this.build()
  }

  /** Calls the relief up now; it musters as soon as its yard is clear. False if one is on its way already. */
  changeGuard(): boolean {
    if (this.shift || this.called || this.posts.length === 0) return false
    this.watch = watchAt(this.hour)
    this.sinceShift = 0
    this.called = true
    return true
  }

  /** Circles round everybody who stands still on the ground, for the player to be stopped by. */
  colliders(): { x: number; z: number; r: number }[] {
    return this.guards.members.filter((m) => m.going < 0.1 && !m.leaving).map((m) => ({ x: m.x, z: m.z, r: 0.34 }))
  }

  update(dt: number, player: PlayerAt | null): void {
    // A long frame is taken in short steps, so nobody jumps.
    let left = Math.min(dt, 0.5)
    while (left > 1e-6) {
      const t = Math.min(left, 0.05)
      this.tick(t, player)
      left -= t
    }
  }

  // ---- who there is

  private recruit(kind: SoldierKind): Member {
    // Evenly spread without a random stream: a rebuilt city looks the same.
    const seed = (++this.seeds * 0.61803398875) % 1
    return {
      kind, x: 0, y: 0, z: 0, yaw: 0, look: 0, action: 'stand', phase: seed, before: 'stand', beforePhase: 0, blend: 1, shown: 0, seed,
      tx: 0, ty: 0, tz: 0, tyaw: 0, going: 0, leaving: false, want: 'stand', wantTime: 0, back: 0, aside: 0,
    }
  }

  private enlist(m: Member): Member {
    m.x = m.tx
    m.y = m.ty
    m.z = m.tz
    m.yaw = m.tyaw
    this.everybody.push(m)
    this.soldiers.push(m)
    return m
  }

  private build(): void {
    this.everybody = []
    this.soldiers.length = 0
    this.patrols = []
    this.seeds = 0
    this.shift = null
    this.called = false
    this.oldGuard = []
    this.drill = Math.min(this.drill, 0)
    this.traffic = new Traffic(this.site.crossings)
    this.site.beats.forEach((beat, b) => {
      const { squads, size } = this.plan.patrols[beat.kind]
      const path = this.loops[b]
      for (let i = 0; i < squads; i++) {
        const members = Array.from({ length: size }, (_, k) => {
          const m = this.recruit(patrolKind(k, size))
          m.back = k * WATCH.file
          return m
        })
        const column = this.traffic.add(`${beat.id}-${i + 1}`, path, ((i + 0.5) / squads) * path.length, (size - 1) * WATCH.file)
        const patrol: Patrol = { members, saluted: Infinity, met: false, column, lane: beat.lane, halted: 0, round: 0 }
        this.patrols.push(patrol)
        for (const m of members) {
          this.aim(m, placeIn(column, m.back))
          this.enlist(m)
        }
      }
    })
    this.posts = gatePosts(this.site, this.plan.gate)
    this.guards = {
      saluted: Infinity, met: false,
      members: this.posts.map((p) => {
        const m = this.recruit(postKind(p.rank, this.watch.night))
        this.aim(m, p)
        return this.enlist(m)
      }),
    }
  }

  private aim(m: Member, p: { x: number; y: number; z: number; yaw: number }): void {
    m.tx = p.x
    m.ty = p.y
    m.tz = p.z
    m.tyaw = p.yaw
  }

  private tell(kind: WatchEventKind, at: { x: number; y: number; z: number }, count: number): void {
    this.onEvent({ kind, x: at.x, y: at.y, z: at.z, count })
  }

  // ---- a moment

  private tick(dt: number, player: PlayerAt | null): void {
    if (this.ownClock) this.hour = hourOf(this.hour + (dt * 24) / SCHEDULE.daySeconds)
    const lit = this.torches > (this.lit ? 0.2 : 0.3)
    if (lit !== this.lit) {
      this.lit = lit
      this.tell(lit ? 'torches-lit' : 'torches-out', this.site.gate, this.soldiers.filter((m) => m.kind === 'torch').length)
    }
    this.sinceShift += dt
    if (this.called && !this.shift) this.beginShift()
    if (!this.shift && (watchAt(this.hour) !== this.watch || this.sinceShift > SCHEDULE.longestWatch)) this.changeGuard()

    for (const m of this.everybody) {
      m.want = 'stand'
      m.wantTime = 0
    }
    for (const p of this.patrols) this.stepPatrol(p, dt, player)
    this.stepDrill(dt, player)
    if (this.shift) this.stepShift(this.shift, dt, player)
    this.greet(this.guards, dt, player)
    if (this.shift) this.greet(this.shift.relief, dt, player)

    for (const m of this.everybody) this.move(m, dt, player)
    if (this.everybody.some((m) => m.leaving && m.shown <= 0)) {
      this.everybody = this.everybody.filter((m) => !m.leaving || m.shown > 0)
      this.soldiers.splice(0, this.soldiers.length, ...this.everybody)
    }
  }

  private distance(m: Soldier, player: PlayerAt): number {
    return Math.abs(m.y - (player.y ?? 0)) > 2.5 ? Infinity : Math.hypot(player.x - m.x, player.z - m.z)
  }

  /** Salutes as the player comes by: the nearest first, the others a moment after. */
  private greet(s: Squad, dt: number, player: PlayerAt | null): void {
    s.saluted += dt
    if (!player) return
    let near: Member | null = null
    let best = Infinity
    for (const m of s.members) {
      const d = this.distance(m, player)
      if (d < best) [near, best] = [m, d]
    }
    if (best > WATCH.forget) s.met = false
    if (near && best < WATCH.salute && !s.met && s.saluted > SCHEDULE.saluteAgain) {
      s.met = true
      s.saluted = 0
      this.tell('salute', near, s.members.length)
    }
    if (s.saluted > WATCH.saluteSeconds + 2) return
    for (const m of s.members) {
      const after = s.saluted - 0.07 * this.distance(m, player)
      if (after >= 0 && after < WATCH.saluteSeconds) m.want = 'salute'
    }
  }

  private stepPatrol(p: Patrol, dt: number, player: PlayerAt | null): void {
    p.round = Math.max(0, p.round - dt)
    let blocked = false
    if (player && p.round === 0) {
      for (const ahead of [0.5, 1.1, 1.7]) {
        const at = placeIn(p.column, -ahead)
        if (Math.abs(at.y - (player.y ?? 0)) < 2.5 && Math.hypot(at.x - player.x, at.z - player.z) < 0.8) blocked = true
      }
    }
    p.halted = blocked ? p.halted + dt : 0
    if (p.halted > WATCH.halt) p.round = 7
    if (!blocked) this.traffic.advance(p.column, WATCH.patrolPace * dt, dt)
    for (const m of p.members) this.aim(m, placeIn(p.column, m.back))
    this.greet(p, dt, player)
  }

  private stepDrill(dt: number, player: PlayerAt | null): void {
    if (this.shift || this.posts.length === 0) {
      this.drill = -SCHEDULE.drillEvery
      return
    }
    this.drill += dt
    const members = this.guards.members
    if (player && this.drill > -1 && members.some((m) => this.distance(m, player) < WATCH.drillClear)) this.drill = -6
    if (this.drill < 0) return
    if (this.drill > DRILL_SECONDS + 1.5) {
      this.drill = -SCHEDULE.drillEvery
      return
    }
    members.forEach((m, i) => {
      const now = drillAt(this.drill, this.posts[i].rank)
      if (!now) return
      // Only shield and spear level their arms; torch and banner stand to.
      m.want = m.kind === 'guard' || now.action === 'salute' ? now.action : 'stand'
      m.wantTime = now.time
      if (i === 0 && now.step !== this.drillStep) {
        this.drillStep = now.step
        this.tell('stomp', this.site.gate, members.length)
      }
    })
  }

  // ---- the shift change

  private beginShift(): void {
    const { escort } = this.plan
    const ranks = this.posts.length / 2
    const { files } = GATE
    const outer = escort > 0 ? files.relief : files.alone
    // The first rank halts beside the first post, the officer goes one ahead.
    const length = GATE.spacing * ranks
    const inward = this.traffic.add('relief', this.wayIn, length, length, true)
    if (!this.traffic.claim(inward)) {
      this.traffic.remove(inward)
      return
    }
    this.called = false
    const member = (kind: SoldierKind, rank: number, aside: number): Member => {
      const m = this.recruit(kind)
      m.back = GATE.spacing * (rank + 1)
      m.aside = aside
      this.aim(m, placeIn(inward, m.back, aside))
      return this.enlist(m)
    }
    const officer = member('officer', -1, 0)
    // Looking out through the gate, a post's `side` 1 is on the left: the file with a negative `aside`.
    const taking = this.posts.map((p) => member(postKind(p.rank, this.watch.night), p.rank, -p.side * outer))
    const escorts: Member[] = [officer]
    for (let rank = 0; rank < escort; rank++) for (const side of [1, -1]) escorts.push(member('spear', rank, side * files.escort))
    this.shift = {
      step: 'muster', time: 0, watch: this.watch, inward, homeward: null, escort: escorts, taking,
      relief: { members: [...escorts, ...taking], saluted: Infinity, met: false },
    }
    this.tell('shift-begins', officer, this.shift.relief.members.length)
  }

  private stepShift(s: Shift, dt: number, player: PlayerAt | null): void {
    s.time += dt
    const seconds = SHIFT_SECONDS[s.step]
    // The head stops one gap ahead of the first post's rank.
    const end = this.wayIn.length - (GATE.first - GATE.spacing)
    let done = seconds !== null && s.time >= seconds
    const column = s.homeward ?? s.inward
    if (s.step === 'march-in' || s.step === 'march-home') {
      const head = placeIn(column, -1.2)
      const inWay = player !== null && Math.abs(head.y - (player.y ?? 0)) < 2.5 && Math.hypot(head.x - player.x, head.z - player.z) < 1.5
      this.wait = inWay ? this.wait + dt : 0
      if (!inWay || this.wait > WATCH.halt) {
        const before = column.s
        const goal = s.step === 'march-in' ? end : this.wayHome.length
        this.traffic.advance(column, Math.min(WATCH.marchPace * dt, Math.max(0, goal - column.s)), dt)
        done = column.s >= goal - 1e-3
        this.step += column.s - before
        if (this.step > WATCH.stride / 2) {
          this.step -= WATCH.stride / 2
          this.tell('march-step', placeIn(column, column.length / 2), s.relief.members.length)
        }
      }
    }
    const going = s.homeward ? [...s.escort, ...this.oldGuard] : s.relief.members
    if (s.step === 'muster' || s.step === 'march-in' || s.step === 'march-home') {
      for (const m of going) this.aim(m, placeIn(column, m.back, m.aside))
    }
    if (s.step === 'salute') for (const m of [...s.taking, ...this.guards.members, s.escort[0]]) m.want = 'salute'
    if (s.step === 'dismiss') for (const m of going) m.leaving = true
    if (!done) return
    const next = nextStep(s.step)
    if (!next) {
      if (s.homeward) this.traffic.remove(s.homeward)
      this.shift = null
      this.oldGuard = []
      this.tell('shift-done', this.site.gate, this.posts.length)
      return
    }
    s.step = next
    s.time = 0
    this.enter(s, next)
  }

  private oldGuard: Member[] = []
  private wait = 0

  private enter(s: Shift, step: ShiftStep): void {
    const outer = s.escort.length > 1 ? GATE.files.relief : GATE.files.alone
    const post = (i: number, across: number, along: number, turn: number): void => {
      const p = this.posts[i]
      this.aim(s.taking[i], gateSpot(this.site, p.side * across, p.depth + along, turn * p.side))
    }
    const across = this.site.gateHalf - GATE.inset
    switch (step) {
      case 'face-off':
        s.taking.forEach((_, i) => post(i, across - GATE.faceOff, GATE.spacing / 2, Math.PI / 2))
        // The officer turns away from the gate and looks down the lines.
        this.aim(s.escort[0], gateSpot(this.site, 0, 1, Math.PI))
        break
      case 'salute':
        this.tell('stomp', this.site.gate, this.posts.length * 2)
        break
      case 'step-out':
        // The old guard walks out between the new one, to where the relief's files stood.
        this.guards.members.forEach((m, i) => {
          const p = this.posts[i]
          this.aim(m, gateSpot(this.site, p.side * outer, p.depth, Math.PI))
        })
        break
      case 'step-in':
        s.taking.forEach((_, i) => post(i, across, 0, -Math.PI / 2))
        break
      case 'form-up': {
        // Everybody about turn; the officer walks down the middle to the new head of the column.
        this.oldGuard = this.guards.members
        const ranks = this.posts.length / 2
        const length = GATE.spacing * ranks
        const home = this.traffic.add('old-guard', this.wayHome, this.wayIn.length - s.inward.s + length + GATE.spacing, length, true)
        this.traffic.handOver(s.inward, home)
        this.traffic.remove(s.inward)
        s.homeward = home
        const officer = s.escort[0]
        officer.back = 0
        for (const m of s.escort) if (m !== officer) [m.back, m.aside] = [length + GATE.spacing - m.back, -m.aside]
        this.oldGuard.forEach((m, i) => {
          const p = this.posts[i]
          m.back = GATE.spacing * (ranks - p.rank)
          m.aside = p.side * outer
        })
        for (const m of [...s.escort, ...this.oldGuard]) this.aim(m, placeIn(home, m.back, m.aside))
        // From here on the new guard is the guard, and the old one marches as the relief.
        const met = this.guards
        this.guards = { members: s.taking, saluted: s.relief.saluted, met: s.relief.met }
        s.relief = { members: [...s.escort, ...this.oldGuard], saluted: met.saluted, met: met.met }
        break
      }
    }
  }

  // ---- one soldier

  private move(m: Member, dt: number, player: PlayerAt | null): void {
    let tx = m.tx
    let tz = m.tz
    // Shoulders are turned past a player who does not move out of a patrol's way.
    if (player && this.distance(m, player) < 2) {
      const dx = m.tx - player.x
      const dz = m.tz - player.z
      const d = Math.hypot(dx, dz)
      if (d < 1.1 && m.going > 0.2) {
        const s = Math.sin(m.tyaw)
        const c = Math.cos(m.tyaw)
        // Files keep to the right, so there is more room on their left.
        const side = dx * c - dz * s > -0.15 ? 1 : -1
        const push = Math.min(0.62, 1.1 - d)
        tx += side * c * push
        tz -= side * s * push
      }
    }
    const dx = tx - m.x
    const dz = tz - m.z
    const d = Math.hypot(dx, dz)
    const go = Math.min(d, WATCH.topPace * dt)
    if (d > 1e-6) {
      m.x += (dx / d) * go
      m.z += (dz / d) * go
    }
    m.y += (m.ty - m.y) * Math.min(1, d < 1e-3 ? 1 : go / d)
    m.going += (go / dt - m.going) * Math.min(1, dt * 9)
    const walking = m.going > 0.22
    const face = walking && d > 0.02 ? Math.atan2(dx, dz) : m.tyaw
    m.yaw += clamp(turnTo(m.yaw, face), -WATCH.turn * dt, WATCH.turn * dt)

    let look = 0
    if (player && !m.leaving && this.distance(m, player) < WATCH.notice) {
      const at = turnTo(m.yaw, Math.atan2(player.x - m.x, player.z - m.z))
      if (Math.abs(at) < 2.1) look = clamp(at, -1.05, 1.05)
    }
    m.look += (look - m.look) * Math.min(1, dt * 5)

    const action: SoldierAction = walking ? (m.want === 'salute' ? 'walk-salute' : 'walk') : m.want
    if (action !== m.action) {
      m.before = m.action
      m.beforePhase = m.phase
      const both = action.startsWith('walk') && m.action.startsWith('walk')
      m.action = action
      m.blend = 0
      if (!both) m.phase = action === 'stand' ? m.seed : 0
    }
    m.blend = Math.min(1, m.blend + dt / 0.26)
    if (walking) {
      m.phase = (m.phase + go / WATCH.stride) % 1
      if (m.before.startsWith('walk')) m.beforePhase = m.phase
    } else if (m.action === 'thrust') m.phase = clamp(m.wantTime / THRUST_SECONDS, 0, 0.999)
    else m.phase = (m.phase + dt / STAND_SECONDS) % 1
    m.shown = clamp(m.shown + ((m.leaving ? -1 : 1) * dt) / WATCH.fade, 0, 1)
  }
}
