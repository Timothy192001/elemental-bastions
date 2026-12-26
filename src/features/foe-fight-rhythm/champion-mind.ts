// How the enemy hero of a base siege fights the player's own, man to man (pure). It measures them, draws back in plain
// sight, strikes the ground it showed, and stands open: each faction in its own time (`HERO_RHYTHM`). Whom it goes for and
// where it walks otherwise stay the match's.
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { CHAMPION, walkChampion, type Champion, type ChampionMind } from '../../bases/integration/stage3/champion.ts'
import { covered, HERO, HERO_RHYTHM, offFront, pace, shownFor, type HeroRhythm } from './rhythm.ts'

export type HeroPhase = 'measure' | 'close' | 'wind' | 'open'

/** What is told of it. `sign`: a blow is on its way, over this ground, in this long; `side`: which way a sweep goes. */
export interface HeroTold {
  sign(c: Champion, seconds: number, reach: number, half: number, side: number): void
  /** every tick of a wind-up: where the ground is now */
  aim(x: number, z: number, yaw: number): void
  struck(c: Champion, hit: boolean): void
  broken(c: Champion): void
}

type Collide = (p: Champion, r: number) => void

export class HeroMind implements ChampionMind {
  readonly rhythm: HeroRhythm
  phase: HeroPhase = 'measure'
  /** counts, for checks */
  attacks = 0
  blows = 0
  hits = 0
  breaks = 0
  private readonly rnd: () => number
  private readonly k: number
  private readonly told: HeroTold
  /** seconds left of measuring or of standing open; into the blow on its way, and all of it */
  private left: number
  private t = 0
  private dur = 1
  private blow = 0
  private side = 1
  private gone = 0
  /** where the blow comes from and which way, once it is settled */
  private readonly from = { x: 0, z: 0, yaw: 0 }
  private readonly to = { x: 0, z: 0 }

  constructor(faction: FactionId, trophies: number, seed: number, told: HeroTold) {
    this.rhythm = HERO_RHYTHM[faction]
    this.k = pace(trophies)
    this.rnd = makeRng(seed * 7 + 11)
    this.told = told
    this.left = HERO.grace + this.measure()
  }

  /** Its guard is up: a blow from the front counts for `rhythm.guard`. */
  get guards(): boolean {
    return !!this.rhythm.guard && (this.phase === 'measure' || this.phase === 'close')
  }

  /** What a blow from (x, z) does to it. */
  takes(c: Champion, x: number, z: number): number {
    return this.guards && c.stun <= 0 && offFront(c.x, c.z, c.yaw, x, z) < 1.2 ? this.rhythm.guard! : 1
  }

  private measure(): number {
    const [a, b] = this.rhythm.measure
    return (a + (b - a) * this.rnd()) * this.k
  }

  step(c: Champion, hero: { readonly x: number; readonly z: number }, dt: number, collide: Collide, strike: (damage: number, knock: number) => void): void {
    const r = this.rhythm
    const pace = CHAMPION.speed * r.speed
    if (this.gone > HERO.away) this.left = Math.max(this.left, HERO.grace)
    this.gone = 0
    if (r.firm && this.phase === 'wind') c.stun = 0
    if (c.stun > 0) {
      // (the blow it was drawing back for is lost)
      if (this.phase === 'wind') {
        this.breaks++
        this.told.broken(c)
        this.rest(HERO.broken)
        c.swing = -1
      }
      walkChampion(c, null, 0, dt, collide)
      return
    }
    const dx = c.x - hero.x
    const dz = c.z - hero.z
    const d = Math.sqrt(dx * dx + dz * dz) || 0.01
    if (this.phase === 'measure') {
      // round the hero, face to face; the clock runs only once it is there
      const turn = (this.side * r.round * pace * 0.5) / Math.max(1.5, d)
      const sin = Math.sin(turn)
      const cos = Math.cos(turn)
      const ux = (dx * cos + dz * sin) / d
      const uz = (dz * cos - dx * sin) / d
      this.to.x = hero.x + ux * r.stand
      this.to.z = hero.z + uz * r.stand
      walkChampion(c, this.to, 0.02, dt, collide, d > r.stand + 1 ? pace : pace * Math.max(0.4, r.round), hero)
      if (d < r.stand + 1.5) this.left -= dt
      if (this.left <= 0) this.phase = 'close'
      return
    }
    if (this.phase === 'close') {
      walkChampion(c, hero, r.from - 0.1, dt, collide, pace)
      if (d <= r.from) {
        this.attacks++
        this.blow = 0
        this.draw(c)
      }
      return
    }
    if (this.phase === 'wind') {
      this.wind(c, hero, d, dt, collide, strike)
      return
    }
    walkChampion(c, null, 0, dt, collide)
    this.left -= dt
    if (this.left > 0) return
    this.phase = 'measure'
    this.left = this.measure()
    this.side = this.rnd() < 0.5 ? -1 : 1
  }

