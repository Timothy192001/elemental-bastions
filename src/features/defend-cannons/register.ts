// Defend cannons: in the raid on the walkable city ("Defend") the order that stands decides what the player's own cannon
// is for. While the army holds the walls it fires the city's elemental shell: Tide a hydro-burst, Stone a boulder volley,
// Flame a mortar, Gale a knockback blast. While the army is out in the field it fires covering shells: whoever they strike
// stands open to the soldiers' blows. The choice is made with the orders that are there already, and the cannon's own
// plate says which shell is in it. No button, no key, no draw call is added. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { landing, throwIn, type Vec3 } from '../../bases/city-expansion/wall-defense/ballistics.ts'
import type { OrderCall, ShotSpec, SoldierOrder, WallBlow, WallCannon } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { plumes } from '../../game/plumes.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'

// ---- rules (pure) ----

export type Tactic = 'walls' | 'sally'

/** An army sent out of the gate is a sally; every other order holds the walls. */
export const tacticOf = (order: SoldierOrder | null): Tactic => (order === 'forward-sally' ? 'sally' : 'walls')

/** Set by whole raids played without a picture (defend-cannons.test.ts). */
export const DEFEND_CANNONS = {
  /** an elemental shell takes this many times as long to load as a plain one */
  load: 1.1,
  tide: { roll: 14, speed: 13, knock: 9, freeze: 0.8 },
  /** three boulders side by side (radians between two), each this share of the one, with so many shards */
  stone: { fan: 0.1, share: 0.75, shards: 3 },
  /** two more bombs after the first: seconds between them, and metres each falls nearer the wall, where the crowd walks to */
  flame: { more: 2, share: 0.5, after: 0.8, creep: 3.2, near: 9 },
  gale: { harder: 1.5, knock: 1.6, launch: 1.4, stagger: 0.6, roll: 11, speed: 22 },
  sally: {
    /** soldiers' blows while they are out, and on top of it on somebody a covering shell has struck, for so many seconds */
    army: 1.15,
    open: 1.5,
    time: 5,
  },
} as const

export const SHELL_NAMES: Readonly<Record<FactionId, string>> = { tide: 'Hydro-burst', stone: 'Boulder volley', flame: 'Flame mortar', gale: 'Knockback blast' }
export const COVERING = 'Covering fire'

export const shellName = (f: FactionId, t: Tactic): string => (t === 'sally' ? COVERING : SHELL_NAMES[f])

/** What the captain adds to the two orders that are the choice (as long as the wall's own words, for the same banner). */
export function callText(f: FactionId, order: SoldierOrder): string | null {
  if (order === 'forward-sally') return 'Cover us with a cannon! Mark them!'
  return order === 'man-cannons' ? `Take a cannon! ${SHELL_NAMES[f]} is loaded!` : null
}

export interface Launch {
  spec: ShotSpec
  from: Vec3
  v: Vec3
}

/** The elemental shell a plain one becomes: the first takes its place in the air, so it lands where the ring was. What a
 *  bought cannon tier has added to the plain shell stays in it. */
export function elementalShells(s: ShotSpec, from: Vec3, v: Vec3, ground: (x: number, z: number) => number): Launch[] {
  const D = DEFEND_CANNONS
  if (s.faction === 'tide') return [{ spec: { ...s, look: 'wave', freeze: (s.freeze ?? 0) * D.tide.freeze, knock: D.tide.knock, roll: D.tide.roll, rollSpeed: D.tide.speed }, from, v }]
  if (s.faction === 'gale') return [{ spec: { ...s, damage: s.damage * D.gale.harder, stagger: D.gale.stagger, knock: (s.knock ?? 0) * D.gale.knock, launch: (s.launch ?? 0) * D.gale.launch, roll: D.gale.roll, rollSpeed: D.gale.speed }, from, v }]
  if (s.faction === 'stone') {
    const spec: ShotSpec = { ...s, damage: s.damage * D.stone.share, shards: D.stone.shards }
    return [0, -1, 1].map((side) => {
      const [sin, cos] = [Math.sin(side * D.stone.fan), Math.cos(side * D.stone.fan)]
      return { spec, from, v: { x: v.x * cos + v.z * sin, y: v.y, z: v.z * cos - v.x * sin } }
    })
  }
  const out: Launch[] = [{ spec: s, from, v }]
  const mark = landing(from, v, s.gravity, ground)
  const flat = Math.hypot(mark.x - from.x, mark.z - from.z) || 1
  const spec: ShotSpec = { ...s, damage: s.damage * D.flame.share }
  for (let i = 1; i <= D.flame.more; i++) {
    // (never back onto the walls)
    const k = Math.max(0, Math.min(i * D.flame.creep, flat - D.flame.near)) / flat
    const x = mark.x + (from.x - mark.x) * k
    const z = mark.z + (from.z - mark.z) * k
    out.push({ spec, from, v: throwIn(from, { x, y: ground(x, z), z }, s.gravity, mark.time + i * D.flame.after) })
  }
  return out
}

// ---- one raid ----

/** The raid's own answer to a blow, which it keeps to itself. */
interface Inside {
  struck?: (b: WallBlow) => void
}

const GOLD = 0xffd27a

/** Lies over that one raid's own objects (never their classes) and is taken off again with it. */
export class DefendCannons {
  readonly raid: CityDefense
  /** elemental and covering shells the player has fired, for checks */
  readonly fired: Record<Tactic, number> = { walls: 0, sally: 0 }
  private readonly undo: (() => void)[] = []
  /** raiders standing open, and until when by the raid's clock */
  private readonly open = new Map<number, number>()
  private clock = 0
  /** the last shot that has been looked at */
  private newest = 0
  private gone = false

