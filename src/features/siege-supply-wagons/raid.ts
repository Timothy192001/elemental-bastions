// Supply wagons in the raid on the walkable city ("Defend"): one behind each wave. `CityDefense` has no door for them, so its
// `update` is laid over on that one object, and each wagon has a stand-in among the raiders: wall cannons, throws, archers,
// sorties and the hero find it like anybody else. A wagon lost slows the raiders of the next push, by the raid's own `slow`.
import type { CityDefense, DefenseSound, Raid, Raider } from '../../bases/integration/city-defense/index.ts'
import { RAIDERS } from '../../bases/integration/city-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { Convoy, SHORT, stands, type Point, type Wagon } from './rules.ts'

export const RAID_TRAIL = {
  /** seconds into a wave: its first ranks are well ahead by then */
  joins: 6,
  /** m before the city's middle where it comes from and stands, and to a side */
  from: 108,
  stand: 76,
  aside: 9,
  /** blades of the wave who come with it instead: they do not reach the gate, so the raid weighs what it did */
  crew: 4,
  crewed: 1,
  hp: 200,
  speed: 2.4,
  radius: 1.5,
  /** past any number the raid, its champions (their own) and its trebuchets (910 000) give out */
  id: 920_000,
  /** with nobody else left to fight for, its drovers leave it after so many seconds: no wave hangs on a wagon */
  alone: 12,
  /** seconds from its fall until the garrison has the supplies in, once the wave is beaten */
  carried: 1.6,
} as const

/** The raid's features know a stand-in by health no raider of its own has. */
const STAND_IN = 1e6
const OWN = 1e5
/** seconds of `slow` the raiders are told of again and again; a longer one is a defender's doing and is left alone */
const TOUCH = 0.3

type Draw = (raid: { raiders: Raider[]; pots: Raid['pots'] }, ...rest: unknown[]) => void
/** What is reached of the raid by name; a part that is gone one day is simply not used. */
interface Inside {
  o?: { onSound?: (s: DefenseSound, at: Point) => void }
  hero?: { x: number; y: number; z: number } | null
  time?: number
  looks?: { update: Draw }
}

export class RaidWagons {
  readonly defense: CityDefense
  readonly faction: FactionId
  readonly convoy: Convoy
  /** the camera of the last frame, for whoever draws them */
  camera: { from: { x: number; y: number; z: number }; dir: { x: number; y: number; z: number } } | null = null
  private readonly proxies = new Map<Wagon, Raider>()
  private readonly unseen = new Set<Raider>()
  private readonly inside: Inside
  private readonly own: CityDefense['update']
  private readonly wrapped: CityDefense['update']
  private readonly undraw: () => void
  private clock: number
  private wave = 0
  private t = 0
  private alone = 0
  private gone = false

  constructor(defense: CityDefense, pay: () => string) {
    this.defense = defense
    this.faction = RAIDERS[defense.walls.faction]
    const inside = (this.inside = defense as unknown as Inside)
    this.clock = inside.time ?? 0
    this.convoy = new Convoy({
      down: (w) => this.sound({ by: 'siege', cue: 'collapse', size: 0.7 }, w),
      take: (d) => {
        this.sound({ by: 'element', cue: 'thump', size: 0.5 }, d)
        return pay()
      },
      // (the garrison brings them in after the wave, however long that takes)
    }, Infinity)
    this.undraw = this.hide()
    this.own = defense.update
    this.wrapped = (dt, f) => {
      this.own.call(defense, dt, f)
      if (this.gone || inside.time === undefined) return
      this.camera = f.camera
      // (the raid's own clock: held up, it stands still for everybody)
      const step = Math.min(0.1, Math.max(0, inside.time - this.clock))
      this.clock = inside.time
      if (step > 0) this.step(step)
    }
    defense.update = this.wrapped
  }

  /** The raid would draw a stand-in as a ram. */
  private hide(): () => void {
    const { looks } = this.inside
    const was = looks?.update
    if (!looks || !was) return () => undefined
    const own = Object.hasOwn(looks, 'update')
    const seen: Raider[] = []
    const mine: Draw = (raid, ...rest) => {
      if (!this.unseen.size) return was.call(looks, raid, ...rest)
      seen.length = 0
      for (const r of raid.raiders) if (!this.unseen.has(r)) seen.push(r)
      was.call(looks, { raiders: seen, pots: raid.pots }, ...rest)
    }
    looks.update = mine
    return () => {
      if (looks.update !== mine) return
      if (own) looks.update = was
      else delete (looks as Partial<typeof looks>).update
    }
  }

