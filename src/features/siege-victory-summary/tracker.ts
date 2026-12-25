// Keeps score of one raid ("Defend"). The raid does not say who felled whom, so a few of its methods are laid over on this
// one raid's own objects (never the class) and only pass on what they hear; `dispose` takes them off. No page, no Three.
import type { SoldierRole, WallBlow } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'
import type { RaidScore, Source, SquadScore, WaveScore } from './rules.ts'

/** Whose blow it is: where it is counted, and the squad it is to the credit of. */
interface Credit {
  source: Source
  squad: SoldierRole | null
}

interface Spec {
  source: string
  look: string
  /** ours: who stood at the cannon. What a shell breaks into is made of a copy of its spec, and so has it too */
  crew?: SoldierRole | 'hero'
}
interface Flying { spec: Spec }

/** Reached by name: what is gone one day is simply not counted apart. */
interface Inside {
  time?: number
  struck?: (b: WallBlow) => void
  dropped?: (h: unknown) => void
}

const SQUADS: readonly { role: SoldierRole; name: string }[] = [{ role: 'archer', name: 'Bows' }, { role: 'caster', name: 'Staffs' }, { role: 'guard', name: 'Spears' }]
const HERO: Credit = { source: 'hero', squad: null }
const DROP: Credit = { source: 'gate', squad: null }
const TROOP: Readonly<Record<SoldierRole, Credit>> = {
  archer: { source: 'garrison', squad: 'archer' }, caster: { source: 'garrison', squad: 'caster' }, guard: { source: 'garrison', squad: 'guard' },
}
const GUN: Readonly<Record<SoldierRole, Credit>> = {
  archer: { source: 'cannons', squad: 'archer' }, caster: { source: 'cannons', squad: 'caster' }, guard: { source: 'cannons', squad: 'guard' },
}
const OWN_GUN: Credit = { source: 'cannons', squad: null }

type Method = (...args: never[]) => unknown

/** Lays `make(what was there)` over a method of one object. The answer takes it off, or has it only pass on when somebody
 *  has laid theirs over it. */
function lay(o: object, name: string, make: (was: (...args: unknown[]) => unknown) => Method): () => void {
  const at = o as Record<string, unknown>
  const was = at[name]
  if (typeof was !== 'function') return () => undefined
  const own = Object.hasOwn(o, name)
  const plain = (...args: unknown[]): unknown => (was as Method).apply(o, args as never[])
  const ours = make(plain) as (...args: unknown[]) => unknown
  let on = true
  const mine = (at[name] = (...args: unknown[]): unknown => (on ? ours(...args) : plain(...args)))
  return () => {
    on = false
    if (at[name] !== mine) return
    if (own) at[name] = was
    else delete at[name]
  }
}

export class ScoreKeeper {
  readonly defense: CityDefense
  private readonly list: WaveScore[] = []
  private now: (WaveScore & { from: number }) | null = null
  private readonly by: Record<Source, number> = { cannons: 0, garrison: 0, hero: 0, gate: 0 }
  private readonly squads = new Map<SoldierRole, { felled: number; byCannon: number; damage: number }>(SQUADS.map((s) => [s.role, { felled: 0, byCannon: 0, damage: 0 }]))
  private ownCannon = 0
  private gateLow = 1
  private clock: number
  /** the blow being dealt; null: one that comes straight at the raid, which is the hero's (strikes, leaps, traps) */
  private credit: Credit | null = null
  /** who struck a raider last (whom fire fells later, they felled), and who is counted already */
  private readonly last = new Map<number, Credit>()
  private readonly down = new Set<number>()
  /** cannon shots that have left the barrel since the last step, and who fired them */
  private readonly fired: { shot: Flying; crew: SoldierRole | 'hero' }[] = []
  private readonly undo: (() => void)[] = []

  constructor(defense: CityDefense) {
    this.defense = defense
    this.clock = (defense as unknown as Inside).time ?? 0
    const { raid, walls } = defense
    const { shots, cannons, garrison } = walls
    this.undo.push(
      lay(cannons, 'fire', (fire) => (c: { gunner: number | 'player' | null }) => {
        const { gunner } = c
        const went = fire(c)
        const shot = shots.flying[shots.flying.length - 1]
        if (went && shot) this.fired.push({ shot, crew: typeof gunner === 'number' ? (garrison.soldiers.find((s) => s.id === gunner)?.role ?? 'archer') : 'hero' })
        return went
      }),
      lay(shots, 'step', (step) => (dt: number) => {
        // (not at the shot itself: a bought cannon puts its own shell in after it has fired)
        for (const { shot, crew } of this.fired) shot.spec = { ...shot.spec, crew }
        this.fired.length = 0
        return step(dt)
      }),
      lay(shots, 'blow', (blow) => (spec: Spec, ...rest: unknown[]) => this.as(this.ofShot(spec), () => blow(spec, ...rest))),
      lay(defense, 'struck', (struck) => (b: WallBlow) => (this.credit ? struck(b) : this.as(this.ofBlow(b), () => struck(b)))),
      lay(defense, 'dropped', (dropped) => (h: unknown) => this.as(DROP, () => dropped(h))),
      lay(raid, 'hurt', (hurt) => (id: number, b: unknown) => this.hurt(id, () => hurt(id, b))),
    )
    this.look()
  }

