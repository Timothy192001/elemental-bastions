// Supply wagons behind the enemy's waves (pure): every number, a wagon's road, its wreck, the supplies it drops, and how long
// the enemy goes short once one is lost. No page, no Three. `siege.ts` and `raid.ts` put a convoy into their fights.

export const WAGON = {
  hp: 280,
  /** m/s: slower than the soldiers it follows */
  speed: 3,
  radius: 1.6,
  tall: 3,
  /** a wheel's radius, m */
  wheel: 0.55,
} as const

/** A beaten wagon breaks down, lies there, and sinks away. */
export const WRECK = { fall: 0.8, lie: 4, gone: 6 } as const

/** What it drops: base gold and essence, how near the hero has to come, and how long it lies there (s). */
export const SUPPLIES = { gold: 20, essence: 2, reach: 2.6, lies: 60 } as const

/** A lost wagon takes this share of the enemy's pace, for so many seconds of a push; two lost at once add up to `most`. */
export const SHORT = { slow: 0.4, siege: 16, raid: 10, most: 30 } as const

/** Seconds a word stands over the field. */
export const NOTE = 2.8

export interface Point { x: number; z: number }
export type WagonState = 'rolling' | 'standing' | 'down' | 'gone'

export interface Wagon extends Point {
  readonly index: number
  readonly way: readonly Point[]
  readonly maxHp: number
  hp: number
  yaw: number
  state: WagonState
  /** seconds in this state, and metres rolled: its wheels turn by them */
  t: number
  rolled: number
}

export interface Drop extends Point { on: boolean; t: number }
export interface Note extends Point { what: 'slowed' | 'loot'; t: number }

export const stands = (w: Wagon): boolean => w.state === 'rolling' || w.state === 'standing'

/** Along its way by what it has rolled. True on the step it arrives. */
export function roll(w: Wagon, dt: number, speed: number = WAGON.speed): boolean {
  w.rolled += speed * dt
  let left = w.rolled
  for (let i = 1; i < w.way.length; i++) {
    const a = w.way[i - 1]
    const b = w.way[i]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const d = Math.sqrt(dx * dx + dz * dz)
    if (left < d) {
      w.x = a.x + (dx * left) / d
      w.z = a.z + (dz * left) / d
      const turn = Math.atan2(dx, dz) - w.yaw
      w.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 2.5)
      return false
    }
    left -= d
  }
  const end = w.way[w.way.length - 1]
  w.rolled -= left
  w.x = end.x
  w.z = end.z
  w.state = 'standing'
  w.t = 0
  return true
}

export interface ConvoyHost {
  /** a wagon has been broken */
  down(w: Wagon): void
  /** the supplies are taken: into the purse with them. What is written over the place. */
  take(d: Drop): string
}

/** All the wagons of one fight, what they dropped, and what their loss costs the enemy. */
export class Convoy {
  readonly wagons: Wagon[] = []
  readonly drops: readonly Drop[] = Array.from({ length: 4 }, () => ({ on: false, t: 0, x: 0, z: 0 }))
  readonly notes: readonly Note[] = Array.from({ length: 4 }, () => ({ what: 'slowed', t: NOTE, x: 0, z: 0 }))
  /** seconds of a push the enemy still goes short */
  short = 0
  broken = 0
  taken = 0
  /** the last words of `ConvoyHost.take` */
  loot = ''
  private readonly host: ConvoyHost
  private readonly lies: number

  /** `lies`: seconds until supplies nobody took are gone. */
  constructor(host: ConvoyHost, lies: number = SUPPLIES.lies) {
    this.host = host
    this.lies = lies
  }

  /** `ahead`: metres of its way that lie behind it already. */
  send(way: readonly Point[], hp: number = WAGON.hp, ahead = 0): Wagon {
    const [a, b] = way
    const w: Wagon = { index: this.wagons.length, way, hp, maxHp: hp, x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z), state: 'rolling', t: 0, rolled: ahead }
    roll(w, 0)
    this.wagons.push(w)
    return w
  }

  /** A blow. False when it met nothing. `seconds`: how long the enemy goes short if it was the last. */
  hurt(w: Wagon, damage: number, seconds: number): boolean {
    if (!stands(w) || !(damage > 0)) return false
    w.hp -= damage
    if (w.hp > 0) return true
    this.wreck(w)
    this.broken++
    this.short = Math.min(SHORT.most, this.short + seconds)
    this.note('slowed', w)
    const d = this.drops.find((q) => !q.on) ?? this.drops[0]
    d.on = true
    d.t = 0
    d.x = w.x
    d.z = w.z
    this.host.down(w)
    return true
  }

  /** Broken down, or left by its drovers: nobody gains by it. */
  wreck(w: Wagon): void {
    w.hp = 0
    w.state = 'down'
    w.t = 0
  }

  /** One step of everything but the enemy's going short, which only counts while it marches. */
  step(dt: number, hero: Point | null, speed?: number): void {
    for (const w of this.wagons) {
      if (w.state === 'gone') continue
      w.t += dt
      if (w.state === 'rolling') roll(w, dt, speed)
      else if (w.state === 'down' && w.t > WRECK.gone) w.state = 'gone'
    }
    for (const n of this.notes) if (n.t < NOTE) n.t += dt
    for (const d of this.drops) {
      if (!d.on) continue
      d.t += dt
      // (first the wagon has to fall apart: it is seen before it is taken)
      if (hero && d.t > WRECK.fall && (hero.x - d.x) ** 2 + (hero.z - d.z) ** 2 < SUPPLIES.reach ** 2) this.take(d)
      else if (d.t > this.lies) d.on = false
    }
  }

  take(d: Drop): void {
    if (!d.on) return
    d.on = false
    this.taken++
    this.loot = this.host.take(d)
    this.note('loot', d)
  }

  /** The enemy has marched for `dt`. True while it goes short. */
  march(dt: number): boolean {
    if (this.short <= 0) return false
    this.short = Math.max(0, this.short - dt)
    return true
  }

  /** The fight is over, or has moved on. */
  clear(): void {
    for (const w of this.wagons) if (stands(w)) this.wreck(w)
    for (const d of this.drops) d.on = false
    this.short = 0
  }

  private note(what: Note['what'], at: Point): void {
    let n = this.notes[0]
    for (const q of this.notes) if (q.t > n.t) n = q
    n.what = what
    n.t = 0
    n.x = at.x
    n.z = at.z
  }

  info(): Record<string, unknown> {
    return {
      broken: this.broken, taken: this.taken, short: +this.short.toFixed(1), loot: this.loot,
      wagons: this.wagons.map((w) => ({ state: w.state, hp: Math.round(w.hp), x: +w.x.toFixed(1), z: +w.z.toFixed(1), yaw: +w.yaw.toFixed(2) })),
      drops: this.drops.filter((d) => d.on).map((d) => ({ x: +d.x.toFixed(1), z: +d.z.toFixed(1) })),
    }
  }
}

/** What went into the purse, in a few words. */
export function lootWords(added: { gold: number; essence: number } | null): string {
  if (!added) return 'Supplies taken'
  const parts = [added.gold > 0 ? `+${added.gold} gold` : '', added.essence > 0 ? `+${added.essence} essence` : ''].filter(Boolean)
  return parts.join('  ') || 'Your vault is full'
}
