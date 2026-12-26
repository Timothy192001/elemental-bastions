// A whole siege, both stages: the one place where the siege's modules meet. Pure, so the computer can play it against
// itself without a screen (match.test.ts, simulate.ts); the game draws what stands in here and feeds it the player.
//
// Order of a tick outside the walls: orders, squads on their way, traps, breaches (a tornado turns shots before they fly),
// turrets, counter-fire, blows, walls. Inside, `siege/inner` is the truth and this only places its soldiers.
import { clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { getBuildingStats } from '../../economy/upgrades/index.ts'
import { troopTotal } from '../../army/roster/index.ts'
import { AttackCommander, DefendCommander, YARD } from '../../siege/ai/index.ts'
import { makeCommander, issueCommand, stepCommands, type CommandId, type CommandRequest, type CommandResult, type CommandScene, type CommandSquad, type CommandTarget, type Commander } from '../../siege/commands/index.ts'
import { SIEGE, type SiegePhase, type SiegeSide } from '../../siege/core/index.ts'
import { blastTurrets, drainEvents, focusTurret, makeCounterFire, stepCounterFire, type CounterField, type CounterFire, type CounterSquad } from '../../siege/counter-fire/index.ts'
import { fireOn, makeFlameBreach, stepFlameBreach, type FlameBreach } from '../../siege/breach/flame/index.ts'
import { galeHoldsSquad, galeSpot, makeGaleBreach, startGaleBreach, stepGaleBreach, type GaleBreach } from '../../siege/breach/gale/index.ts'
import { makeStoneBreach, startStoneBreach, stepStoneBreach, stopStoneBreach, type StoneBreach } from '../../siege/breach/stone/stone-breach.ts'
import { TIDE_BREACH, makeTideBreach, startTideBreach, stepTideBreach, type TideBreach } from '../../siege/breach/tide/index.ts'
import { DEPLOY_PROBLEM_TEXT, defenseBudget, deploySquad, loseWall, makeLaneDefense, recallSquad, squadOf, syncSquad, takeOrders, type LaneDefense } from '../../siege/defense/lanes/index.ts'
import { DefenseStances, STANCE_PROBLEMS, StanceAi, gateSite, type DefenseScene } from '../../siege/defense/stances/index.ts'
import { TRAP_PROBLEM_TEXT, makeTrapField, placeTrap, stepTraps, trapLimit, trapProblem, trapSpeed, type TrapEvent, type TrapField, type TrapKind } from '../../siege/defense/traps/index.ts'
import { LANE_IDS, findRoute, type LaneId } from '../../siege/field/index.ts'
import { GARRISON, INNER, callReserve, canCallReserve, createInner, orderUnit, stepInner, strike as strikeInner, takeEvents, zoneState, type InnerState, type InnerUnit } from '../../siege/inner/index.ts'
import { ShieldMarch, absorbShare, marchSpeed } from '../../siege/shield-march/march.ts'
import { SiegeSquads, isFit, slotOf, slotSpot, type Soldier, type Squad } from '../../siege/squads/index.ts'
import { damageTurret, makeTurret, makeTurretField, squadMotion, stepTurrets, type SiegeSquad, type TurretField } from '../../siege/turrets/index.ts'
import { hitWall, stepWalls, wallBlocks, wallPart, type BreachOpening, type SiegeWalls, type WallEvent } from '../../siege/walls/index.ts'
import type { StanceId } from '../../war-gate/index.ts'
import type { SiegeHeard } from '../../siege/audio/index.ts'
import { CHAMPION, hurtChampion, makeChampion, swingChampion, walkChampion, type Champion } from './champion.ts'
import { FACE, PART_OF, buildingBoxes, sectionOf, siegeGround, turned, worldWalls, type SiegeGround } from './ground.ts'
import { TROOPS, companies, count, lose, stacks, type Company, type Kit } from './troops.ts'
// (../../siege/shield-march and /breach/stone hand out their pictures too, which node cannot read: their rules come straight)
import type { Figure, Happened, HeroTarget, HeroView, MatchOptions, MatchResult } from './types.ts'

export const MATCH = {
  /** Longest step. */
  tick: 0.05,
  /** Soldiers' pace, and how much quicker than its own rules a Shield March is played: it has 240 s for its road. */
  speed: 4,
  march: 2.6,
  /** Squads turn on foes this near; defenders do not follow further than `leash` from their post. */
  notice: 9,
  leash: 13,
  /** A shield's strength for each soldier's health behind it, and seconds to mend a broken one. */
  shield: { pool: 0.8, mend: 20, raiseAt: 0.35, beset: 5 },
  /** Battering: what a crew does to a gate no channeling opens, against its plain blows. */
  ram: 1.8,
  /** Stone's breach is for stone walls (a gate is timber): there its hands and hammers have to do. */
  stoneRam: 2.8,
  /** How near its section a squad begins to breach, and how fast its soldiers take their places. */
  breachAt: 9,
  toPlace: 5,
  stamina: { max: 100, back: 6 },
  /** A player's squads with nothing to do look for work this often. */
  idle: 3,
  /** The computer looks at the siege this often. */
  look: 0.25,
  /** Blows on the hero by a soldier. */
  onHero: 6,
  /** Hero's blows on walls and turrets. */
  siege: 2.2,
  /** Turrets by level: how many stand, and what a level adds. */
  turrets: { from: 3, perLevel: 1 / 3, hp: 0.05, base: 0.45, damage: 0.03, rate: 0.02, range: 0.01 },
  /** Attackers' health outside: they walk 90 m under fire before they strike. */
  assault: 1.8,
  /** The Outer Walls' numbers were made for single blows; against whole squads their growth is softened by this. */
  walls: 0.45,
  /** The base's strength inside the walls, a level. */
  inner: 0.02,
  /** Guards inside when the wall falls, at most; the rest are its relief. */
  inside: 14,
  bodies: 5,
} as const

/** Ids for the hero's blows. */
const AT = { turret: 100_000, part: 110_000, barrier: 120_000, unit: 200_000, inner: 300_000, core: 310_000, champion: 320_000 } as const

interface Body extends Kit { cool: number; swing: number; lift: number }
interface Band {
  id: string
  q: Squad
  men: Company['men']
  bodies: Map<number, Body>
  /** Its health together for the turrets, and what is still to be handed on to its soldiers. */
  proxy: SiegeSquad
  owed: number
  /** Attackers: the shield, what is left of it, and whether it is mending. */
  march: ShieldMarch
  pool: number
  poolMax: number
  broken: boolean
  /** The section it channels a breach on. */
  channel: string | null
  /** Where it was last sent, so an order is not given twice. */
  goal: { x: number; z: number } | null
  chasing: boolean
  onWall: boolean
}
interface InnerBody { x: number; z: number; yaw: number; pace: number; fig: Figure }

const d2 = (ax: number, az: number, bx: number, bz: number): number => Math.hypot(ax - bx, az - bz)
const centreOf = (q: Squad, out = { x: 0, z: 0 }): { x: number; z: number } => {
  out.x = out.z = 0
  for (const s of q.members) {
    out.x += s.x / q.members.length
    out.z += s.z / q.members.length
  }
  return out
}

/** The traps module's kinds by the names the field and the HUD use: the pit is the base's own, the others are shared. */
export function trapOf(id: string, faction: FactionId): TrapKind {
  if (id === 'cinder-cache') return 'lava-pit'
  if (id === 'bramble-snare') return 'frost-snare'
  return faction === 'gale' ? 'wind-mine' : 'stone-spikes'
}

export class SiegeMatch {
  readonly o: MatchOptions
  readonly ground: SiegeGround
  phase: SiegePhase = 'intro_cutscene'
  /** Seconds in this phase. */
  t = 0
  stage1Time = 0
  stage2Time = 0
  result: MatchResult | null = null
  hero: HeroView | null = null
  /** Damage on the player's hero, for the game to deal. */
  onHero: (damage: number, x: number, z: number, knock: number) => void = () => {}
  /** A blow on a part of the wall, before what comes of it is told in `events`. */
  onWall: (part: string, element: FactionId | null) => void = () => {}
  readonly events: Happened[] = []

  readonly army: SiegeSquads
  readonly bands = new Map<string, Band>()
  /** Squads that still wait outside, and everybody who marched with each side. */
  readonly waiting: Company[] = []
  readonly garrison: Kit[] = []
  private readonly gone: Record<SiegeSide, Kit[]> = { attacker: [], defender: [] }
  private readonly all: Record<SiegeSide, Kit[]> = { attacker: [], defender: [] }

  readonly walls: SiegeWalls
  readonly turrets: TurretField
  private readonly turretBase: { damage: number; fireRate: number; range: number }[]
  readonly counter: CounterFire = makeCounterFire()
  private readonly counterField: CounterField
  readonly commander: Commander
  readonly scene: { -readonly [K in keyof CommandScene]: CommandScene[K] }
  readonly lanes: LaneDefense
  readonly stances: DefenseStances
  readonly traps: TrapField<number>
  readonly flame: FlameBreach
  readonly stone: StoneBreach = makeStoneBreach()
  readonly gale: GaleBreach = makeGaleBreach()
  readonly tide: TideBreach = makeTideBreach()
  stamina: number = MATCH.stamina.max
  readonly champions: Champion[] = []
  opening: BreachOpening | null = null
  inner: InnerState | null = null
  private innerBodies = new Map<string, { men: Kit[]; bodies: InnerBody[] }>()
  private innerDead: Figure[] = []
  /** Changes whenever the solid things do. */
  solidsKey = 0

  private readonly rng: Rng
  private readonly ai: { attack: AttackCommander | null; defend: DefendCommander | null; stance: StanceAi | null }
  private look = 0
  private nextKey = 50_000
  private readonly prev = new Map<number, { x: number; z: number }>()
  private readonly buildings: ReturnType<typeof buildingBoxes>
  private readonly turretLanes: Map<string, string[]>
  private readonly figs = new Map<number, Figure>()
  private readonly out: Figure[] = []
  private crew: { x: number; z: number; soldiers: Soldier[]; section: string } | null = null

  constructor(o: MatchOptions) {
    this.o = o
    this.rng = makeRng(o.seed)
    this.ground = siegeGround(o.defender, o.seed)
    const f = this.ground.field
    this.buildings = buildingBoxes(this.ground.layout)
    this.army = new SiegeSquads({ collide: (s) => this.collide(s, s.radius, this.sideOf(s) === 'attacker') }, o.steering)
    const first = getBuildingStats('outer-walls', 1).hp
    const wall = getBuildingStats('outer-walls', o.wallLevel)
    this.walls = worldWalls(o.defender, { hp: first * (wall.hp / first) ** MATCH.walls, breachResistance: wall.breachResistance * MATCH.walls })
    this.flame = makeFlameBreach(this.walls.parts)

    // the turrets: the pair over the gate first, then outward
    const n = o.turretLevel - 1
    const T = MATCH.turrets
    const stands = [...f.turrets].sort((a, b) => Math.abs(a.x) - Math.abs(b.x) || b.x - a.x).slice(0, Math.min(6, Math.floor(T.from + n * T.perLevel)))
    const scale = { hp: 1 + T.hp * n, damage: T.base * (1 + T.damage * n), fireRate: 1 + T.rate * n, range: 1 + T.range * n }
    this.turrets = makeTurretField(stands.map((t) => makeTurret(t.id, o.defender, { x: t.x, y: t.height, z: t.z }, scale)))
    this.turretBase = this.turrets.turrets.map((t) => ({ damage: t.damage, fireRate: t.fireRate, range: t.range }))
    this.turretLanes = new Map(this.turrets.turrets.map((t) => {
      const near = LANE_IDS.filter((l) => f.lanes[l].line.some((p) => d2(p.x, p.z, t.x, t.z) < t.range))
      return [t.id, near]
    }))
    this.counterField = {
      turrets: this.turrets.turrets,
      damage: (id, amount) => this.hurtTurret(id, amount),
      sees: o.sees ?? ((ax, _ay, az, bx, _by, bz) => !f.obstacles.some((r) => r.kind === 'ridge' && crosses(ax, az, bx, bz, r))),
    }

    // the two armies
    const attack = companies(o.attackers, 'a', TROOPS.least + 12)
    const defend = companies(o.defenders, 'd', TROOPS.least - 6)
    for (const c of attack) this.all.attacker.push(...c.men)
    for (const c of defend) this.all.defender.push(...c.men)
    this.waiting.push(...attack.splice(TROOPS.squads))
    for (const c of defend.splice(TROOPS.guards)) this.garrison.push(...c.men)
    attack.forEach((c, i) => this.join('attacker', c, (i - (attack.length - 1) / 2) * 9, f.camp.maxZ + 5, 0))

    this.lanes = makeLaneDefense(f, defend.map((c) => ({ id: c.id, order: c.order, troops: stacks(c.men) })), Math.max(defenseBudget(Math.round((o.wallLevel + o.turretLevel) / 2)), 30))
    for (const c of defend) {
      const at = squadOf(this.lanes, c.id)!.muster
      this.join('defender', c, at.x, at.z, Math.PI)
    }

    const level = Math.round((o.wallLevel + o.turretLevel) / 2)
    if (o.player !== 'attacker') this.champions.push(makeChampion('attacker', 0, f.camp.maxZ + 8, 0, level))
    if (o.player !== 'defender') this.champions.push(makeChampion('defender', 0, FACE + 9, Math.PI, level))

    this.commander = makeCommander({
      nodes: f.waypoints, edges: f.edges, lanes: LANE_IDS.map((id) => f.lanes[id]),
      rally: f.waypoints.filter((w) => w.kind === 'muster' || w.id.endsWith('-1')).map((w) => w.id),
      route: (from, to, closed) => findRoute(f, from, to, { closed }),
    })
    const out = { outX: 0, outZ: -1 }
    this.scene = {
      stage: 'closed',
      squads: [],
      sections: LANE_IDS.map((l) => ({ id: f.lanes[l].goal, x: f.lanes[l].line.at(-1)!.x, z: FACE, ...out, up: true })),
      turrets: this.turrets.turrets.map((t) => ({ id: t.id, x: t.x, z: FACE, ...out, up: true })),
      hero: null,
    }

    this.traps = makeTrapField(o.wallLevel)
    const attackHost = {
      issue: (r: CommandRequest) => this.command(r) as { ok: true } | { ok: false; wait: number },
      breach: (id: string, section: string | null) => {
        const b = this.bands.get(id)
        if (b) b.channel = section
      },
    }
    const defendHost = {
      deploy: (id: string, post: string, outside: boolean) => {
        if (post === YARD || !(LANE_IDS as readonly string[]).includes(post)) recallSquad(this.lanes, id)
        else this.send(id, post as LaneId, outside)
      },
      // (the turrets of EB 3.4 pick their own target)
      focus: () => {},
    }
    this.ai = {
      attack: o.player === 'attacker' ? null : new AttackCommander(attackHost, { trophies: o.trophies.attack, seed: o.seed * 2 + 1 }),
      defend: o.player === 'defender' ? null : new DefendCommander(defendHost, { trophies: o.trophies.defend, seed: o.seed * 2 + 2 }),
      stance: o.player === 'defender' ? null : new StanceAi(o),
    }
    let stance: StanceId = o.stance ?? 'lockdown'
    if (this.ai.defend) {
      const spots = f.traps.map((z) => ({ id: z.id, lane: z.lane }))
      const plan = this.ai.defend.prepare(this.view(), spots, trapLimit(o.wallLevel).total, o.stance)
      stance = plan.stance
      for (const id of plan.traps) {
        const z = f.traps.find((x) => x.id === id)!
        placeTrap(this.traps, f, trapOf(z.kind, o.defender), z.x, z.z, true)
      }
    }
    this.stances = new DefenseStances({ faction: o.defender, site: gateSite({ x: 0, z: FACE, outX: 0, outZ: -1, half: 5, thickness: 3 }), stance })
  }

  // ---- who is who ----

  private join(side: SiegeSide, c: Company, x: number, z: number, yaw: number): Band {
    const q = this.army.add({
      side: side === 'attacker' ? 'attack' : 'defend', faction: side === 'attacker' ? this.o.attacker : this.o.defender,
      size: c.men.length, x, z, yaw, speed: MATCH.speed, home: { x, z },
    })
    const bodies = new Map<number, Body>()
    q.members.forEach((s, i) => {
      const k = c.men[i]
      s.hp = s.maxHp = TROOPS.hp[k.tier] * (k.role === 'shieldbearer' ? TROOPS.bearer : 1) * (side === 'attacker' ? MATCH.assault : 1)
      bodies.set(s.id, { ...k, cool: this.rng() * TROOPS.every, swing: -1, lift: 0 })
    })
    const hp = q.members.reduce((n, s) => n + s.hp, 0)
    const b: Band = {
      id: c.id, q, men: c.men, bodies, owed: 0,
      proxy: { id: c.id, x, y: 0, z, vx: 0, vz: 0, radius: 2, hp, shield: 0 },
      march: new ShieldMarch(q.faction), pool: 0, poolMax: 0, broken: false,
      channel: null, goal: null, chasing: false, onWall: false,
    }
    b.poolMax = b.pool = hp * absorbShare(q.faction, q.size) * MATCH.shield.pool
    this.bands.set(c.id, b)
    return b
  }

  private sideOf(s: Soldier): SiegeSide {
    return this.army.squadOf(s)?.side === 'defend' ? 'defender' : 'attacker'
  }

  private *of(side: 'attack' | 'defend'): Generator<Band> {
    for (const b of this.bands.values()) if (b.q.side === side && b.q.members.length) yield b
  }

  private tell(from: Happened['from'], e: SiegeHeard | { type: string }): void {
    if (this.events.length < 400) this.events.push({ from, e: e as SiegeHeard })
  }

  get stage(): 'outer' | 'inner' | 'closed' {
    return this.phase === 'stage1_outer_siege' ? 'outer' : this.phase === 'stage2_inner_citadel' ? 'inner' : 'closed'
  }

  get timeLeft(): number {
    if (this.phase === 'stage1_outer_siege') return Math.max(0, SIEGE.stage1Limit - this.t)
    if (this.phase === 'stage2_inner_citadel') return Math.max(0, INNER.limit - (this.inner?.time ?? 0))
    return 0
  }

  // ---- orders ----

  begin(): void {
    if (this.phase === 'intro_cutscene') this.go('stage1_outer_siege')
  }

  private go(phase: SiegePhase): void {
    const from = this.phase
    this.phase = phase
    this.t = 0
    this.tell('siege', { type: 'phase', to: phase, ...{ from } } as SiegeHeard)
  }

  command(r: CommandRequest): CommandResult {
    if (this.stage === 'inner') return this.commandInside(r)
    this.readScene()
    const res = issueCommand(this.commander, this.scene, r)
    if (res.ok) {
      if (this.o.player === 'attacker') for (const id of res.squads) this.told.set(id, r)
      if (this.o.player === 'attacker') this.last = r
      for (const id of res.squads) {
        const b = this.bands.get(id)
        if (b) b.channel = null
      }
      if (r.command === 'focus-turrets') {
        const at = r.target ?? this.commander.orders.get(res.squads[0])?.target?.id
        if (at) focusTurret(this.counter, this.counterField, at)
      } else if (!r.squads) focusTurret(this.counter, this.counterField, null)
    }
    return res
  }

  /** What the player last told each squad, and anybody. */
  private readonly told = new Map<string, CommandRequest>()
  private last: CommandRequest | null = null
  private idleT = 0

  /**
   * A player has a fight of their own: a squad does not stand about for want of a word. One that comes up from the
   * reserve does as the last order said; one that has carried its order to attack out goes for the wall.
   */
  private carryOn(dt: number): void {
    if (this.o.player !== 'attacker' || !this.last || this.stage !== 'outer') return
    this.idleT += dt
    if (this.idleT < MATCH.idle) return
    this.idleT = 0
    for (const s of this.scene.squads) {
      const o = this.commander.orders.get(s.id)
      if (o && o.task !== 'hold') continue
      const mine = this.told.get(s.id)
      const r = mine ?? this.last
      if (r.command === 'regroup' || r.command === 'scatter' || (mine && r.command === 'follow-hero')) continue
      const again: CommandRequest = mine ? { command: 'attack-wall', squads: [s.id] } : { ...r, squads: [s.id] }
      const res = issueCommand(this.commander, this.scene, again)
      if (!res.ok && !mine) issueCommand(this.commander, this.scene, { command: 'attack-wall', squads: [s.id] })
      this.told.set(s.id, again)
    }
  }

  /** Inside the walls an order is a place to go. */
  private commandInside(r: CommandRequest): CommandResult {
    const s = this.inner!
    const units = s.units.filter((u) => u.side === 'attacker' && u.soldiers > 0 && (!r.squads || r.squads.includes(u.id)))
    if (!units.length) return { ok: false, reason: 'no-squads', wait: 0 }
    const near = this.hero ? [...s.zones].filter((z) => z.open).sort((a, b) => d2(turned(a.x), turned(a.z), this.hero!.x, this.hero!.z) - d2(turned(b.x), turned(b.z), this.hero!.x, this.hero!.z))[0] : null
    const to: Partial<Record<CommandId, Parameters<typeof orderUnit>[2]>> = { regroup: 'gate-court', scatter: 'auto', 'follow-hero': near?.id ?? 'auto', 'attack-wall': 'auto', 'shield-march': 'auto' }
    const order = to[r.command]
    if (!order) return { ok: false, reason: 'not-now', wait: 0 }
    for (const u of units) orderUnit(s, u.id, order)
    return { ok: true, squads: units.map((u) => u.id) }
  }

  /** The defender's words for `why not`, or null when the squad is on its way. */
  send(id: string, lane: LaneId, outside?: boolean): string | null {
    if (this.stage === 'inner') return 'The fight is inside the walls now.'
    const q = squadOf(this.lanes, id)
    if (!q) return DEPLOY_PROBLEM_TEXT['unknown-squad']
    const ranged = q.troops.reduce((n, t) => n + (t.role === 'ranged' ? t.count : 0), 0)
    const first = outside ?? (this.stances.stance === 'sally' && ranged * 2 < q.troops.reduce((n, t) => n + t.count, 0)) ? 'road' : 'wall'
    let why = deploySquad(this.lanes, id, lane, first)
    if (why === 'lane-full') why = deploySquad(this.lanes, id, lane, first === 'road' ? 'wall' : 'road')
    return why && DEPLOY_PROBLEM_TEXT[why]
  }

  recall(id: string): void {
    recallSquad(this.lanes, id)
  }

  setStance(stance: StanceId): string | null {
    const why = this.stances.order(stance)
    return why && STANCE_PROBLEMS[why]
  }

  /** Lays a trap at the first free place down this road; else why not. */
  layTrap(id: string, lane: LaneId): string | null {
    const f = this.ground.field
    const kind = trapOf(id, this.o.defender)
    let why: ReturnType<typeof trapProblem> = 'blocked'
    for (const at of this.trapPlaces(lane)) {
      why = trapProblem(this.traps as unknown as TrapField, f, kind, at.x, at.z)
      if (!why && placeTrap(this.traps as unknown as TrapField, f, kind, at.x, at.z).ok) return null
      if (why === 'limit' || why === 'kind-limit') break
    }
    return TRAP_PROBLEM_TEXT[why ?? 'blocked']
  }

  /** The middle of a road from the wall outward, the field's own trap places first. */
  private *trapPlaces(lane: LaneId): Generator<{ x: number; z: number }> {
    const f = this.ground.field
    for (const z of f.traps) if (z.lane === lane) yield z
    const line = f.lanes[lane].line
    for (let i = line.length - 1; i > 0; i--) for (let k = 0; k < 6; k++) {
      const u = (k + 0.5) / 6
      yield { x: line[i].x + (line[i - 1].x - line[i].x) * u, z: line[i].z + (line[i - 1].z - line[i].z) * u }
    }
  }

  trapStock(): Record<'sinkpit' | 'bramble-snare' | 'cinder-cache', number> {
    const most = trapLimit(this.o.wallLevel)
    const left = most.total - this.traps.traps.length
    const of = (id: string): number => {
      const kind = trapOf(id, this.o.defender)
      return this.stage === 'outer' ? Math.max(0, Math.min(left, most.each - this.traps.traps.filter((t) => t.kind === kind).length)) : 0
    }
    return { sinkpit: of('sinkpit'), 'bramble-snare': of('bramble-snare'), 'cinder-cache': of('cinder-cache') }
  }

  retreat(): void {
    if (!this.result) this.end(this.o.player === 'defender' ? 'attacker' : 'defender', 'retreat')
  }

  // ---- the solid world ----

  /** Pushes a body out of whatever it may not stand in. */
  collide(p: { x: number; z: number }, r: number, attacker: boolean): void {
    const f = this.ground.field
    p.x = clamp(p.x, f.bounds.minX + r, f.bounds.maxX - r)
    p.z = Math.max(p.z, f.bounds.minZ + r)
    if (p.z < FACE + 4) for (const o of f.obstacles) {
      if (o.kind === 'tower') continue
      const ex = o.b.x - o.a.x
      const ez = o.b.z - o.a.z
      const u = clamp(((p.x - o.a.x) * ex + (p.z - o.a.z) * ez) / (ex * ex + ez * ez || 1), 0, 1)
      const dx = p.x - o.a.x - ex * u
      const dz = p.z - o.a.z - ez * u
      const d = Math.hypot(dx, dz)
      const need = o.radius + r
      if (d >= need) continue
      p.x += d > 1e-6 ? (dx / d) * (need - d) : need
      p.z += d > 1e-6 ? (dz / d) * (need - d) : 0
    }
    if (attacker && this.stage !== 'inner' && p.z > FACE - r) p.z = FACE - r
    if (this.stage === 'inner' || p.z > FACE + 3) for (const b of this.buildings) push(p, b, r)
  }

  // ---- a tick ----

  step(seconds: number): void {
    let left = Math.min(seconds, 0.25)
    while (left > 1e-6 && !this.result) {
      const dt = Math.min(MATCH.tick, left)
      left -= dt
      this.t += dt
      if (this.phase === 'stage1_outer_siege') this.outer(dt)
      else if (this.phase === 'breach_transition') this.pause(dt)
      else if (this.phase === 'stage2_inner_citadel') this.inside(dt)
    }
  }

  private readScene(): void {
    const squads: CommandSquad[] = []
    for (const b of this.of('attack')) {
      // (a squad is where its leader is, a march where its shield is; one that channels is where it was sent)
      const at = b.march.up ? b.march : this.held(b) ? this.commander.orders.get(b.id) ?? b.proxy : b.q.members[0]
      squads.push({ id: b.id, x: at.x, z: at.z, soldiers: b.q.members.length })
    }
    this.scene.squads = squads
    this.scene.stage = this.stage
    for (const s of this.scene.sections as unknown as { id: string; up: boolean }[]) s.up = (wallPart(this.walls, PART_OF[s.id])?.hp ?? 0) > 0
    this.turrets.turrets.forEach((t, i) => ((this.scene.turrets[i] as { up: boolean }).up = t.hp > 0))
    this.scene.hero = this.leader('attacker')
  }

  /** The hero of a side, whoever plays it. */
  leader(side: SiegeSide): HeroView | null {
    if (this.o.player === side) return this.hero
    return this.champions.find((c) => c.side === side) ?? null
  }

  private outer(dt: number): void {
    this.stage1Time += dt
    this.locate(dt)
    this.think(dt)
    this.readScene()
    for (const e of stepCommands(this.commander, this.scene, dt)) this.tell('commands', e)
    this.carryOn(dt)
    this.stepDefence(dt)
    for (const b of this.of('attack')) this.lead(b)
    for (const b of this.of('defend')) this.guide(b)
    this.walk(dt)
    this.stepTraps(dt)
    this.breach(dt)
    this.shoot(dt)
    this.blows(dt)
    this.stepChampions(dt)
    this.wallEvents(stepWalls(this.walls, dt))
    this.muster()
    if (this.phase === 'stage1_outer_siege' && !this.result && this.t >= SIEGE.stage1Limit) this.end('defender', 'time-up')
  }

  private locate(dt: number): void {
    for (const b of this.bands.values()) {
      if (!b.q.members.length) {
        b.proxy.hp = 0
        continue
      }
      const p = b.proxy
      const x = p.x
      const z = p.z
      centreOf(b.q, p)
      const k = Math.min(1, 6 * dt)
      p.vx += ((p.x - x) / dt - p.vx) * k
      p.vz += ((p.z - z) / dt - p.vz) * k
    }
  }

  private think(dt: number): void {
    if ((this.look -= dt) <= 0) {
      this.look = MATCH.look
      this.seen = this.view()
    }
    this.seen.timeLeft = this.timeLeft
    this.ai.attack?.step(dt, this.seen)
    this.ai.defend?.step(dt, this.seen)
    // a player's squads breach whatever they were sent against, as soon as they stand there
    if (this.o.player === 'attacker') for (const b of this.of('attack')) {
      const o = this.commander.orders.get(b.id)
      b.channel = o?.task === 'attack' && o.target?.kind === 'section' ? o.target.id : null
    }
  }

  private seen!: ReturnType<SiegeMatch['view']>

  /** The siege as the two commanders reckon with it. */
  view() {
    const f = this.ground.field
    const inside = this.inner
    const lanes = LANE_IDS.map((id) => {
      const line = f.lanes[id].line
      let length = 0
      for (let i = 1; i < line.length; i++) length += d2(line[i].x, line[i].z, line[i - 1].x, line[i - 1].z)
      const mid = (t: { x: number; z: number }): boolean => line.some((p, i) => i > 0 && nearLine(t, line[i - 1], p) < f.lanes[id].halfWidth)
      return { id: id as string, section: f.lanes[id].goal, length, traps: this.traps?.traps.filter((t) => t.phase === 'armed' && mid(t)).length ?? 0 }
    })
    const squads = []
    if (inside) for (const u of inside.units) {
      if (u.side === 'attacker' && u.soldiers) squads.push({ id: u.id, lane: null, left: 0, hp: u.hp, dps: u.damage * u.soldiers, siege: u.damage * u.soldiers, speed: u.speed, shielded: false, breaching: false })
    }
    else for (const b of this.of('attack')) {
      let lane: string | null = null
      let left = 0
      let best = 14
      for (const l of lanes) {
        const line = f.lanes[l.id as LaneId].line
        for (let i = 1; i < line.length; i++) {
          const d = nearLine(b.proxy, line[i - 1], line[i])
          if (d >= best) continue
          best = d
          lane = l.id
          left = Math.max(0, FACE - 3 - b.proxy.z) * (l.length / (FACE - line[0].z))
        }
      }
      if (b.proxy.z < f.camp.maxZ + 3) lane = null
      const dps = this.dps(b)
      squads.push({
        id: b.id, lane, left, hp: b.q.members.reduce((n, s) => n + s.hp, 0), dps, siege: dps * 1.1, speed: b.q.speed || MATCH.speed,
        shielded: b.march.up, breaching: b.channel !== null,
      })
    }
    const guards = []
    if (inside) for (const u of inside.units) {
      if (u.side === 'defender' && u.soldiers) guards.push({ id: u.id, post: u.post === 'citadel' ? 'citadel' : YARD, ready: true, out: false, hp: u.hp, dps: u.damage * u.soldiers })
    }
    else for (const b of this.of('defend')) {
      const q = squadOf(this.lanes, b.id)
      guards.push({ id: b.id, post: q?.post ? (q.post.lane as string) : YARD, ready: q ? q.phase === 'holding' || q.phase === 'reserve' : true, out: q?.post?.line === 'road', hp: b.q.members.reduce((n, s) => n + s.hp, 0), dps: this.dps(b) })
    }
    return {
      stage: this.stage as 'outer' | 'inner' | 'closed', timeLeft: this.phase === 'intro_cutscene' ? SIEGE.stage1Limit : this.timeLeft, lanes, squads, guards,
      sections: lanes.map((l) => ({ id: l.section, hp: wallPart(this.walls, PART_OF[l.section])?.hp ?? 0 })),
      turrets: this.turrets.turrets.map((t) => ({ id: t.id, lanes: this.turretLanes?.get(t.id) ?? [], hp: t.hp, dps: t.damage * t.fireRate, range: t.range })),
      heroUp: !!this.leader('attacker')?.up,
      rules: { marchSpeed: marchSpeed(this.o.attacker, MATCH.speed * MATCH.march) / MATCH.speed, marchTaken: 1 - absorbShare(this.o.attacker, 6), underWall: 0.7, cover: TROOPS.behindWall, turretReach: 20, breach: 2.4 },
    }
  }

  private dps(b: Band): number {
    let n = 0
    for (const k of b.bodies.values()) n += (TROOPS.blow / TROOPS.every) * TROOPS.power[k.tier]
    return n
  }

  // ---- squads on their way ----

  private sendTo(b: Band, x: number, z: number, yaw?: number, shape?: 'line' | 'wedge'): void {
    if (b.goal && d2(b.goal.x, b.goal.z, x, z) < 0.4) return
    // (a squad that breaks falls back to the last place on its road, not all the way to the camp)
    if (b.goal && !b.q.broken && b.q.side === 'attack' && !b.chasing) b.q.home = b.goal
    b.goal = { x, z }
    this.army.holdAt(b.q, x, z, { yaw, shape })
  }

  /** The nearest foe of a squad: a squad's middle, or a hero. */
  private nearestFoe(side: SiegeSide, x: number, z: number, reach: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null
    let bestD = reach
    for (const b of this.of(side === 'attacker' ? 'defend' : 'attack')) {
      if (b.onWall) continue
      const d = d2(b.proxy.x, b.proxy.z, x, z)
      if (d < bestD) {
        bestD = d
        best = b.proxy
      }
    }
    const h = this.leader(side === 'attacker' ? 'defender' : 'attacker')
    if (h?.up && d2(h.x, h.z, x, z) < Math.min(bestD, 6)) best = h
    // (nobody reaches through a standing wall)
    if (best && (best.z > FACE) !== (z > FACE)) return null
    return best
  }

  private lead(b: Band): void {
    const o = this.commander.orders.get(b.id)
    if (!o) return
    const S = MATCH.shield
    // (hands that hold a shield up strike nobody: with foes among them they let go of it)
    const beset = this.nearestFoe('attacker', b.proxy.x, b.proxy.z, S.beset) !== null
    const want = o.shield && o.task === 'march' && !b.broken && !beset && b.pool > S.raiseAt * b.poolMax
    if (want && !b.march.up && b.q.members.length >= 3 && !b.q.broken) b.march.raise(b.proxy.x, b.proxy.z, Math.atan2(o.x - b.proxy.x, o.z - b.proxy.z), b.q.members.length)
    else if (!want && b.march.up && b.march.phase !== 'lower') b.march.lower()
    if (b.march.up || this.held(b)) return
    const foe = o.task === 'march' && !beset ? null : this.nearestFoe('attacker', b.proxy.x, b.proxy.z, MATCH.notice)
    b.chasing = !!foe
    b.q.speed = MATCH.speed * o.pace
    if (foe) this.sendTo(b, foe.x, foe.z)
    else this.sendTo(b, o.x, o.z, o.yaw, o.task === 'attack' ? 'line' : 'wedge')
  }

  /** Is it channeling, so that its soldiers stand where the breach wants them? */
  private held(b: Band): boolean {
    return !!b.channel && !!this.crew && this.crew.section === b.channel && b.q.members.some((s) => this.crew!.soldiers.includes(s))
  }

  private guide(b: Band): void {
    const q = squadOf(this.lanes, b.id)
    const order = this.stances.orders.get(b.id)
    const reserve = !q || q.phase === 'reserve'
    b.onWall = reserve ? !!order?.onWall : q!.post?.line === 'wall' && !this.lanes.breached.has(q!.post.lane)
    b.q.speed = MATCH.speed * (reserve ? order?.pace ?? 1 : 1)
    const home = reserve && order ? order : b.goal ?? b.proxy
    if (!b.onWall && (q?.phase === 'holding' || (reserve && order && order.task !== 'withdraw' && order.task !== 'muster'))) {
      const foe = this.nearestFoe('defender', b.proxy.x, b.proxy.z, MATCH.notice)
      if (foe && d2(foe.x, foe.z, home.x, home.z) < MATCH.leash) {
        b.chasing = true
        this.army.holdAt(b.q, foe.x, foe.z)
        return
      }
    }
    if (reserve && order) {
      if (b.chasing) b.goal = null
      this.sendTo(b, order.x, order.z, order.yaw, 'line')
    } else if (b.chasing && b.goal) this.army.holdAt(b.q, b.goal.x, b.goal.z, { yaw: Math.PI, shape: 'line' })
    b.chasing = false
  }

  private stepDefence(dt: number): void {
    const L = this.lanes
    for (const b of this.bands.values()) {
      if (b.q.side !== 'defend') continue
      syncSquad(L, b.id, { x: b.proxy.x, z: b.proxy.z, alive: b.q.members.length, arrived: b.q.arrived && !b.chasing })
    }
    for (const o of takeOrders(L)) {
      const b = this.bands.get(o.squad)
      if (!b?.q.members.length) continue
      const end = o.route.at(-1)!
      b.goal = { x: end.x, z: end.z }
      b.chasing = false
      this.army.march(b.q, o.route, { yaw: o.yaw, shape: o.shape })
    }
    const ranged = (b: Band): number => {
      let n = 0
      for (const s of b.q.members) if (b.bodies.get(s.id)!.role === 'ranged') n++
      return n
    }
    const scene: DefenseScene = {
      squads: [...this.of('defend')].filter((b) => squadOf(L, b.id)?.phase === 'reserve').map((b) => ({ id: b.id, x: b.proxy.x, z: b.proxy.z, soldiers: b.q.members.length, ranged: ranged(b) })),
      hero: this.leader('defender'),
      attackers: [...this.of('attack')].map((b) => ({ id: b.id, x: b.proxy.x, z: b.proxy.z, soldiers: b.q.members.length })),
      parts: this.walls.parts, turrets: this.turrets.turrets,
      breach: this.opening,
    }
    const up = this.stances.barrier.sections.map((_, i) => this.stances.barrier.isSolid(i)).join()
    this.stances.step(scene, dt)
    this.ai.stance?.step(this.stances, scene, dt)
    if (up !== this.stances.barrier.sections.map((_, i) => this.stances.barrier.isSolid(i)).join()) this.solidsKey++
    for (const e of this.stances.events) this.tell('stances', e as SiegeHeard)
    const k = this.stances.turretScale({ damage: 1, fireRate: 1, range: 1 })
    this.turrets.turrets.forEach((t, i) => {
      const base = this.turretBase[i]
      t.damage = base.damage * k.damage
      t.fireRate = base.fireRate * k.fireRate
      t.range = base.range * k.range
    })
  }

  private walk(dt: number): void {
    // what slows a squad: chill, traps, a barrier it presses on
    for (const b of this.of('attack')) {
      const m = squadMotion(this.turrets, b.id)
      let k = m.speedK
      for (const s of b.q.members) k = Math.min(k, 0.4 + 0.6 * trapSpeed(this.traps, s.id))
      b.q.speed *= k
      for (const s of b.q.members) {
        s.x += m.shoveX
        s.z += m.shoveZ
      }
      const still = b.march.up || this.held(b)
      if (still) b.q.speed = 0.01
    }
    const barrier = this.stances.barrier
    const walled = barrier.phase !== 'down'
    if (walled) for (const b of this.of('attack')) for (const s of b.q.members) this.prev.set(s.id, { x: s.x, z: s.z })
    this.army.step(dt)
    for (const b of this.of('attack')) {
      this.stepMarch(b, dt)
      if (this.held(b)) this.takePlaces(b, dt)
      if (!walled) continue
      for (const s of b.q.members) {
        const p = this.prev.get(s.id)
        if (!p) continue
        const i = barrier.block(s, s.radius, p.x, p.z)
        if (i < 0) continue
        const kit = b.bodies.get(s.id)!
        barrier.hurt(i, (TROOPS.blow / TROOPS.every) * TROOPS.power[kit.tier] * (kit.role === 'breacher' ? TROOPS.breacher : 1) * dt, this.o.attacker)
        this.swing(kit)
        if (barrier.type.touch.dps) this.wound(b, s, barrier.type.touch.dps * dt, 0, s.x, s.z, null)
        s.kz -= barrier.type.touch.shove * dt
      }
    }
    for (const b of this.of('defend')) for (const s of b.q.members) {
      const kit = b.bodies.get(s.id)!
      const top = b.onWall && s.z > FACE - 0.6 && s.z < FACE + 9 ? clamp((FACE + 9 - s.z) / 6, 0, 1) * 7 : 0
      kit.lift += clamp(top - kit.lift, -9 * dt, 9 * dt)
    }
  }

  private stepMarch(b: Band, dt: number): void {
    const S = MATCH.shield
    const m = b.march
    b.poolMax = b.q.members.reduce((n, s) => n + s.maxHp, 0) * absorbShare(b.q.faction, b.q.members.length) * S.pool
    if (!m.up) {
      b.pool = Math.min(b.poolMax, b.pool + (b.poolMax / S.mend) * dt)
      if (b.broken && b.pool >= b.poolMax * 0.6) b.broken = false
      return
    }
    const o = this.commander.orders.get(b.id)
    m.step(dt, b.q.members.length, MATCH.speed * MATCH.march * (squadMotion(this.turrets, b.id).speedK), o ? { x: o.x, z: o.z } : null)
    const spot = { x: 0, z: 0 }
    b.q.members.forEach((s, i) => {
      if (!isFit(s) || !m.slot(i, spot)) return
      this.shift(s, spot.x, spot.z, m.yaw, dt)
      this.collide(s, s.radius, true)
    })
    if (m.phase === 'lower') b.goal = null
  }

  /** Walks a soldier to a place of its own, past the squads' formation. */
  private shift(s: Soldier, x: number, z: number, yaw: number, dt: number): void {
    const dx = x - s.x
    const dz = z - s.z
    const d = Math.hypot(dx, dz)
    const go = Math.min(d, MATCH.toPlace * dt)
    if (d > 1e-4) {
      s.x += (dx / d) * go
      s.z += (dz / d) * go
    }
    s.pace = go / dt
    s.vx = s.vz = 0
    const want = d > 1.2 ? Math.atan2(dx, dz) : yaw
    s.yaw += Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw)) * Math.min(1, 8 * dt)
  }

  private takePlaces(b: Band, dt: number): void {
    const c = this.crew!
    const spot = { x: 0, z: 0, yaw: 0 }
    for (const s of b.q.members) {
      const i = c.soldiers.indexOf(s)
      if (i < 0 || !isFit(s)) continue
      if (galeHoldsSquad(this.gale)) galeSpot(this.gale, i, c.soldiers.length, spot)
      else {
        const row = Math.floor(i / 6)
        const n = Math.min(6, c.soldiers.length - row * 6)
        spot.x = c.x + (i % 6 - (n - 1) / 2) * 1.25
        spot.z = FACE - 1.4 - row * 1.35
        spot.yaw = 0
      }
      this.shift(s, spot.x, spot.z, spot.yaw, dt)
      this.collide(s, s.radius, true)
    }
    b.goal = null
  }

  private stepTraps(dt: number): void {
    const bodies: { id: number; x: number; z: number; radius: number; hp: number }[] = []
    for (const b of this.of('attack')) bodies.push(...b.q.members)
    const h = this.leader('attacker')
    if (h?.up) bodies.push({ id: -1, x: h.x, z: h.z, radius: 0.5, hp: 1 })
    for (const e of stepTraps(this.traps, bodies, () => true, dt)) this.trapEvent(e)
  }

  private trapEvent(e: TrapEvent<number>): void {
    this.tell('traps', { ...e, x: e.trap.x, z: e.trap.z, kind: e.trap.kind } as unknown as SiegeHeard)
    if (e.type !== 'hit') return
    if (e.body === -1) return this.hitLeader('attacker', e.damage * 0.5, e.fromX, e.fromZ, e.knock * 0.4)
    for (const b of this.of('attack')) {
      const s = b.q.members.find((m) => m.id === e.body)
      if (s) return void this.wound(b, s, e.damage, e.knock, e.fromX, e.fromZ, e.faction)
    }
  }

  // ---- wounds ----

  private wound(b: Band, s: Soldier, damage: number, knock: number, x: number, z: number, faction: FactionId | null, shake = true): boolean {
    // (scratches add up quietly; the body answers to blows)
    if (!shake || damage < 2) {
      b.owed += damage
      if (b.owed < 6) return false
      damage = b.owed
      b.owed = 0
    }
    const r = this.army.hit(s.id, { damage, knock, fromX: x, fromZ: z, faction })
    if (!r?.killed) return false
    const k = b.bodies.get(s.id)
    if (k) this.gone[b.q.side === 'attack' ? 'attacker' : 'defender'].push(k)
    b.bodies.delete(s.id)
    this.dying.set(s.id, { s, k: k!, b: b.id, side: b.q.side === 'attack' ? 'attacker' : 'defender' })
    this.tell('siege', { type: 'soldiers-fell', squad: b.id, x: s.x, z: s.z } as SiegeHeard)
    if (!b.q.members.length && b.q.side === 'attack') b.march.lower()
    return true
  }

  private readonly dying = new Map<number, { s: Soldier; k: Body; b: string; side: SiegeSide }>()

  private hitLeader(side: SiegeSide, damage: number, x: number, z: number, knock = 0): void {
    if (this.o.player === side) {
      if (this.hero?.up) this.onHero(damage, x, z, knock)
      return
    }
    const c = this.champions.find((q) => q.side === side)
    if (c && hurtChampion(c, damage, knock, x, z)) this.tell('champion', { type: 'fell', x: c.x, z: c.z, kind: side })
  }

  private hurtTurret(id: string, amount: number): void {
    const t = this.turrets.turrets.find((q) => q.id === id)
    if (!t || t.hp <= 0) return
    if (damageTurret(this.turrets, id, amount)) {
      this.tell('siege', { type: 'turret-down', turret: id, x: t.x, y: t.y, z: t.z } as SiegeHeard)
      if (this.counter.focus === id) focusTurret(this.counter, this.counterField, null)
    }
  }

  // ---- fire ----

  private shoot(dt: number): void {
    const list: SiegeSquad[] = []
    for (const b of this.of('attack')) {
      const p = b.proxy
      p.hp = b.q.members.reduce((n, s) => n + s.hp, 0)
      p.shield = b.march.up && b.march.level > 0.8 ? b.pool : 0
      p.radius = 1 + 0.35 * b.q.members.length
      list.push(p)
    }
    const h = this.leader('attacker')
    const lead: SiegeSquad = this.leaderProxy
    if (h?.up) {
      lead.vx = (h.x - lead.x) / dt
      lead.vz = (h.z - lead.z) / dt
      if (Math.hypot(lead.vx, lead.vz) > 12) lead.vx = lead.vz = 0
      Object.assign(lead, { x: h.x, z: h.z, hp: 1e6, shield: 0 })
      list.push(lead)
    }
    const before = new Map(list.map((s) => [s.id, { hp: s.hp, shield: s.shield }]))
    for (const e of stepTurrets(this.turrets, list, dt)) this.tell('turrets', e as unknown as SiegeHeard)
    for (const b of this.of('attack')) {
      const was = before.get(b.id)!
      const p = b.proxy
      if (was.shield > p.shield) {
        b.pool = Math.max(0, p.shield)
        this.tell('shield', { type: 'hit', squad: b.id, x: b.march.x, z: b.march.z } as SiegeHeard)
        if (b.pool <= 0) {
          b.broken = true
          b.march.lower()
          this.tell('siege', { type: 'shield-down', squad: b.id, broken: true })
        }
      }
      let lost = was.hp - p.hp
      if (lost <= 0) continue
      const from = this.turrets.turrets.reduce((a, t) => (d2(t.x, t.z, p.x, p.z) < d2(a.x, a.z, p.x, p.z) ? t : a))
      if (lost < 2) {
        this.wound(b, b.q.members[Math.floor(this.rng() * b.q.members.length)], lost, 0, from.x, from.z, this.o.defender, false)
        continue
      }
      // a shot finds a soldier or two
      while (lost > 0.01 && b.q.members.length) {
        const s = b.q.members[Math.floor(this.rng() * b.q.members.length)]
        const take = Math.min(lost, Math.max(14, lost / 2))
        lost -= take
        this.wound(b, s, take, 5, from.x, from.z, this.o.defender)
      }
    }
    if (h?.up && lead.hp < 1e6) {
      const t = this.turrets.turrets.find((q) => q.target === 'leader') ?? this.turrets.turrets[0]
      this.scorch += 1e6 - lead.hp
      if (this.scorch >= 3) {
        this.hitLeader('attacker', this.scorch * 0.6, t.x, t.z, 3)
        this.scorch = 0
      }
    }

    const shooters: CounterSquad[] = []
    for (const b of this.of('attack')) {
      let ranged = 0
      let power = 0
      if (!b.march.up && !b.chasing) for (const s of b.q.members) {
        const k = b.bodies.get(s.id)!
        if (k.role !== 'ranged' || !isFit(s)) continue
        ranged++
        power += TROOPS.power[k.tier]
      }
      shooters.push({ id: b.id, faction: this.o.attacker, x: b.proxy.x, y: 0, z: b.proxy.z, hp: b.proxy.hp, ranged, power: ranged ? (power / ranged) * 1.4 : 1 })
    }
    stepCounterFire(this.counter, this.counterField, shooters, dt)
    drainEvents(this.counter, (e) => this.tell('counter-fire', { ...e } as unknown as SiegeHeard))
  }

  private scorch = 0
  private readonly leaderProxy: SiegeSquad = { id: 'leader', x: 0, y: 0, z: 0, vx: 0, vz: 0, radius: 0.6, hp: 1e6, shield: 0 }

  private swing(k: Body): boolean {
    if (k.cool > 0) return false
    k.cool = TROOPS.every * (0.9 + 0.2 * this.rng())
    k.swing = 0
    return true
  }

  /** Blows between soldiers, on heroes, on turrets and on the wall. */
  private blows(dt: number): void {
    for (const b of this.bands.values()) {
      const attacker = b.q.side === 'attack'
      const foes = [...this.of(attacker ? 'defend' : 'attack')].filter((f) => d2(f.proxy.x, f.proxy.z, b.proxy.x, b.proxy.z) < TROOPS.range + 9)
      const h = this.leader(attacker ? 'defender' : 'attacker')
      const order = attacker ? this.commander.orders.get(b.id) : undefined
      const mult = attacker ? 1 : this.stances.squadEffect(b.id).damage
      for (const s of [...b.q.members]) {
        const k = b.bodies.get(s.id)!
        k.cool -= dt
        if (k.swing >= 0 && (k.swing += dt) > 0.6) k.swing = -1
        if (k.cool > 0 || !isFit(s) || b.q.broken || (attacker && (b.march.up || this.held(b)))) continue
        const thrown = !attacker && b.onWall
        const reach = k.role === 'ranged' || thrown ? TROOPS.range : TROOPS.reach
        const power = TROOPS.power[k.tier] * mult * (k.role === 'ranged' ? TROOPS.far : thrown ? TROOPS.thrown : 1)
        let at: { b: Band; s: Soldier } | null = null
        let best: number = reach
        for (const f of foes) {
          // (a blade does not reach the battlements, nor through the wall)
          if (reach === TROOPS.reach && f.onWall) continue
          for (const v of f.q.members) {
            const d = d2(v.x, v.z, s.x, s.z)
            if (d >= best || (!f.onWall && !thrown && (v.z > FACE) !== (s.z > FACE))) continue
            best = d
            at = { b: f, s: v }
          }
        }
        const heroNear = h?.up && d2(h.x, h.z, s.x, s.z) < Math.min(best, reach + 0.3) && (thrown || (h.z > FACE) === (s.z > FACE))
        if (heroNear && this.swing(k)) {
          s.yaw = Math.atan2(h!.x - s.x, h!.z - s.z)
          this.hitLeader(attacker ? 'defender' : 'attacker', MATCH.onHero * power, s.x, s.z, 2)
        } else if (at && this.swing(k)) {
          s.yaw = Math.atan2(at.s.x - s.x, at.s.z - s.z)
          const taken = attacker ? Math.min(at.b.onWall ? TROOPS.behindWall : 1, this.stances.squadEffect(at.b.id).taken) : 1
          this.wound(at.b, at.s, TROOPS.blow * power * taken, reach > 3 ? 1 : 3, s.x, s.z, b.q.faction)
          if (reach > 3) this.tell('siege', { type: 'thrown', x: s.x, y: k.lift + 1.4, z: s.z, faction: b.q.faction, ...{ tx: at.s.x, tz: at.s.z, ty: at.b.bodies.get(at.s.id)?.lift ?? 0 } } as SiegeHeard)
        } else if (order?.task === 'attack' && order.target && d2(b.proxy.x, b.proxy.z, order.x, order.z) < 5) {
          if (order.target.kind === 'section') {
            if (s.z > FACE - 11 && this.swing(k)) this.strikeWall(order.target.id, TROOPS.blow * power * (k.role === 'breacher' ? TROOPS.breacher : 1))
          } else if (this.swing(k)) this.hurtTurret(order.target.id, TROOPS.blow * power * 0.8)
        }
      }
    }
  }

  // ---- the wall ----

  private strikeWall(section: string, damage: number, element: FactionId | null = this.o.attacker): number {
    const id = PART_OF[section] ?? section
    this.onWall(id, element)
    const hit = hitWall(this.walls, id, damage * (id === 'war-gate' ? this.stances.gateTaken : 1), element)
    this.wallEvents(hit.events)
    return hit.dealt
  }

  private wallEvents(events: readonly WallEvent[]): void {
    for (const e of events) {
      const part = wallPart(this.walls, e.id)!
      this.tell('walls', { ...e, x: (part.box.minX + part.box.maxX) / 2, y: 3, z: (part.box.minZ + part.box.maxZ) / 2 } as unknown as SiegeHeard)
      if (e.type === 'breach') {
        this.solidsKey++
        const s = sectionOf(e.id)
        for (const l of LANE_IDS) if (this.ground.field.lanes[l].goal === s) loseWall(this.lanes, l)
        this.opening ??= e.opening
      }
      if (e.type === 'stage2' && this.phase === 'stage1_outer_siege') this.go('breach_transition')
    }
  }

  private breach(dt: number): void {
    // everybody who channels at the same section works together
    let section: string | null = null
    for (const b of this.of('attack')) {
      const s = b.channel && this.scene.sections.find((q) => q.id === b.channel)
      if (!s || !s.up || b.q.broken) continue
      const near = d2(b.proxy.x, b.proxy.z, s.x, s.z) < MATCH.breachAt
      if (near && (this.crew?.section === s.id || section === null)) section = s.id
    }
    const target = section && (this.scene.sections.find((q) => q.id === section) as CommandTarget)
    if (!target) this.crew = null
    else {
      this.crew ??= { x: 0, z: FACE, soldiers: [], section: target.id }
      const c = this.crew
      c.section = target.id
      const box = wallPart(this.walls, PART_OF[target.id])!.box
      c.x = target.id === 'gate' ? 0 : clamp(target.x, box.minX + 2.5, box.maxX - 2.5)
      c.soldiers = []
      for (const b of this.of('attack')) if (b.channel === target.id && d2(b.proxy.x, b.proxy.z, target.x, target.z) < MATCH.breachAt + 3 && !b.q.broken) c.soldiers.push(...b.q.members)
    }
    const c = this.crew
    const part = c ? PART_OF[c.section] : null
    const fit = c ? c.soldiers.filter(isFit) : []
    let mx = 0
    let mz = 0
    for (const s of fit) {
      mx += s.x / fit.length
      mz += s.z / fit.length
    }
    const own = this.o.attacker
    const port = { wall: (id: string) => wallPart(this.walls, id), hit: (id: string, damage: number, element: FactionId | null = own) => this.strikeWall(id, damage, element) }
    const placed = fit.length > 0 && mz > FACE - 6
    let busy = false
    if (own === 'stone') {
      if (part && placed && !this.stone.wallId) for (const e of startStoneBreach(this.stone, fit, port, part)) this.tell('stone', this.atWall(e))
      if (!c && this.stone.wallId) for (const e of stopStoneBreach(this.stone, port)) this.tell('stone', this.atWall(e))
      for (const e of stepStoneBreach(this.stone, fit, port, dt)) this.tell('stone', this.atWall(e))
      busy = !!this.stone.wallId
    } else if (own === 'flame') {
      const crew = part && placed ? [{ x: mx, z: mz, soldiers: fit.length, target: part }] : []
      for (const e of stepFlameBreach(this.flame, dt, crew, (id, damage) => this.strikeWall(id, damage))) this.tell('flame', e as SiegeHeard)
      busy = crew.length > 0
    } else if (own === 'gale') {
      const squad = { faction: own, x: mx, z: mz, troops: fit.length }
      if (part && placed) for (const p of this.walls.parts) if (p.id === part) startGaleBreach(this.gale, squad, [p])
      for (const e of stepGaleBreach(this.gale, squad, { segments: this.walls.parts, shots: this.turrets.shots, rip: (id, damage) => this.strikeWall(id, damage) }, dt)) this.tell('gale', { ...e } as unknown as SiegeHeard)
      busy = galeHoldsSquad(this.gale)
    } else {
      const who = { faction: own, x: mx, z: mz, stamina: this.stamina, able: fit.length >= 3 }
      if (part && placed && startTideBreach(this.tide, who, port, part) === null) this.stamina -= TIDE_BREACH.stamina
      stepTideBreach(this.tide, dt, who, port)
      const at = this.tide.wallId ? wallPart(this.walls, this.tide.wallId) : null
      for (const e of this.tide.events) this.tell('tide', { type: e, id: this.tide.wallId, x: at ? (at.box.minX + at.box.maxX) / 2 : mx, y: 2, z: FACE } as SiegeHeard)
      this.stamina = Math.min(MATCH.stamina.max, this.stamina + MATCH.stamina.back * dt)
      busy = this.tide.phase !== 'idle'
    }
    // hands and hammers while the element gathers (and always at a gate, for Stone)
    if (c && placed && !busy) for (const b of this.of('attack')) if (b.channel === c.section) for (const s of b.q.members) {
      const k = b.bodies.get(s.id)!
      if (isFit(s) && c.soldiers.includes(s) && this.swing(k)) this.strikeWall(c.section, TROOPS.blow * TROOPS.power[k.tier] * (own === 'stone' ? MATCH.stoneRam : MATCH.ram) * (k.role === 'breacher' ? 1.4 : 1))
    }
  }

  private atWall(e: { type: string }): SiegeHeard {
    return { ...e } as SiegeHeard
  }

  // ---- heroes led by the computer ----

  private stepChampions(dt: number): void {
    for (const c of this.champions) {
      if (!c.up) {
        c.deadT += dt
        if (c.left > 0 && c.deadT > CHAMPION.back) {
          c.left--
          const home = this.stage === 'inner' ? this.innerHome(c.side) : c.side === 'attacker' ? { x: 0, z: this.ground.field.camp.maxZ + 8 } : { x: 0, z: FACE + 9 }
          Object.assign(c, { up: true, hp: c.maxHp * 0.7, x: home.x, z: home.z, deadT: 0, kx: 0, kz: 0 })
          this.tell('champion', { type: 'back', x: c.x, z: c.z, kind: c.side })
        }
        continue
      }
      const foes = this.heroTargets(c.side).filter((t) => !t.thing || c.side === 'attacker')
      let foe: HeroTarget | null = null
      let best = c.side === 'attacker' ? 7 : 12
      for (const t of foes) {
        const d = d2(t.x, t.z, c.x, c.z) - t.r
        if (d < best && !(t.thing && d > 4)) {
          best = d
          foe = t
        }
      }
      const enemy = this.leader(c.side === 'attacker' ? 'defender' : 'attacker')
      const duel = enemy?.up && d2(enemy.x, enemy.z, c.x, c.z) < 11 && (this.stage === 'inner' || (enemy.z > FACE) === (c.z > FACE)) ? enemy : null
      const collide = (p: Champion, r: number): void => {
        const x = p.x
        const z = p.z
        this.collide(p, r, c.side === 'attacker')
        if (this.stage === 'outer' && c.side === 'attacker') this.stances.barrier.block(p, r, x, z)
      }
      // (against the player's own hero it may have a way of fighting of its own: `ChampionMind`)
      if (c.mind) {
        if (duel && duel === this.hero) {
          c.mind.step(c, duel, dt, collide, (damage, knock) => this.hitLeader(c.side === 'attacker' ? 'defender' : 'attacker', damage * 0.7, c.x, c.z, knock))
          continue
        }
        c.mind.leave(c, dt)
      }
      const to = duel ?? foe ?? this.follow(c)
      const stop = duel || foe ? 1.7 + (foe && !duel ? foe.r : 0) : 2.4
      walkChampion(c, to, stop, dt, collide)
      const near = duel ? d2(duel.x, duel.z, c.x, c.z) < CHAMPION.reach : foe ? best < CHAMPION.reach : false
      if (!swingChampion(c, near) || !near) continue
      const damage = CHAMPION.damage * c.power
      if (duel) this.hitLeader(c.side === 'attacker' ? 'defender' : 'attacker', damage * 0.7, c.x, c.z, 6)
      else if (foe) this.strikeAt(c.side, foe.id, damage, 6, c.x, c.z)
    }
  }

  private innerHome(side: SiegeSide): { x: number; z: number } {
    const s = this.inner!
    if (side === 'attacker') return { x: turned(s.entry.x), z: turned(s.entry.z) }
    const z = zoneState(s, 'citadel')
    return { x: turned(z.x), z: turned(z.z) }
  }

  /** Where a champion goes with nobody near: with its soldiers. */
  private follow(c: Champion): { x: number; z: number } | null {
    if (this.stage === 'inner') {
      const mine = this.inner!.units.filter((u) => u.side === c.side && u.soldiers > 0)
      const foes = this.inner!.units.filter((u) => u.side !== c.side && u.soldiers > 0)
      if (!mine.length) return null
      const far = (u: InnerUnit): number => (c.side === 'attacker' ? d2(turned(u.x), turned(u.z), c.x, c.z) : Math.min(...foes.map((f) => d2(f.x, f.z, u.x, u.z)), 99))
      const u = mine.reduce((a, b) => (far(b) < far(a) ? b : a))
      return { x: turned(u.x) + 1.4, z: turned(u.z) }
    }
    const mine = [...this.of(c.side === 'attacker' ? 'attack' : 'defend')]
    if (c.side === 'defender') {
      if (this.stances.hero.task === 'march' || this.stances.stance === 'sally') return this.stances.hero
      return { x: this.opening?.x ?? 0, z: FACE + 8 }
    }
    if (!mine.length) return null
    const b = mine.reduce((a, q) => (d2(q.proxy.x, q.proxy.z, c.x, c.z) < d2(a.proxy.x, a.proxy.z, c.x, c.z) ? q : a))
    return { x: b.proxy.x + Math.cos(b.march.yaw) * 2.2, z: b.proxy.z - 2 }
  }

  // ---- the hero's blows, and the champions' ----

  private readonly pool: HeroTarget[] = []

  /** What this side's hero can strike now. The list is used again by the next call. */
  heroTargets(side: SiegeSide): readonly HeroTarget[] {
    const out = this.pool
    out.length = 0
    const put = (id: number, x: number, z: number, r: number, tall = 1.8, thing = false): void => void out.push({ id, x, z, r, tall, thing })
    for (const c of this.champions) if (c.side !== side && c.up) put(AT.champion + (c.side === 'attacker' ? 0 : 1), c.x, c.z, 0.5, 2)
    if (this.stage === 'inner' && this.inner) {
      this.inner.units.forEach((u, i) => {
        if (u.side === side || !u.soldiers) return
        const g = this.innerBodies.get(u.id)
        g?.bodies.forEach((b, k) => put(AT.unit + i * 100 + k, b.x, b.z, 0.45))
      })
      if (side === 'attacker') {
        this.inner.turrets.forEach((t, i) => t.hp > 0 && put(AT.inner + i, turned(t.x), turned(t.z), 1, 4, true))
        if (zoneState(this.inner, 'citadel').open) put(AT.core, turned(this.inner.core.x), turned(this.inner.core.z), 1.6, 5, true)
      }
      return out
    }
    for (const b of this.of(side === 'attacker' ? 'defend' : 'attack')) if (!b.onWall) for (const s of b.q.members) put(s.id, s.x, s.z, s.radius)
    if (side !== 'attacker' || this.stage !== 'outer') return out
    this.turrets.turrets.forEach((t, i) => t.hp > 0 && put(AT.turret + i, t.x, FACE, 1.6, t.y, true))
    this.walls.parts.forEach((p, i) => {
      if (p.hp <= 0 || p.outZ !== -1) return
      const w = p.box.maxX - p.box.minX
      for (let k = 0; k < 3; k++) put(AT.part + i * 10 + k, p.box.minX + (w * (k + 0.5)) / 3, FACE, w / 6, 7, true)
    })
    this.stances.barrier.sections.forEach((s, i) => this.stances.barrier.isSolid(i) && put(AT.barrier + i, (s.ax + s.bx) / 2, (s.az + s.bz) / 2, 1.8, 2.6, true))
    return out
  }

  /** A blow of a side's hero on something from `heroTargets`. False: it met nothing. */
  strikeAt(side: SiegeSide, id: number, damage: number, knock: number, x: number, z: number, stun = 0): boolean {
    const by = side === 'attacker' ? this.o.attacker : this.o.defender
    if (id >= AT.champion) {
      const c = this.champions.find((q) => q.side !== side)
      if (!c?.up) return false
      if (hurtChampion(c, damage, knock, x, z, stun)) this.tell('champion', { type: 'fell', x: c.x, z: c.z, kind: c.side })
      return true
    }
    if (id >= AT.unit && this.inner) {
      if (id === AT.core) return strikeInner(this.inner, { kind: 'core' }, damage, by) > 0
      if (id >= AT.inner) return strikeInner(this.inner, { kind: 'turret', id: this.inner.turrets[id - AT.inner]?.id ?? '' }, damage, by) > 0
      const u = this.inner.units[Math.floor((id - AT.unit) / 100)]
      return !!u && strikeInner(this.inner, { kind: 'unit', id: u.id }, damage, by) > 0
    }
    if (id >= AT.barrier) {
      this.tell('stances', { type: 'barrier-hit', x, z })
      return this.stances.barrier.hurt(id - AT.barrier, damage * MATCH.siege, by) > 0
    }
    if (id >= AT.part) {
      const p = this.walls.parts[Math.floor((id - AT.part) / 10)]
      return !!p && p.hp > 0 && this.strikeWall(p.id, damage * MATCH.siege) >= 0
    }
    if (id >= AT.turret) {
      const t = this.turrets.turrets[id - AT.turret]
      if (!t || t.hp <= 0) return false
      blastTurrets(this.counter, this.counterField, by, t.x, t.y, t.z, damage * MATCH.siege, 1)
      return true
    }
    for (const b of this.of(side === 'attacker' ? 'defend' : 'attack')) {
      const s = b.q.members.find((m) => m.id === id)
      if (!s) continue
      this.wound(b, s, Math.max(2, damage), knock, x, z, by)
      if (stun > 0) s.stunT = Math.max(s.stunT, stun)
      return true
    }
    return false
  }

  /** Counts what the player's side has taken down, for the hero's record. */
  isDown(id: number): boolean {
    if (id < AT.turret) return !this.army.soldier(id)?.alive
    return id >= AT.champion && !this.champions.some((c) => c.up)
  }

  // ---- reserves, the breach, the end ----

  private muster(): void {
    if (this.phase !== 'stage1_outer_siege') return
    let up = 0
    for (const _ of this.of('attack')) up++
    while (up < TROOPS.squads && this.waiting.length) {
      const c = this.waiting.shift()!
      this.join('attacker', c, (up - 1.5) * 9, this.ground.field.camp.maxZ + 2, 0)
      this.tell('siege', { type: 'reserve', squad: c.id, x: 0, z: this.ground.field.camp.maxZ } as SiegeHeard)
      up++
    }
    if (!up) this.end('defender', 'troops-lost')
  }

  private pause(dt: number): void {
    for (const b of this.bands.values()) {
      if (b.march.up) b.march.lower()
      b.march.step(dt, b.q.members.length, 0, null)
      b.q.speed = 0.01
      for (const s of b.q.members) {
        const k = b.bodies.get(s.id)!
        k.swing = -1
        // (whoever stood on the part that fell comes down with it)
        if (this.opening && Math.abs(s.x - this.opening.x) < this.opening.width / 2 + 0.5) k.lift = Math.max(0, k.lift - 9 * dt)
      }
    }
    this.army.step(dt)
    for (const c of this.champions) walkChampion(c, null, 0, dt, () => {})
    if (this.t >= SIEGE.breachTime) this.enter()
  }

  /** Through the wall: whoever still stands goes in. */
  private enter(): void {
    const at = this.opening ?? { x: 0, z: FACE }
    const survivors = [...this.of('attack')].map((b) => {
      const men = b.q.members.map((s) => b.bodies.get(s.id) as Kit)
      const max = b.q.members.reduce((n, s) => n + s.maxHp, 0)
      this.innerBodies.set(b.id, { men, bodies: b.q.members.map((s) => this.innerBody('attacker', b.id, b.bodies.get(s.id)!, s.x, s.z, 0)) })
      return {
        id: b.id, soldiers: men.length, health: b.q.members.reduce((n, s) => n + s.hp, 0) / MATCH.assault, faction: this.o.attacker,
        power: men.reduce((n, k) => n + TROOPS.power[k.tier], 0) / men.length, toughness: max / men.length / INNER.soldier.health / MATCH.assault,
      }
    })
    const guards: Kit[] = [...this.garrison]
    for (const b of this.of('defend')) guards.push(...b.bodies.values())
    this.garrison.length = 0
    this.garrison.push(...guards)
    // whoever defended outside falls back to the places inside, most of them to the Plaza and the Citadel
    const share = { 'gate-court': 0.2, plaza: 0.3, barracks: 0.1, forge: 0.1, citadel: 0.3 } as const
    const garrison = Object.fromEntries(Object.entries(share).map(([id, k]) => [id, Math.max(id === 'citadel' ? GARRISON.citadel : 1, Math.min(8, Math.round(Math.min(guards.length, MATCH.inside) * k)))]))
    const level = (this.o.wallLevel + this.o.turretLevel) / 2 - 1
    this.reserveMen = this.waiting.flatMap((c) => c.men)
    this.inner = createInner({
      layout: this.ground.layout, attacker: this.o.attacker, survivors, reserve: this.reserveMen.length,
      breach: { x: turned(at.x), z: turned(at.z) }, garrison, strength: 1 + MATCH.inner * level,
    })
    this.army.clear()
    this.dying.clear()
    for (const c of this.champions) {
      if (!c.up) continue
      const home = this.innerHome(c.side)
      if (c.side === 'defender') Object.assign(c, home)
      else Object.assign(c, { x: home.x + 1.5, z: home.z - 2 })
    }
    this.solidsKey++
    this.go('stage2_inner_citadel')
  }

  private reserveMen: Kit[] = []

  private innerBody(side: SiegeSide, squad: string, k: Kit, x: number, z: number, yaw: number): InnerBody {
    return { x, z, yaw, pace: 0, fig: { key: this.nextKey++, side, squad, role: k.role, tier: k.tier, x, z, lift: 0, yaw, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null } }
  }

  private inside(dt: number): void {
    const s = this.inner!
    this.stage2Time += dt
    const heroes = (['attacker', 'defender'] as const).flatMap((side) => {
      const h = this.leader(side)
      return h ? [{ side, x: turned(h.x), z: turned(h.z), alive: h.up }] : []
    })
    stepInner(s, dt, heroes)
    takeEvents(s, (e) => {
      const at = 'unit' in e ? s.units.find((u) => u.id === e.unit) : 'turret' in e ? s.turrets.find((t) => t.id === e.turret) : undefined
      const on = e.type === 'turret-fired' ? s.units.find((u) => u.id === e.target) : undefined
      this.tell('inner', { ...e, x: at ? turned(at.x) : 0, y: 1.5, z: at ? turned(at.z) : 0, ...(on ? { tx: turned(on.x), tz: turned(on.z) } : {}) } as unknown as SiegeHeard)
    })
    if (canCallReserve(s) && this.ai.attack) callReserve(s)
    this.place(dt)
    this.guardHero(dt)
    this.stepChampions(dt)
    if (s.result && !this.result) this.end(s.result.winner, s.result.reason === 'core-destroyed' ? 'core-destroyed' : s.result.reason)
  }

  /** The units inside as single soldiers, in their ranks. */
  private place(dt: number): void {
    const at = { x: 0, z: 0 }
    for (const u of this.inner!.units) {
      let g = this.innerBodies.get(u.id)
      if (!g) {
        const men = u.side === 'attacker' ? this.reserveMen.splice(0, u.soldiers) : []
        while (men.length < u.soldiers) men.push({ role: men.length % 3 === 2 ? 'ranged' : 'vanguard', tier: 1, levy: true })
        g = { men, bodies: men.map((k) => this.innerBody(u.side, u.id, k, turned(u.x), turned(u.z), u.yaw + Math.PI)) }
        this.innerBodies.set(u.id, g)
      }
      if (g.bodies.length > u.soldiers) {
        // (the ones in front fall first)
        const n = g.bodies.length - u.soldiers
        for (const b of g.bodies.splice(0, n)) {
          Object.assign(b.fig, { alive: false, deadT: 0, pace: 0, swing: -1 })
          this.innerDead.push(b.fig)
        }
        const fell = lose(g.men, n)
        if (u.side === 'attacker') this.gone.attacker.push(...fell)
      }
      const yaw = u.yaw + Math.PI
      const ux = turned(u.x)
      const uz = turned(u.z)
      const spread = u.doing === 'march' ? 0 : 1
      g.bodies.forEach((b, i) => {
        slotSpot(ux, uz, Math.sin(yaw), Math.cos(yaw), slotOf(i, spread, 0), at)
        for (const w of this.buildings) push(at, w, 0.45)
        const dx = at.x - b.x
        const dz = at.z - b.z
        const d = Math.hypot(dx, dz)
        const go = Math.min(d, 5.2 * dt)
        if (d > 1e-4) {
          b.x += (dx / d) * go
          b.z += (dz / d) * go
        }
        b.pace += (go / dt - b.pace) * Math.min(1, 10 * dt)
        const want = b.pace > 1 && d > 0.6 ? Math.atan2(dx, dz) : yaw
        b.yaw += Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw)) * Math.min(1, 9 * dt)
        const f = b.fig
        f.hitT += dt
        if (f.swing >= 0 && (f.swing += dt) > 0.6) f.swing = -1
        if (u.doing === 'fight' && f.swing < 0 && this.rng() < dt * 0.9) f.swing = 0
        Object.assign(f, { x: b.x, z: b.z, yaw: b.yaw, pace: b.pace })
      })
    }
    for (let i = this.innerDead.length - 1; i >= 0; i--) {
      this.innerDead[i].deadT += dt
      if (this.innerDead[i].deadT > MATCH.bodies) this.innerDead.splice(i, 1)
    }
  }

  private heroCool = 0

  /** Squads inside strike a hero who stands among them. */
  private guardHero(dt: number): void {
    if ((this.heroCool -= dt) > 0) return
    this.heroCool = 0.5
    for (const u of this.inner!.units) {
      if (!u.soldiers) continue
      const foe: SiegeSide = u.side === 'attacker' ? 'defender' : 'attacker'
      const h = this.leader(foe)
      if (!h?.up) continue
      const near = this.innerBodies.get(u.id)?.bodies.filter((b) => d2(b.x, b.z, h.x, h.z) < 2.6).slice(0, 2) ?? []
      for (const b of near) {
        b.fig.swing = 0
        b.fig.yaw = b.yaw = Math.atan2(h.x - b.x, h.z - b.z)
        this.hitLeader(foe, u.damage * 0.55, b.x, b.z, 1)
      }
    }
  }

  private end(winner: SiegeSide, reason: MatchResult['reason']): void {
    if (this.result) return
    const s = this.inner
    // (guards inside are only counted, so the weakest of the garrison are the ones who fell)
    if (s) {
      const felled = s.result?.guardsFelled ?? 0
      const first = s.units.filter((u) => u.side === 'defender').reduce((n, u) => n + u.entered, 0)
      this.gone.defender.push(...lose(this.garrison, Math.round((felled / Math.max(1, first)) * this.garrison.length)))
    }
    const down = this.turrets.turrets.filter((t) => t.hp <= 0).length
    const captured = s ? (s.result?.captured ?? zoneState(s, 'citadel').progress) : 0
    const fallen = { attacker: count(this.gone.attacker), defender: count(this.gone.defender) }
    const deployed = { attacker: troopTotal(count(this.all.attacker)), defender: troopTotal(count(this.all.defender)) }
    const wall = LANE_IDS.reduce((n, l) => {
      const p = wallPart(this.walls, PART_OF[this.ground.field.lanes[l].goal])!
      return Math.max(n, 1 - p.hp / p.maxHp)
    }, 0)
    this.result = {
      winner, reason, endedIn: this.phase, stage1Time: this.stage1Time, stage2Time: this.stage2Time, fallen, deployed,
      survivors: { attacker: deployed.attacker - troopTotal(fallen.attacker), defender: deployed.defender - troopTotal(fallen.defender) },
      turretsDestroyed: down + (s?.turrets.filter((t) => t.hp <= 0).length ?? 0),
      breached: this.opening ? sectionOf(this.opening.id) ?? this.opening.id : null, captured,
      destroyed: winner === 'attacker' ? 1 : clamp(0.35 * wall + (0.15 * down) / Math.max(1, this.turrets.turrets.length) + (s ? 0.1 + 0.08 * s.zones.filter((z) => z.taken).length : 0), 0, 0.95),
    }
    this.phase = 'results'
    this.tell('siege', { type: 'result', result: { winner } })
  }

  // ---- for the screen ----

  /** Everybody on the field but the player's hero; the same objects as long as they stand. */
  figures(): readonly Figure[] {
    const out = this.out
    out.length = 0
    const champ = (c: Champion): void => {
      const key = c.side === 'attacker' ? 1 : 2
      let f = this.figs.get(-key)
      if (!f) this.figs.set(-key, (f = { key: -key, side: c.side, squad: 'hero', role: 'vanguard', tier: 3, x: 0, z: 0, lift: 0, yaw: 0, scale: CHAMPION.scale, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null }))
      Object.assign(f, { x: c.x, z: c.z, yaw: c.yaw, pace: c.pace, swing: c.swing, hitT: c.hitT, alive: c.up, deadT: c.deadT })
      if (c.up || c.deadT < MATCH.bodies) out.push(f)
    }
    if (this.inner && this.stage !== 'outer') {
      for (const g of this.innerBodies.values()) for (const b of g.bodies) out.push(b.fig)
      out.push(...this.innerDead)
    } else {
      const put = (s: Soldier, k: Body, squad: string, side: SiegeSide): void => {
        let f = this.figs.get(s.id)
        if (!f) this.figs.set(s.id, (f = { key: s.id, side, squad, role: k.role, tier: k.tier, x: 0, z: 0, lift: 0, yaw: 0, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: s }))
        f.x = s.x
        f.z = s.z
        f.yaw = s.yaw
        f.lift = k.lift
        f.pace = s.pace
        f.swing = k.swing
        f.hitT = s.hitT
        f.alive = s.alive
        f.deadT = s.deadT
        out.push(f)
      }
      for (const b of this.bands.values()) for (const s of b.q.members) put(s, b.bodies.get(s.id)!, b.id, b.q.side === 'attack' ? 'attacker' : 'defender')
      for (const [id, d] of this.dying) {
        if (d.s.deadT > MATCH.bodies) {
          this.dying.delete(id)
          this.figs.delete(id)
        } else put(d.s, d.k, d.b, d.side)
      }
    }
    for (const c of this.champions) champ(c)
    return out
  }

  /** Health of a section of the wall, 0-1. */
  sectionShare(id: string): number {
    const p = wallPart(this.walls, PART_OF[id])
    return p ? p.hp / p.maxHp : 0
  }

  /** How hot a part burns, for its look. */
  fireOn(part: string) {
    return fireOn(this.flame, part)
  }

  /** Can somebody of this side stand here? (the hero's own colliders are the game's) */
  blocked(x: number, z: number, r: number): boolean {
    return wallBlocks(this.walls, x, z, r)
  }

  own(side: SiegeSide): { left: number; total: number } {
    const total = this.all[side].length
    if (this.inner && this.stage !== 'outer') {
      const units = this.inner.units.filter((u) => u.side === side).reduce((n, u) => n + u.soldiers, 0)
      const rest = side === 'attacker' ? this.inner.reserve : this.inner.relief
      return { left: units + rest, total: Math.max(total, units + rest) }
    }
    return { left: total - this.gone[side].length, total }
  }
}

function push(p: { x: number; z: number }, b: { minX: number; maxX: number; minZ: number; maxZ: number }, r: number): void {
  const l = p.x - (b.minX - r)
  const e = b.maxX + r - p.x
  const n = p.z - (b.minZ - r)
  const f = b.maxZ + r - p.z
  if (l <= 0 || e <= 0 || n <= 0 || f <= 0) return
  const m = Math.min(l, e, n, f)
  if (m === l) p.x -= l
  else if (m === e) p.x += e
  else if (m === n) p.z -= n
  else p.z += f
}

function nearLine(p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const ex = b.x - a.x
  const ez = b.z - a.z
  const u = clamp(((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1), 0, 1)
  return d2(p.x, p.z, a.x + ex * u, a.z + ez * u)
}

function crosses(ax: number, az: number, bx: number, bz: number, r: { a: { x: number; z: number }; b: { x: number; z: number }; radius: number }): boolean {
  for (let i = 1; i < 8; i++) {
    const u = i / 8
    // (a shot at a tower rises: over the far half of its way nothing on the ground is in it)
    if (u > 0.5) return false
    if (nearLine({ x: ax + (bx - ax) * u, z: az + (bz - az) * u }, r.a, r.b) < r.radius * 0.8) return true
  }
  return false
}
