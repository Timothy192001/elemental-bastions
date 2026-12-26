// Morale in a base siege, Attack and Defend (pure), on the siege's own clock (`joinSieges`). Who falls is heard at
// `army.hit`; walls, turrets, champions and places are looked at once a step. A squad's pace is changed only while the army
// (outside) or the match (inside) takes its step and is put back to the very number after: the siege works it out anew from
// what it was, and other features lay theirs over it the same way.
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { turned } from '../../bases/integration/stage3/ground.ts'
import { FELT, Heart, MORALE, type Army } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
type Unit = NonNullable<SiegeMatch['inner']>['units'][number]

interface OutSquad { heart: Heart; band: Band; was: number; broken: boolean; shield: Band['march']['step'] }
/** `men`: how many it had at the last look. `heart` null: the enemy's. */
interface InUnit { heart: Heart | null; unit: Unit; was: number; men: number }

const SECTIONS = ['gate', 'weak-left', 'weak-right'] as const

export class SiegeMorale implements Followers, Army {
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  readonly squads: Heart[] = []
  private readonly mine: 'attack' | 'defend'
  private readonly out: OutSquad[] = []
  private readonly foes: { band: Band; broken: boolean }[] = []
  private readonly inside: InUnit[] = []
  private bandsWere = 0
  private readonly walls = SECTIONS.map(() => true)
  private readonly turrets: boolean[] = []
  private readonly places: boolean[] = []
  private heroUp = false
  private foeUp = false
  private live = true
  private readonly undo: () => void

  constructor(match: SiegeMatch) {
    this.match = match
    this.mine = match.o.player === 'defender' ? 'defend' : 'attack'
    this.muster()
    const { army } = match
    const armyStep = army.step
    const { hit } = army
    const matchStep = match.step
    const own: Pick<typeof army, 'step' | 'hit'> = {
      step: (dt) => {
        if (!this.live) return armyStep.call(army, dt)
        for (const q of this.out) {
          q.was = q.band.q.speed
          q.band.q.speed *= q.heart.pace
        }
        armyStep.call(army, dt)
        for (const q of this.out) q.band.q.speed = q.was
      },
      hit: (id, blow) => {
        const s = this.live ? army.soldier(id) : null
        const q = s && army.squadOf(s)
        if (!s || !q) return hit.call(army, id, blow)
        const steady = q.side === this.mine && blow.knock > 0 && this.of(q)?.heart.mood === 'high'
        const r = hit.call(army, id, steady ? { ...blow, knock: blow.knock * MORALE.shove } : blow)
        if (r?.killed) this.fell(q, s.x, s.z)
        return r
      },
    }
    const ownMatch: typeof matchStep = (dt) => {
      if (!this.live || match.stage !== 'inner') return matchStep.call(match, dt)
      for (const u of this.inside) {
        u.was = u.unit.speed
        if (u.heart) u.unit.speed *= u.heart.pace
      }
      matchStep.call(match, dt)
      for (const u of this.inside) u.unit.speed = u.was
    }
    army.step = own.step
    army.hit = own.hit
    match.step = ownMatch
    this.undo = () => {
      // (somebody laid theirs over this since: then it stays and only passes on)
      if (army.step === own.step) army.step = armyStep
      if (army.hit === own.hit) army.hit = hit
      if (match.step === ownMatch) match.step = matchStep
      for (const q of this.out) if (q.band.march.step === q.shield) delete (q.band.march as Partial<Band['march']>).step
    }
  }

  private of(q: Band['q']): OutSquad | null {
    for (const o of this.out) if (o.band.q === q) return o
    return null
  }

  /** Squads that are new on the field. They have the numbers of the siege's own cards. */
  private muster(): void {
    const { bands } = this.match
    if (bands.size === this.bandsWere) return
    this.bandsWere = bands.size
    for (const band of bands.values()) {
      if (band.q.side !== this.mine) {
        if (!this.foes.some((f) => f.band === band)) this.foes.push({ band, broken: false })
        continue
      }
      if (this.out.some((o) => o.band === band)) continue
      const n = this.squads.length
      const heart = new Heart(band.id, `Squad ${n + 1}`, n)
      const { step } = Object.getPrototypeOf(band.march) as Band['march']
      this.squads.push(heart)
      this.out.push({
        heart, band, was: 0, broken: false,
        shield: (dt, count, speed, goal) => step.call(band.march, dt, count, speed * (this.live ? heart.pace : 1), goal),
      })
    }
  }

  /** Every squad with somebody this near feels it; `but` does not. */
  private around(x: number, z: number, by: number, but: Heart | null = null): void {
    const far = MORALE.near ** 2
    for (const { heart, band } of this.out) {
      if (heart === but) continue
      for (const s of band.q.members) if ((s.x - x) ** 2 + (s.z - z) ** 2 <= far) {
        heart.feel(by)
        break
      }
    }
  }

  private all(by: number): void {
    for (const h of this.squads) if (h.men) h.feel(by)
  }

  private fell(q: Band['q'], x: number, z: number): void {
    const last = !q.members.length
    if (q.side !== this.mine) {
      this.around(x, z, FELT.foe)
      if (last) this.around(x, z, FELT.foeSquad)
      return
    }
    const heart = this.of(q)?.heart ?? null
    heart?.feel(FELT.own)
    this.around(x, z, last ? FELT.friendSquad : FELT.friend, heart)
  }