  /** The next blow of the attack is drawn back. */
  private draw(c: Champion): void {
    const r = this.rhythm
    this.phase = 'wind'
    this.t = 0
    this.dur = shownFor(r, this.blow, this.k)
    if (this.blow) this.side = -this.side
    this.from.x = c.x
    this.from.z = c.z
    this.from.yaw = c.yaw
    this.told.sign(c, this.dur, this.covers, r.half, this.side)
  }

  /** (the rush is part of the first blow) */
  private get covers(): number {
    return this.rhythm.reach + (this.blow ? 0 : this.rhythm.dash)
  }

  private wind(c: Champion, hero: { readonly x: number; readonly z: number }, d: number, dt: number, collide: Collide, strike: (damage: number, knock: number) => void): void {
    const r = this.rhythm
    const { from } = this
    this.t += dt
    const locked = this.t >= this.dur * HERO.lock
    c.swing = -1
    if (locked && r.dash && !this.blow && this.t > this.dur - HERO.rush && d > 1.3) {
      const v = (r.dash / HERO.rush) * dt
      c.x += Math.sin(from.yaw) * v
      c.z += Math.cos(from.yaw) * v
    }
    // (99: it only turns)
    walkChampion(c, locked ? null : hero, 99, dt, collide)
    if (!locked) {
      from.x = c.x
      from.z = c.z
      from.yaw = c.yaw
    }
    this.told.aim(from.x, from.z, from.yaw)
    // the arm goes back as slowly as the blow is shown
    c.swing = CHAMPION.hitAt * Math.min(1, this.t / this.dur) * 0.98
    if (this.t < this.dur) return
    c.swing = CHAMPION.hitAt
    this.blows++
    const hit = covered(from.x, from.z, from.yaw, this.covers, r.half, hero.x, hero.z)
    if (hit) {
      this.hits++
      strike(CHAMPION.damage * c.power * r.power, r.knock)
    }
    this.told.struck(c, hit)
    if (this.phase !== 'wind') return
    if (++this.blow <= r.next.length) {
      this.draw(c)
      return
    }
    if (r.back) {
      c.kx -= Math.sin(c.yaw) * r.back
      c.kz -= Math.cos(c.yaw) * r.back
    }
    this.rest(r.open * this.k)
  }

  private rest(seconds: number): void {
    this.phase = 'open'
    this.left = seconds
  }

  leave(c: Champion, dt: number): void {
    this.gone += dt
    if (this.phase !== 'wind') return
    this.told.broken(c)
    c.swing = -1
    this.rest(HERO.broken)
  }

  /** The feature goes: the match has its hero back as it was. */
  release(c: Champion): void {
    if (this.phase === 'wind') {
      c.swing = -1
      this.told.broken(c)
    }
    c.cool = Math.max(c.cool, 0.5)
    if (c.mind === this) delete c.mind
  }
}