  private as<T>(c: Credit, what: () => T): T {
    const was = this.credit
    this.credit = c
    try {
      return what()
    } finally {
      this.credit = was
    }
  }

  private ofShot(s: Spec): Credit {
    if (s.source === 'cannon') return s.crew && s.crew !== 'hero' ? GUN[s.crew] : OWN_GUN
    if (s.source === 'troop') return s.look === 'arrow' ? TROOP.archer : TROOP.caster
    return HERO
  }

  /** A blow that no shot dealt: of ground that still burns where a shell came down, or a spear's. */
  private ofBlow(b: WallBlow): Credit {
    const zone = this.defense.walls.shots.zones.find((z) => z.x === b.x && z.z === b.z)
    if (zone) return this.ofShot(zone.spec)
    return b.source === 'troop' ? TROOP.guard : b.source === 'cannon' ? OWN_GUN : HERO
  }

  private hurt(id: number, deal: () => unknown): unknown {
    const r = this.defense.raid.raiders.find((o) => o.id === id)
    const was = r ? Math.max(0, r.hp) : 0
    const done = deal()
    const dealt = r ? was - Math.max(0, r.hp) : 0
    if (!(dealt > 0)) return done
    const c = this.credit ?? HERO
    this.last.set(id, c)
    if (c.squad) this.squads.get(c.squad)!.damage += dealt
    if (r!.hp <= 0) this.fell(id, c)
    return done
  }

  private fell(id: number, c: Credit): void {
    if (this.down.has(id)) return
    this.down.add(id)
    this.last.delete(id)
    this.by[c.source]++
    if (c === OWN_GUN) this.ownCannon++
    if (!c.squad) return
    const s = this.squads.get(c.squad)!
    s.felled++
    if (c.source === 'cannons') s.byCannon++
  }

  /** Once a frame, after the raid. */
  look(): void {
    const { raid } = this.defense
    // (the raid's own seconds: they stand while another screen is open)
    const time = (this.defense as unknown as Inside).time ?? 0
    const dt = Math.max(0, time - this.clock)
    this.clock = time
    const gate = this.gate
    this.gateLow = Math.min(this.gateLow, gate)
    // whoever burned to death: no blow told of it
    for (const r of raid.raiders) if (r.hp <= 0 && !this.down.has(r.id)) this.fell(r.id, this.last.get(r.id) ?? HERO)
    const fighting = raid.phase === 'wave'
    let w = this.now
    if (w) w.seconds += dt
    if (w && (!fighting || raid.wave !== w.wave)) {
      const beaten = raid.phase !== 'lost' || raid.wave !== w.wave
      const felled = Math.max(0, raid.felled - w.from)
      this.list.push({ wave: w.wave, felled, of: felled + (beaten ? 0 : raid.remaining), seconds: w.seconds, gate: beaten ? gate : 0, beaten })
      w = this.now = null
    }
    if (fighting && !w) this.now = { wave: raid.wave, felled: 0, of: 0, seconds: 0, gate: 1, beaten: false, from: raid.felled }
  }

  private get gate(): number {
    const p = this.defense.city.walls.parts.find((o) => o.kind === 'gate')
    return p ? Math.max(0, p.hp / p.maxHp) : 0
  }

  score(): RaidScore {
    const { raid, walls, city } = this.defense
    const men = walls.garrison.soldiers
    return {
      faction: walls.faction, held: raid.phase === 'held', wave: raid.wave, waves: RAID.waves, list: this.list.map((w) => ({ ...w })), felled: raid.felled,
      by: { ...this.by }, ownCannon: this.ownCannon, gate: this.gate, gateLow: this.gateLow, walls: city.report().walls,
      squads: SQUADS.map(({ role, name }): SquadScore => {
        const all = men.filter((m) => m.role === role)
        return { role, name, ...this.squads.get(role)!, alive: all.filter((m) => m.hp > 0).length, of: all.length }
      }),
    }
  }

  dispose(): void {
    for (const off of this.undo.splice(0).reverse()) off()
  }
}