  /** The War Horn was blown; `answered`: the squads it reached. */
  horn(answered: readonly string[]): void {
    for (const h of this.squads) if (h.men && answered.includes(h.id)) h.rally()
  }

  step(dt: number): void {
    const { stage } = this.match
    if (stage === 'outer') this.stepOutside(dt)
    else if (stage === 'inner') this.stepInside(dt)
    this.look()
  }

  private stepOutside(dt: number): void {
    this.muster()
    for (const o of this.out) {
      const { q, march } = o.band
      o.heart.men = q.members.length
      o.heart.step(dt, q.broken)
      if (q.broken && !o.broken) this.around(q.members[0]?.x ?? 0, q.members[0]?.z ?? 0, FELT.friendSquad, o.heart)
      o.broken = q.broken
      // a squad under its shields goes by the shield's step. (the War Horn has one of its own there while it lasts)
      if (!Object.hasOwn(march, 'step')) march.step = o.shield
    }
    for (const f of this.foes) {
      const { q } = f.band
      if (q.broken && !f.broken && q.members.length) this.around(q.members[0].x, q.members[0].z, FELT.foeSquad)
      f.broken = q.broken
    }
  }

  /** Inside the walls a squad is one unit; the guards of the inner places are new squads with the army's heart. */
  private enter(): void {
    const { units } = this.match.inner!
    if (units.length === this.inside.length) return
    let men = 0
    let sum = 0
    for (const h of this.squads) {
      men += h.men
      sum += h.men * h.value
    }
    const heart = men ? sum / men : MORALE.start
    for (const unit of units) {
      if (this.inside.some((u) => u.unit === unit)) continue
      let h: Heart | null = null
      if ((unit.side === 'attacker') === (this.mine === 'attack')) {
        h = this.squads.find((q) => q.id === unit.id) ?? null
        if (!h) this.squads.push((h = new Heart(unit.id, `Squad ${this.squads.length + 1}`, this.squads.length, heart)))
      }
      this.inside.push({ heart: h, unit, was: unit.speed, men: unit.soldiers })
    }
    // (who did not come in is no squad any more)
    for (const h of this.squads) if (!this.inside.some((u) => u.heart === h)) h.men = 0
  }

  private stepInside(dt: number): void {
    this.enter()
    for (const u of this.inside) {
      const now = u.unit.soldiers
      const lost = u.men - now
      u.men = now
      if (u.heart) {
        u.heart.men = now
        u.heart.step(dt)
      }
      if (lost <= 0) continue
      const by = u.heart ? (now ? FELT.friend : FELT.friendSquad) : FELT.foe
      for (let i = 0; i < lost; i++) {
        u.heart?.feel(FELT.own)
        this.aroundInside(u.unit.x, u.unit.z, by, u.heart)
      }
    }
    const { zones } = this.match.inner!
    for (let i = 0; i < zones.length; i++) {
      if (zones[i].taken && !this.places[i]) this.all(this.mine === 'attack' ? FELT.place : -FELT.place)
      this.places[i] = zones[i].taken
    }
  }

  private aroundInside(x: number, z: number, by: number, but: Heart | null = null): void {
    for (const u of this.inside) {
      if (u.heart && u.heart !== but && u.men > 0 && (u.unit.x - x) ** 2 + (u.unit.z - z) ** 2 <= MORALE.nearInside ** 2) u.heart.feel(by)
    }
  }

  private felt(x: number, z: number, by: number): void {
    if (this.match.stage === 'inner') this.aroundInside(turned(x), turned(z), by)
    else this.around(x, z, by)
  }

  /** Walls, turrets and the two who lead. */
  private look(): void {
    const { match: m } = this
    // (the siege pauses in the very step in which a wall gives way)
    for (let i = 0; i < SECTIONS.length; i++) {
      if (!this.walls[i] || m.sectionShare(SECTIONS[i]) > 0) continue
      this.walls[i] = false
      this.all(this.mine === 'attack' ? FELT.wall : -FELT.wall)
    }
    if (m.stage === 'closed') return
    const list = m.turrets.turrets
    if (m.stage === 'outer') for (let i = 0; i < list.length; i++) {
      const down = list[i].hp <= 0
      if (down && !this.turrets[i]) this.felt(list[i].x, list[i].z, this.mine === 'attack' ? FELT.turret : -FELT.turret)
      this.turrets[i] = down
    }
    const me = this.mine === 'attack' ? 'attacker' : 'defender'
    const hero = m.leader(me)
    if (this.heroUp && hero && !hero.up) this.felt(hero.x, hero.z, FELT.hero)
    this.heroUp = !!hero?.up
    const foe = m.leader(me === 'attacker' ? 'defender' : 'attacker')
    if (this.foeUp && foe && !foe.up) this.felt(foe.x, foe.z, FELT.foeChampion)
    this.foeUp = !!foe?.up
  }

  info(): Record<string, unknown> {
    return { id: 'army-morale-waves', squads: this.squads.filter((h) => h.men).map((h) => ({ id: h.id, value: +h.value.toFixed(3), mood: h.mood, pace: +h.pace.toFixed(3) })) }
  }

  dispose(): void {
    this.live = false
    this.undo()
  }
}