  constructor(raid: CityDefense) {
    this.raid = raid
    const { walls } = raid
    for (const s of walls.shots.flying) this.newest = Math.max(this.newest, s.id)
    const inside = raid as unknown as Inside
    if (typeof inside.struck !== 'function') throw new Error('the raid takes its blows in another way now')
    this.lay(walls.shots, 'step', (own) => (dt: number) => {
      this.clock += dt
      this.load()
      own(dt)
    })
    this.lay(inside as Required<Inside>, 'struck', (own) => (b: WallBlow) => own(this.weigh(b)))
    if (walls.hud) this.words(walls.hud)
  }

  get tactic(): Tactic {
    return tacticOf(this.raid.walls.order)
  }

  isOpen(id: number): boolean {
    return (this.open.get(id) ?? 0) > this.clock
  }

  private lay<T extends object, K extends keyof T>(on: T, name: K, make: (own: T[K]) => T[K]): void {
    const was = on[name] as unknown as (...a: unknown[]) => unknown
    const passOn = ((...a: unknown[]) => was.apply(on, a)) as T[K]
    const mine = make(passOn) as unknown as (...a: unknown[]) => unknown
    const had = Object.hasOwn(on, name)
    const laid = ((...a: unknown[]) => (this.gone ? was.apply(on, a) : mine(...a))) as T[K]
    on[name] = laid
    this.undo.push(() => {
      // (one that somebody has laid theirs over stays, and only passes on)
      if (on[name] !== laid) return
      if (had) on[name] = was as T[K]
      else delete on[name]
    })
  }

  /** Before the shots fly on: the one the player has just let go. Whatever a cannon's tier did to it is done by now. */
  private load(): void {
    const { shots, manning, space } = this.raid.walls
    const { flying } = shots
    const before = this.newest
    let mine: (typeof flying)[number] | null = null
    for (let i = 0; i < flying.length; i++) {
      const s = flying[i]
      if (s.id <= before) continue
      this.newest = Math.max(this.newest, s.id)
      if (manning && s.age === 0 && s.spec.source === 'cannon' && s.spec.look !== 'shard' && atMouth(manning, s.p)) mine = s
    }
    if (!mine || !manning) return
    this.fired[this.tactic]++
    if (this.tactic === 'sally') return
    const [first, ...more] = elementalShells(mine.spec, { ...mine.p }, mine.v, space.ground)
    mine.spec = first.spec
    for (const m of more) this.newest = Math.max(this.newest, shots.fire(m.spec, m.from, m.v).id)
    manning.load *= DEFEND_CANNONS.load
    manning.loadTime *= DEFEND_CANNONS.load
  }

  private weigh(b: WallBlow): WallBlow {
    if (this.tactic !== 'sally') return b
    const { army, open, time } = DEFEND_CANNONS.sally
    if (b.source === 'cannon') {
      if (!this.isOpen(b.foe)) this.show(b.foe, 1.3, 0.6)
      this.open.set(b.foe, this.clock + time)
      return b
    }
    if (b.source !== 'troop') return b
    const wide = this.isOpen(b.foe)
    if (wide) this.show(b.foe, 0.7, 0.2)
    return { ...b, damage: b.damage * army * (wide ? open : 1) }
  }

  /** A gleam on somebody who stands open, from the pool of cards every feature draws on. */
  private show(id: number, size: number, life: number): void {
    const cards = plumes()
    const r = cards && this.raid.raid.raiders.find((o) => o.id === id)
    if (cards && r) cards.glow(r.x, r.y + 1.3, r.z, life, size, GOLD, 0.7)
  }

  /** The plate over the player's cannon names the shell that is in it, and the captain says what an order means for the player. */
  private words(hud: NonNullable<CityDefense['walls']['hud']>): void {
    const plate = hud.root.querySelector<HTMLElement>('.ebwd-name')
    const { faction } = this.raid.walls
    let shown = ''
    this.lay(hud, 'update', (own) => (v) => {
      own(v)
      // (beside a cannon it stays as it is: on an upright phone it already touches the surge gauge there)
      if (!plate || v.cannon?.state !== 'mine') return void (shown = '')
      const text = `${v.cannon.name}: ${shellName(faction, this.tactic)}`
      // (its own words come back only when another cannon is in reach, or this one is taken or left)
      if (text === shown && plate.textContent === text) return
      plate.textContent = shown = text
    })
    this.lay(hud, 'announce', (own) => (call: OrderCall) => own({ ...call, text: callText(faction, call.order) ?? call.text }))
  }

  /** Once a frame: forgets whoever is no longer open. */
  update(): void {
    for (const [id, until] of this.open) if (until <= this.clock) this.open.delete(id)
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const u of this.undo.splice(0).reverse()) u()
    this.open.clear()
  }
}

/** (the next cannon along stands metres further off) */
const atMouth = (c: WallCannon, p: Vec3): boolean => Math.hypot(p.x - c.x, p.z - c.z) < 2.3

// ---- the plugin ----

let now: DefendCannons | null = null
/** the raid that has been looked at, so that one it cannot be laid over is not tried every frame */
let seen: CityDefense | null = null

function leave(): void {
  now?.dispose()
  now = seen = null
}

const plugin: FeaturePlugin = {
  id: 'defend-cannons',
  label: 'Defend cannons',

  mount: () => leave,

  update(ctx: FeatureContext) {
    // (a base screen may lie over the raid for a while: it is still the same one)
    const found = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
    const raid = found?.group.parent ? found : null
    if (raid !== seen) {
      leave()
      seen = raid
      if (raid) {
        try {
          now = new DefendCannons(raid)
        } catch (e) {
          console.warn('defend-cannons is off for this raid.', e)
        }
      }
    }
    now?.update()
  },
}

export default plugin
