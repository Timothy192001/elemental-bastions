// The garrison in the scene: takes orders, answers them, draws its soldiers and the marks of their orders.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { BASE_THEMES, starterBaseLayout, type BaseLayout } from '../../layout/index.ts'
import type { InteractionPoint } from '../../walker/index.ts'
import { groundFromLayout, type ArmyGround, type GroundOptions } from './ground.ts'
import { MarksKeeper } from './marks-keeper.ts'
import { ARMY_ORDER_INFO, ArmyVoice, DRILL_CALLS, DRILL_NAMES, isArmyOrder, type ArmyOrderType, type DrillPhase } from './orders.ts'
import { ArmySim, type Body, type HeroSpot, type Soldier } from './sim.ts'
import { SoldierFigures } from './soldier/figures.ts'
import type { ArmyTheme } from './soldier/look.ts'

export interface ArmyCommandOptions {
  faction: FactionId
  /** The same faction and seed give the same garrison. */
  seed: number
  /** The base it stands in; the faction's starter base for this seed if left out. */
  layout?: BaseLayout
  /** What the layout does not know: the walls' real walks and stairs, more things in the way. */
  walkways?: GroundOptions['walkways']
  colliders?: GroundOptions['colliders']
  /** Changes to where orders are carried out (another courtyard, another gate). */
  ground?: Partial<ArmyGround>
  /** 3 squads of 6 if left out; at most 6 squads and 48 soldiers. */
  squads?: number
  squadSize?: number
  /** 'low' for phones. */
  quality?: 'low' | 'high'
  castShadow?: boolean
  /** Height of the drawn ground; flat if left out. */
  heightAt?: (x: number, z: number) => number
  /** Where a second city stands. Everything given to `update` and got back is in the world. */
  origin?: { x: number; z: number; yaw?: number }
  theme?: Partial<ArmyTheme>
}

export interface ArmyCallout {
  kind: 'order' | 'arrived' | 'drill' | 'talk'
  speaker: string
  text: string
  order: ArmyOrderType | null
  /** where it is said, in the world */
  x: number
  y: number
  z: number
}

export interface IssueOptions {
  /** Which squads, by number from 0. Left out: the escort for a rally, everybody for the rest. */
  squads?: readonly number[]
}

export interface OrderReply {
  /** false when those squads were at it already, or the order or squads are unknown */
  accepted: boolean
  order: ArmyOrderType
  squads: readonly number[]
  /** the captain's answer */
  line: string
}

export interface ArmyStatus {
  captain: string
  soldiers: number
  squads: readonly { name: string; order: ArmyOrderType | null; arrived: boolean; size: number }[]
  /** what the drill is at, while one runs */
  drill: string | null
}

/** The walker's prompt for the captain answers to this zone. */
export const ARMY_CAPTAIN_ZONE = 'army-captain'

const MOST = { squads: 6, soldiers: 48 } as const

export class ArmyCommandController {
  /** Put this in the scene. */
  readonly group = new THREE.Group()
  readonly faction: FactionId
  readonly seed: number
  readonly sim: ArmySim
  private readonly voice: ArmyVoice
  private readonly figures: SoldierFigures
  private readonly marks: MarksKeeper
  private readonly heightAt: (x: number, z: number) => number
  private readonly listeners = new Set<(c: ArmyCallout) => void>()
  private readonly origin: { x: number; z: number; sin: number; cos: number; yaw: number }
  private readonly prompt: InteractionPoint
  private speaking = -1
  private speakT = 0
  private drillPhase: DrillPhase | null = null
  private gone = false

