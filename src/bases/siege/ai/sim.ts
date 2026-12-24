// A whole siege without a screen, only for testing the two commanders against each other: lanes as lengths, squads as
// pooled health. Soldiers, turrets, shields and the wall follow EB 3.1's numbers. Not the game's siege, and not exported
// from index.ts.
import { clamp, makeRng } from '../../core/index.ts'
import type { StanceId } from '../../war-gate/index.ts'
import { AttackCommander } from './attacker.ts'
import { DefendCommander } from './defender.ts'
import { FORECAST } from './forecast.ts'
import { YARD, type AttackRequest, type GuardView, type LaneView, type SiegeView, type SquadView, type TurretView } from './types.ts'

type Mutable<T> = { -readonly [K in keyof T]: T[K] }

const TICK = 1 / 8
const SIM = {
  outer: 240,
  inner: 180,
  soldier: 100,
  /** A guard squad. */
  guard: { hp: 450, dps: 22.5 },
  shield: { lasts: 14, recovers: 20 },
  /** Seconds a guard squad takes to another post. */
  move: { yard: 3, lane: 7 },
  trapDamage: 150,
  /** A channeling squad does not defend itself. */
  exposed: 1.6,
  /** Guards always inside, beside the squads. */
  innerGuards: 4,
  capture: 15,
  /** Shield March's cool-down (EB 3.10). */
  marchWait: 20,
}

export interface SimSetup {
  seed: number
  attack: number
  defend: number
  /** The player's own choice, kept by the auto-defence. */
  stance?: StanceId
  squads?: number
  guards?: number
}

export interface SimResult {
  winner: 'attacker' | 'defender'
  reason: 'captured' | 'troops-lost' | 'time-up'
  breached: string | null
  seconds: number
  survivors: number
  /** The longest time in which nobody walked, struck or fell. */
  idle: number
  /** Orders given, by command. */
  orders: Record<string, number>
  breaches: number
  stance: StanceId
  moves: number
  focuses: number
  traps: string[]
}

interface Squad extends Mutable<SquadView> {
  goal: string
  /** Metres still to cross to the goal lane. */
  cross: number
  charge: number
  power: number
}
interface Guard extends Mutable<GuardView> {
  walk: number
}