  private step(dt: number): void {
    const { convoy, inside } = this
    const { raid } = this.defense
    if (raid.wave !== this.wave) {
      this.wave = raid.wave
      this.t = this.alone = 0
    }
    if (raid.phase === 'lost') return convoy.clear()
    if (raid.phase === 'wave') {
      const before = this.t
      this.t += dt
      if (before < RAID_TRAIL.crewed && this.t >= RAID_TRAIL.crewed) this.crew()
      if (before < RAID_TRAIL.joins && this.t >= RAID_TRAIL.joins) this.enter()
    }
    // whoever is out there besides the stand-ins, this feature's and others'
    let others = (raid as unknown as { owed?: unknown[] }).owed?.length ?? 0
    for (const r of raid.raiders) if (r.hp > 0 && r.most < OWN) others++
    if (others && convoy.march(dt)) for (const r of raid.raiders) {
      if (r.hp <= 0 || r.most >= OWN || r.slow > TOUCH) continue
      r.slow = TOUCH
      r.drag = SHORT.slow
    }
    this.alone = others ? 0 : this.alone + dt
    for (const w of convoy.wagons) if (stands(w)) {
      const r = this.proxies.get(w)!
      if (r.hp < w.hp) convoy.hurt(w, w.hp - r.hp, SHORT.raid)
      else if (this.alone > RAID_TRAIL.alone || raid.phase !== 'wave') {
        r.hp = 0
        convoy.wreck(w)
      }
    }
    // (the road is clear: what still lies there is carried in through the gate)
    if (raid.phase !== 'wave') for (const d of convoy.drops) if (d.on && (raid.over || d.t > RAID_TRAIL.carried)) convoy.take(d)
    const h = inside.hero
    convoy.step(dt, h && h.y < 1.5 ? h : null, RAID_TRAIL.speed)
    for (const [w, r] of this.proxies) {
      if (w.state === 'gone') {
        this.release(r)
        this.proxies.delete(w)
        continue
      }
      // (the raid leaves a stunned raider where it is; no blow shoves a wagon)
      r.stun = 9
      r.x = w.x
      r.z = w.z
      r.vx = r.vz = r.vy = r.y = 0
    }
  }

  /** Its drovers are men of the wave, taken from the end of the queue before the last ranks set out. */
  private crew(): void {
    const { owed } = this.defense.raid as unknown as { owed?: string[] }
    for (let n: number = RAID_TRAIL.crew, k = (owed?.length ?? 0) - 1; owed && n && k >= 0; k--) if (owed[k] === 'blade') {
      owed.splice(k, 1)
      n--
    }
  }

  private enter(): void {
    const x = (this.wave % 2 ? -1 : 1) * RAID_TRAIL.aside
    const w = this.convoy.send([{ x: x * 0.6, z: RAID_TRAIL.from }, { x, z: RAID_TRAIL.stand }], RAID_TRAIL.hp)
    const { garrison } = this.defense.walls
    const r = {
      id: RAID_TRAIL.id + w.index, kind: 'ram', role: 'guard', post: null, x: w.x, y: 0, z: w.z, vx: 0, vy: 0, vz: 0, yaw: Math.PI, r: RAID_TRAIL.radius,
      // (gunners go for it before the men on the road only when told to: "Focus")
      get breacher() { return garrison.breachersFirst },
      set breacher(_: boolean) { /* not theirs to say */ },
      hp: w.hp, most: STAND_IN, slow: 0, drag: 0, stun: 9, burn: 0, wait: 9, since: 9, dead: 0, stride: 0, lane: x, arrived: false,
    } as Raider
    this.proxies.set(w, r)
    this.unseen.add(r)
    this.defense.raid.raiders.push(r)
    this.sound({ by: 'siege', cue: 'creak', size: 1 }, w)
  }

  private sound(s: DefenseSound, at: Point): void {
    this.inside.o?.onSound?.(s, at)
  }

  private release(r: Raider): void {
    const { raiders } = this.defense.raid
    const i = raiders.indexOf(r)
    if (i >= 0) raiders.splice(i, 1)
    this.unseen.delete(r)
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const r of this.proxies.values()) this.release(r)
    this.proxies.clear()
    this.convoy.clear()
    // (back to what was there before, unless somebody has laid theirs over ours since)
    if (this.defense.update === this.wrapped) this.defense.update = this.own
    this.undraw()
  }
}