  constructor(o: ArmyCommandOptions) {
    this.faction = o.faction
    this.seed = o.seed
    const squads = whole(o.squads ?? 3, 1, MOST.squads), squadSize = whole(o.squadSize ?? 6, 1, Math.floor(MOST.soldiers / squads))
    const layout = o.layout ?? starterBaseLayout(o.faction, o.seed)
    const ground: ArmyGround = {
      ...groundFromLayout(layout, { ...(o.walkways ? { walkways: o.walkways } : {}), ...(o.colliders ? { colliders: o.colliders } : {}) }), ...o.ground,
    }
    this.sim = new ArmySim({ ground, squads, squadSize })
    this.voice = new ArmyVoice(o.faction, o.seed, squads)
    const quality = o.quality ?? 'high', castShadow = o.castShadow !== false, yaw = o.origin?.yaw ?? 0
    this.origin = { x: o.origin?.x ?? 0, z: o.origin?.z ?? 0, sin: Math.sin(yaw), cos: Math.cos(yaw), yaw }
    this.group.name = 'base-army'
    this.group.position.set(this.origin.x, 0, this.origin.z)
    this.group.rotation.y = yaw
    const height = o.heightAt
    this.heightAt = !height ? () => 0 : (x, z) => {
      const w = this.world(x, z)
      return height(w.x, w.z)
    }
    this.figures = new SoldierFigures(this.sim.soldiers, { faction: o.faction, seed: o.seed, quality, castShadow, ...(o.theme ? { theme: o.theme } : {}) })
    this.marks = new MarksKeeper(this.sim, o.faction, BASE_THEMES[o.faction].palette.glow, quality, castShadow, this.heightAt)
    this.group.add(this.figures.near, this.figures.far, this.marks.group)
    this.prompt = { zoneId: ARMY_CAPTAIN_ZONE, label: `Speak with Captain ${this.voice.captain}`, x: 0, z: 0, range: 2.8 }
    this.figures.update(0, null, this.heightAt, -1)
  }

  get captainName(): string {
    return this.voice.captain
  }

  /** 0xrrggbb: the city's own colour and its light, for the screens. */
  get colors(): { main: number; glow: number } {
    return { main: FACTION_COLORS[this.faction].main, glow: BASE_THEMES[this.faction].palette.glow }
  }

  get squadNames(): readonly string[] {
    return this.voice.squads
  }

  /** Give an order. The captain answers, the squads set off, a standard goes up where they are wanted. */
  issue(order: ArmyOrderType, o: IssueOptions = {}): OrderReply {
    const all = this.sim.duties.map((_, i) => i)
    const squads = isArmyOrder(order) ? (o.squads ?? (ARMY_ORDER_INFO[order].who === 'escort' ? [0] : all)).filter((q) => all.includes(q)) : []
    if (!squads.length || this.gone) return { accepted: false, order, squads: [], line: '' }
    if (squads.every((q) => this.sim.orderOf(q) === order)) {
      const line = this.voice.already()
      this.say('talk', this.sim.captain, line, order)
      return { accepted: false, order, squads, line }
    }
    this.sim.give(order, squads)
    if (order === 'DRILL_FORMATION') this.drillPhase = null
    const line = this.voice.acknowledge(order, squads)
    this.say('order', this.sim.captain, line, order)
    return { accepted: true, order, squads, line }
  }

  /** Back to their posts (every squad if none is named). */
  standDown(squads: readonly number[] = this.sim.duties.map((_, i) => i)): string {
    const busy = squads.filter((q) => this.sim.duties[q]?.order)
    if (!busy.length) return ''
    this.sim.give(null, busy)
    const line = this.voice.dismissed()
    this.say('order', this.sim.captain, line, null)
    return line
  }

  /** The player speaks to the captain: a salute and a greeting. The captain stays until `endTalk`. */
  beginTalk(): string {
    this.sim.attending = true
    this.sim.salute()
    const line = this.voice.greeting()
    this.say('talk', this.sim.captain, line, null)
    return line
  }

  endTalk(): void {
    this.sim.attending = false
  }

  report(): string {
    const line = this.voice.report(this.sim.duties.map((d) => d.order), this.sim.soldiers.length - 1)
    this.say('talk', this.sim.captain, line, null)
    return line
  }

  status(): ArmyStatus {
    return {
      captain: this.voice.captain,
      soldiers: this.sim.soldiers.length - 1,
      squads: this.sim.duties.map((d, i) => ({ name: this.voice.squads[i], order: d.order, arrived: d.arrived, size: this.sim.squad(i).length })),
      drill: this.drillPhase && this.sim.duties.some((d) => d.order === 'DRILL_FORMATION') ? DRILL_NAMES[this.drillPhase] : null,
    }
  }