export function simulateSiege(o: SimSetup): SimResult {
  const rng = makeRng(o.seed)
  const vary = (n: number, by = 0.2): number => n * (1 + (rng() * 2 - 1) * by)
  const lanes: Mutable<LaneView>[] = [
    { id: 'left', section: 'weak-left', length: vary(95), traps: 0 },
    { id: 'center', section: 'gate', length: vary(80), traps: 0 },
    { id: 'right', section: 'weak-right', length: vary(115), traps: 0 },
  ]
  const sections = lanes.map((l) => ({ id: l.section, hp: vary(2600, 0.3) }))
  const turrets: Mutable<TurretView>[] = []
  for (const l of lanes) {
    const n = 1 + Math.floor(rng() * 3)
    for (let i = 0; i < n; i++) turrets.push({ id: `${l.id}-${i}`, lanes: [l.id], hp: 380, dps: 12, range: 55 })
  }
  const squads: Squad[] = Array.from({ length: o.squads ?? 4 }, (_, i) => ({
    id: `s${i}`, lane: null, goal: '', cross: 0, left: 100, hp: 6 * SIM.soldier, dps: 36, siege: i % 2 ? 44 : 30, speed: 3.5,
    shielded: false, breaching: false, charge: 1, power: 6 * SIM.soldier,
  }))
  const guards: Guard[] = Array.from({ length: o.guards ?? 2 }, (_, i) => ({
    id: `g${i}`, post: YARD, ready: true, out: false, hp: SIM.guard.hp, dps: SIM.guard.dps, walk: 0,
  }))
  const view: Mutable<SiegeView> = {
    stage: 'outer', timeLeft: SIM.outer, lanes, sections, turrets, squads, guards, heroUp: true,
    rules: { marchSpeed: 0.6, marchTaken: 0.25, underWall: 0.4, cover: 0.6, turretReach: 20, breach: 1.8 },
  }
  const R = view.rules
  const orders: Record<string, number> = {}
  const full = { guard: SIM.guard.dps / SIM.guard.hp, dps: 36 / (6 * SIM.soldier) }
  let clock = 0
  let marchAt = -Infinity
  let target: string | null = null
  let focus: string | null = null
  let breaches = 0
  let moves = 0
  let focuses = 0

  const send = (lane: string, shielded: boolean): void => {
    for (const s of squads) {
      if (s.hp <= 0) continue
      const to = lanes.findIndex((l) => l.id === lane)
      if (s.lane === null) s.left = lanes[to].length
      else if (s.goal !== lane) s.cross = Math.abs(lanes.findIndex((l) => l.id === s.goal) - to) * FORECAST.crossing
      s.goal = lane
      if (s.cross === 0) s.lane = lane
      s.shielded = shielded && s.charge > 0.35
    }
  }
  const attacker = new AttackCommander({
    issue(r: AttackRequest) {
      if (r.command === 'shield-march') {
        if (clock - marchAt < SIM.marchWait) return { ok: false, wait: SIM.marchWait - (clock - marchAt) }
        marchAt = clock
      }
      orders[r.command] = (orders[r.command] ?? 0) + 1
      target = null
      if (r.command === 'shield-march') send(r.lane!, true)
      else if (r.command === 'flank-left') send('left', false)
      else if (r.command === 'flank-right') send('right', false)
      else if (r.command === 'attack-wall') send(lanes.find((l) => l.section === r.target)!.id, false)
      else if (r.command === 'focus-turrets') {
        target = r.target!
        send(turrets.find((t) => t.id === target)!.lanes[0], false)
      }
      return { ok: true }
    },
    breach(id, section) {
      squads.find((s) => s.id === id)!.breaching = section !== null
      if (section !== null) breaches++
    },
  }, { trophies: o.attack, seed: o.seed * 2 + 1 })
  const defender = new DefendCommander({
    deploy(id, post, out) {
      const g = guards.find((x) => x.id === id)!
      if (g.post !== post) {
        g.walk = g.post === YARD ? SIM.move.yard : SIM.move.lane
        g.ready = false
        moves++
      }
      g.post = post
      g.out = out
    },
    focus(id) {
      focus = id
      focuses++
    },
  }, { trophies: o.defend, seed: o.seed * 2 + 2 })

  const spots = lanes.flatMap((l) => [0, 1].map((i) => ({ id: `trap-${l.id}-${i}`, lane: l.id })))
  const plan = defender.prepare(view, spots, 3, o.stance)
  const armed = new Map(spots.filter((s) => plan.traps.includes(s.id)).map((s) => [s.id, s.lane]))

  const hurt = (s: Squad, damage: number): void => {
    s.hp = Math.max(0, s.hp - damage)
    s.dps = full.dps * s.hp
    s.siege = (Number(s.id.slice(1)) % 2 ? 44 : 30) * (s.hp / s.power)
  }
  let idle = 0
  let worst = 0
  let print = ''
  let breached: string | null = null
  let capture = 0
  let inner = SIM.innerGuards * SIM.soldier
  const alive = (): Squad[] => squads.filter((s) => s.hp > 0)
  const end = (reason: SimResult['reason']): SimResult => ({
    winner: reason === 'captured' ? 'attacker' : 'defender', reason, breached, seconds: clock,
    survivors: alive().reduce((n, s) => n + s.hp, 0) / (squads.length * 6 * SIM.soldier),
    idle: worst, orders, breaches, stance: plan.stance, moves, focuses, traps: plan.traps,
  })

  for (;;) {
    clock += TICK
    view.timeLeft -= TICK
    attacker.step(TICK, view)
    defender.step(TICK, view)
    for (const g of guards) {
      g.walk = Math.max(0, g.walk - TICK)
      g.ready = g.walk === 0
      g.dps = full.guard * g.hp
    }
    if (view.stage === 'outer') {
      for (const t of turrets) {
        if (t.hp <= 0) continue
        const can = squads.filter((s) => s.hp > 0 && s.lane !== null && t.lanes.includes(s.lane) && s.left <= t.range)
        const s = can.find((x) => x.id === focus) ?? can.sort((a, b) => a.left - b.left)[0]
        if (s) hurt(s, t.dps * TICK * (s.shielded ? R.marchTaken : s.left <= 0 ? R.underWall : 1))
      }
      for (const s of alive()) {
        s.charge = clamp(s.charge + (s.shielded ? -TICK / SIM.shield.lasts : TICK / SIM.shield.recovers), 0, 1)
        if (s.charge === 0 || s.left <= 0) s.shielded = false
        const pace = s.speed * (s.shielded ? R.marchSpeed : 1) * TICK
        const foes = guards.filter((g) => g.hp > 0 && g.ready && g.post === s.lane && s.left <= (g.out ? FORECAST.meetAt : 0))
        const gun = turrets.find((t) => t.id === target && t.hp > 0)
        if (s.lane === null) continue
        if (s.cross > 0) {
          s.cross = Math.max(0, s.cross - pace)
          if (s.cross === 0) s.lane = s.goal
        } else if (foes.length && !s.breaching) foes[0].hp = Math.max(0, foes[0].hp - s.dps * TICK * (foes[0].out ? 1 : R.cover))
        else if (gun && s.left <= R.turretReach) gun.hp = Math.max(0, gun.hp - s.siege * TICK)
        else if (s.left > 0) {
          s.left = Math.max(0, s.left - pace)
          if (s.left < 50) {
            for (const [id, lane] of armed) {
              if (lane !== s.lane) continue
              armed.delete(id)
              hurt(s, SIM.trapDamage)
              break
            }
          }
        } else {
          const wall = sections.find((x) => x.id === lanes.find((l) => l.id === s.lane)!.section)!
          wall.hp = Math.max(0, wall.hp - s.siege * TICK * (s.breaching ? R.breach : 1))
        }
      }
      for (const g of guards) {
        if (g.hp <= 0 || !g.ready) continue
        const s = squads.find((x) => x.hp > 0 && x.lane === g.post && x.left <= (g.out ? FORECAST.meetAt : 0))
        if (s) hurt(s, g.dps * TICK * (s.breaching ? SIM.exposed : 1))
      }
      const down = sections.find((s) => s.hp <= 0)
      if (down) {
        breached = down.id
        view.stage = 'inner'
        view.timeLeft = SIM.inner
        for (const s of squads) s.shielded = s.breaching = false
      }
    } else {
      const troops = alive().reduce((n, s) => n + s.dps, 0)
      const g = guards.find((x) => x.hp > 0)
      const blow = guards.reduce((n, x) => n + x.dps, 0) + inner * full.guard
      const s = alive().find((x) => x.id === focus) ?? alive()[0]
      if (g || inner > 0) {
        if (g) g.hp = Math.max(0, g.hp - troops * TICK)
        else inner = Math.max(0, inner - troops * TICK)
        if (s) hurt(s, blow * TICK)
      } else capture += TICK
    }
    const now = [capture, inner, ...sections.map((x) => x.hp), ...turrets.map((x) => x.hp), ...guards.map((x) => x.hp),
      ...squads.flatMap((x) => [x.hp, x.left, x.cross])].map((n) => n.toFixed(2)).join()
    idle = now === print ? idle + TICK : 0
    print = now
    worst = Math.max(worst, idle)
    if (!alive().length) return end('troops-lost')
    if (capture >= SIM.capture) return end('captured')
    if (view.timeLeft <= 0) return end('time-up')
  }
}