  /** The captain as a point for the walker's prompts; follows the captain about. */
  interaction(): InteractionPoint {
    const c = this.sim.captain, w = this.world(c.x, c.z)
    this.prompt.x = w.x
    this.prompt.z = w.z
    return this.prompt
  }

  /** Everything said, for subtitles and voices. Gives back a function that stops it. */
  onCallout(listener: (c: ArmyCallout) => void): () => void {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Soldiers on the ground as circles in the world, for whoever must not walk through them. */
  bodies(): Body[] {
    return this.sim.soldiers.filter((s) => !s.rail).map((s) => ({ ...this.world(s.x, s.z), radius: 0.3 }))
  }

  /**
   * Once a frame. `hero`: where the player stands and looks (the escort follows, detail fades with distance);
   * `avoid`: others on foot, townsfolk for one.
   */
  update(dt: number, hero: HeroSpot | null = null, avoid: readonly Body[] = []): void {
    if (this.gone || !(dt > 0)) return
    const here = hero ? { ...this.local(hero.x, hero.z), yaw: hero.yaw - this.origin.yaw } : null
    this.sim.update(dt, here, this.origin.x || this.origin.z || this.origin.yaw ? avoid.map((b) => ({ ...this.local(b.x, b.z), radius: b.radius })) : avoid)
    for (const e of this.sim.events.splice(0)) {
      if (e.kind === 'arrived') {
        const up = e.order === 'PATROL_WALLS' || e.order === 'GARRISON_TOWERS' || e.order === 'RALLY_TO_HERO'
        // Whoever is there says so: a squad's leader for the walls, the captain on parade.
        this.say('arrived', up ? this.sim.squad(e.squads[0])[0] : this.sim.captain, this.voice.arrived(e.order), e.order)
      } else {
        this.drillPhase = e.phase
        this.say('drill', this.sim.captain, DRILL_CALLS[e.phase], 'DRILL_FORMATION')
      }
    }
    this.speakT -= dt
    if (this.speakT <= 0) this.speaking = -1
    this.figures.update(dt, here, this.heightAt, this.speaking)
    this.marks.update(dt)
  }

  info(): { soldiers: number; draws: number; triangles: number } {
    let draws = 0
    this.group.traverse((m) => {
      if (m instanceof THREE.InstancedMesh && m.visible) draws++
    })
    return { soldiers: this.sim.soldiers.length, draws, triangles: this.figures.triangles }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.figures.dispose()
    this.marks.dispose()
    this.listeners.clear()
    this.group.clear()
    this.group.removeFromParent()
  }

  private say(kind: ArmyCallout['kind'], who: Soldier, text: string, order: ArmyOrderType | null): void {
    this.speaking = who.id
    this.speakT = 0.8 + text.length * 0.045
    const w = this.world(who.x, who.z)
    const speaker = who === this.sim.captain ? `Captain ${this.voice.captain}` : `${this.voice.squads[who.squad]} squad`
    const c: ArmyCallout = { kind, speaker, text, order, x: w.x, y: who.y + this.heightAt(who.x, who.z) + 1.7, z: w.z }
    for (const f of [...this.listeners]) f(c)
  }

  private world(x: number, z: number): { x: number; z: number } {
    const { sin, cos } = this.origin
    return { x: this.origin.x + x * cos + z * sin, z: this.origin.z - x * sin + z * cos }
  }

  private local(x: number, z: number): { x: number; z: number } {
    const { sin, cos } = this.origin, dx = x - this.origin.x, dz = z - this.origin.z
    return { x: dx * cos - dz * sin, z: dx * sin + dz * cos }
  }
}

function whole(v: number, lo: number, hi: number): number {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : lo
}

/** The same as `army.issue(order, options)`, for callers that hold only the order. */
export function issueBaseArmyOrder(army: ArmyCommandController, order: ArmyOrderType, options?: IssueOptions): OrderReply {
  return army.issue(order, options)
}
