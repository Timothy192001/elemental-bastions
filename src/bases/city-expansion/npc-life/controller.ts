// The people of one city, put together: their day, their bodies, what they say and the day's jobs. One `update` a frame.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { starterBaseLayout, type BaseLayout } from '../../layout/index.ts'
import type { InteractionPoint } from '../../walker/interact.ts'
import type { Quality } from './bodies.ts'
import {
  bountiesFor, countEvent, isBaseEvent, listBounties, localDay, normalizeBounties, planClaim,
  type BaseBounty, type BaseEvent, type BountyReward, type BountyState, type ClaimError,
} from './bounties.ts'
import type { Shown } from './crowd.ts'
import { greetingTopic, lineFor, siegeTalk, type Topic } from './dialogue.ts'
import { TalkPanel, rewardText, type TalkView } from './panel.ts'
import type { People } from './people.ts'
import { Routine, type Mind } from './routine.ts'
import { castPeople, siteFromLayout } from './site.ts'
import type { CityNews, CitySite, NpcRole, Point } from './types.ts'

/** How this module reaches the player's save. It keeps nothing itself. */
export interface NpcLifeHost {
  /** What is true now. `bounties`: what `commit` last stored (anything unknown reads as none). */
  read(): { news: CityNews; bounties: unknown }
  /** Store the state and, when there is one, pay the reward: both or neither, and false when it was neither. What was
   *  really paid may be given back (a full vault takes less). */
  commit(bounties: BountyState, reward: Readonly<BountyReward> | null, bounty: BaseBounty | null): boolean | Readonly<BountyReward>
  /** ms; the device's clock by default. */
  now?(): number
}

export interface CityNpcLifeOptions {
  faction: FactionId
  /** Who lives here and what they are like; the same number gives the same city (default 1). */
  seed?: number
  host: NpcLifeHost
  /** The base's blueprint (default: the starter base of this faction and seed), or a site of your own. */
  layout?: BaseLayout
  site?: CitySite
  /** Citizens beside the four trades, 0-12 (default 6 on `low`, 8 on `high`). */
  citizens?: number
  /** Where the city stands in the world. */
  position?: { x: number; y: number; z: number }
  yaw?: number
  /** `low` for phones. */
  quality?: Quality
  shadows?: boolean
  /** The page element the words appear in; null: no words on screen (use the returned talks and `onGreet`). */
  parent?: HTMLElement | null
  /** Draw nobody: the rules alone. */
  bodiless?: boolean
  onGreet?: (npc: NpcInfo, line: string) => void
  /** A talk began (its view) or ended (null). Hold the walker still meanwhile. */
  onTalk?: (talk: NpcTalk | null) => void
}

export interface NpcInfo {
  id: string
  name: string
  role: NpcRole
}

export type NpcTalk = TalkView

export type ClaimResult = { ok: true; bounty: BaseBounty; paid: BountyReward; line: string } | { ok: false; error: ClaimError }

export const NPC_LIFE = {
  /** Metres from which somebody can be talked to, and at which a talk ends by itself. */
  talkRange: 2.3,
  leave: 5,
  /** Metres that count as having been at a wall post, or in a district. */
  post: 2.6,
  district: 5.5,
  /** Seconds between two looks at where the player has been, and until bodies that did not load are asked for again. */
  poll: 0.5,
  retry: 20,
  /** How near the player's middle and somebody else's may come. */
  apart: 0.72,
} as const

const PREFIX = 'npc:'

export class CityNpcLifeController {
  /** Put this in the scene. */
  readonly group = new THREE.Group()
  /** Prompts for a `BaseWalker`; they move with the people. `zoneId` is `npc:<id>`: give it to `interactWithNpc`. */
  readonly interactions: readonly InteractionPoint[]
  readonly faction: FactionId
  readonly seed: number
  /** Resolves once the bodies stand in the city (or could not be had: they are asked for again later). */
  ready: Promise<void>
  private readonly host: NpcLifeHost
  private readonly options: CityNpcLifeOptions
  private readonly site: CitySite
  private readonly routine: Routine
  private readonly panel: TalkPanel | null
  private readonly quality: Quality
  private readonly rng: () => number
  private readonly shown: Shown[]
  private people: People | null = null
  private player: Point | null = null
  private talkingTo: Mind | null = null
  private lines: string[] = []
  private unsaved: BountyState | null = null
  private poll = 0
  private retry = 0
  private loading = false
  private disposed = false

  constructor(options: CityNpcLifeOptions) {
    this.options = options
    this.faction = options.faction
    this.seed = Math.floor(options.seed ?? 1) || 0
    this.host = options.host
    this.quality = options.quality ?? 'high'
    this.site = options.site ?? siteFromLayout(options.layout ?? starterBaseLayout(this.faction, this.seed))
    this.rng = makeRng(Math.imul(this.seed, 733) + 3)
    const cast = castPeople(this.faction, this.seed, options.citizens ?? (this.quality === 'low' ? 6 : 8), this.site)
    this.routine = new Routine(cast, this.site, this.seed, { onGreet: (m) => this.greet(m) })
    this.group.name = 'npc-life'
    const { position: p, yaw } = options
    if (p) this.group.position.set(p.x, p.y, p.z)
    this.group.rotation.y = yaw ?? 0
    this.shown = cast.map(() => ({ x: 0, y: 0, z: 0, yaw: 0, act: 'idle', time: 0, speed: 0, look: 0, far: 99 }))
    this.interactions = cast.map((c) => ({
      zoneId: PREFIX + c.id, label: `Talk to ${c.name}`, x: 0, z: 0, range: NPC_LIFE.talkRange,
      // (nobody to talk to until they can be seen)
      enabled: options.bodiless === true,
    }))
    const parent = options.parent === undefined ? (typeof document === 'undefined' ? null : document.body) : options.parent
    this.panel = parent ? new TalkPanel(parent, this.faction, { onClaim: (id) => void this.claimBountyReward(id), onClose: () => this.endTalk() }) : null
    this.place()
    this.ready = options.bodiless ? Promise.resolve() : this.load()
  }

  /** Everybody who lives here. */
  get npcs(): NpcInfo[] {
    return this.routine.minds.map((m) => info(m))
  }

  get talking(): NpcInfo | null {
    return this.talkingTo && info(this.talkingTo)
  }

  // ---- once a frame

  /** `player`: where they walk, in the world (left out: where they were; null: nobody walks here). */
  update(dt: number, player: Point | null | undefined = undefined): void {
    if (this.disposed || !(dt > 0)) return
    if (player !== undefined) this.player = player ? this.inside(player) : null
    const at = this.player
    this.routine.update(dt, at)
    if (this.talkingTo && at && Math.hypot(at.x - this.talkingTo.x, at.z - this.talkingTo.z) > NPC_LIFE.leave) this.endTalk()
    this.panel?.update(dt)
    this.place()
    this.people?.update(dt, this.shown)
    if ((this.poll -= dt) <= 0) {
      this.poll = NPC_LIFE.poll
      if (at) this.visit(at)
    }
    if (!this.people && !this.loading && !this.options.bodiless && (this.retry -= dt) <= 0) this.ready = this.load()
  }

  /** Moves a walker's `x, z` out of anybody they stand in. After the walker's own update. */
  keepApart(walker: { x: number; z: number }): void {
    const p = this.inside(walker)
    let moved = false
    for (const m of this.routine.minds) {
      const dx = p.x - m.x
      const dz = p.z - m.z
      const d = Math.hypot(dx, dz)
      if (d >= NPC_LIFE.apart || d < 1e-5) continue
      const x = m.x + (dx / d) * NPC_LIFE.apart
      const z = m.z + (dz / d) * NPC_LIFE.apart
      if (!this.site.walkable(x, z, 0.3)) continue
      p.x = x
      p.z = z
      moved = true
    }
    if (moved) Object.assign(walker, this.outside(p))
  }

  // ---- talking

  /** Talk to somebody: their id, or the `zoneId` of their prompt. Null when there is no such person. */
  interactWithNpc(id: string): NpcTalk | null {
    if (this.disposed) return null
    const name = id.startsWith(PREFIX) ? id.slice(PREFIX.length) : id
    const m = this.routine.talk(name)
    if (!m) return null
    const role = m.person.role
    if (role === 'citizen') this.record('citizen-met', 1, m.person.id)
    const { news } = this.host.read()
    const pick = this.pick()
    const bounty = this.bountyOf(role)
    // first the news or a word about the base, then business
    const about: Topic = siegeTalk(news, this.now()) && pick % 2 === 0 ? 'siege' : pick % 4 === 1 ? 'greeting' : 'growth'
    const business: Topic | null = !bounty ? null : bounty.claimed ? 'finished' : bounty.done ? 'ready' : bounty.progress > 0 ? 'waiting' : 'offer'
    this.talkingTo = m
    this.lines = [this.line(role, about, news, pick), ...(business ? [this.line(role, business, news, pick >> 2, bounty)] : [])]
    const talk = this.view()!
    this.panel?.show(talk)
    this.options.onTalk?.(talk)
    return talk
  }

  endTalk(): void {
    if (!this.talkingTo) return
    this.talkingTo = null
    this.lines = []
    this.routine.endTalk()
    this.panel?.hide()
    this.options.onTalk?.(null)
  }

  private view(): NpcTalk | null {
    const m = this.talkingTo
    return m && { ...info(m), lines: [...this.lines], bounty: this.bountyOf(m.person.role), bounties: this.getActiveBaseBounties() }
  }

  private greet(m: Mind): void {
    if (!this.options.bodiless && !this.people) return
    const { news } = this.host.read()
    const pick = this.pick()
    const line = this.line(m.person.role, greetingTopic(news, this.now(), pick), news, pick >> 2)
    if (!this.talkingTo) this.panel?.hear(m.person.name, line)
    this.options.onGreet?.(info(m), line)
  }

  private line(role: NpcRole, topic: Topic, news: CityNews, pick: number, bounty?: BaseBounty | null): string {
    return lineFor({ faction: this.faction, role, topic, news, now: this.now(), pick, bounty: bounty ?? undefined })
  }

  // ---- the day's jobs

  /** Today's jobs, one from each trade and one from the citizens. */
  getActiveBaseBounties(): BaseBounty[] {
    return listBounties(this.state())
  }

  /** Tell the city what the player did: `record('market-trade')`. Which job it counts for is worked out here. */
  record(event: BaseEvent, amount = 1, what = ''): void {
    if (this.disposed || !isBaseEvent(event)) return
    const was = this.state()
    const next = countEvent(was, event, amount, what)
    if (next === was) return
    this.keep(next)
    if (this.talkingTo && event !== 'citizen-met') this.panel?.show(this.view()!)
  }

  /** Pay a finished job. The reward is paid once, whatever happens: the host stores both or neither. */
  claimBountyReward(id: string): ClaimResult {
    if (this.disposed) return { ok: false, error: 'not-stored' }
    const plan = planClaim(this.state(), id)
    if (!plan.ok) return plan
    const stored = this.host.commit(plan.state, plan.reward, plan.bounty)
    if (stored === false) return { ok: false, error: 'not-stored' }
    this.unsaved = null
    const paid = stored === true ? plan.reward : { ...stored }
    const line = this.line(plan.bounty.giver, 'thanks', this.host.read().news, this.pick())
    if (this.talkingTo) {
      const got = rewardText(paid)
      const short = paid.gold < plan.reward.gold || paid.essence < plan.reward.essence
      this.lines = [line, got ? `You receive ${got}.${short ? ' Your vault has no room for more.' : ''}` : 'Your vault is full.']
      this.panel?.show(this.view()!)
    }
    return { ok: true, bounty: plan.bounty, paid, line }
  }

  private bountyOf(role: NpcRole): BaseBounty | null {
    return this.getActiveBaseBounties().find((b) => b.giver === role) ?? null
  }

  private now(): number {
    return this.host.now?.() ?? Date.now()
  }

  private state(): BountyState {
    const { news, bounties } = this.host.read()
    const was = this.unsaved ?? normalizeBounties(bounties)
    const now = bountiesFor(was, localDay(this.now()), this.seed, news)
    if (now !== was) this.keep(now)
    return now
  }

  /** (what the device will not store lasts until the city closes) */
  private keep(state: BountyState): void {
    this.unsaved = this.host.commit(state, null, null) === false ? state : null
  }

  private visit(at: Point): void {
    for (const b of this.getActiveBaseBounties()) {
      if (b.done) continue
      if (b.task === 'walk-posts') this.site.wallPosts.forEach((p, i) => { if (Math.hypot(p.x - at.x, p.z - at.z) < NPC_LIFE.post) this.record('wall-post-seen', 1, `post-${i + 1}`) })
      if (b.task === 'walk-city') for (const d of this.site.districts) if (Math.hypot(d.x - at.x, d.z - at.z) < NPC_LIFE.district) this.record('district-seen', 1, d.id)
    }
  }

  private pick(): number {
    return Math.floor(this.rng() * 4096)
  }

  // ---- bodies and places

  private inside(p: Point): Point {
    const { x, z } = this.group.position
    const c = Math.cos(this.group.rotation.y)
    const s = Math.sin(this.group.rotation.y)
    return { x: c * (p.x - x) - s * (p.z - z), z: s * (p.x - x) + c * (p.z - z) }
  }

  private outside(p: Point): Point {
    const { x, z } = this.group.position
    const c = Math.cos(this.group.rotation.y)
    const s = Math.sin(this.group.rotation.y)
    return { x: x + c * p.x + s * p.z, z: z - s * p.x + c * p.z }
  }

  private place(): void {
    this.routine.minds.forEach((m, i) => {
      const s = this.shown[i]
      s.x = m.x
      s.z = m.z
      s.y = this.site.heightAt?.(m.x, m.z) ?? 0
      s.yaw = m.yaw
      s.act = m.act
      s.time = m.actTime
      s.speed = m.speed
      s.look = m.look
      s.far = this.player ? Math.hypot(this.player.x - m.x, this.player.z - m.z) : 99
      Object.assign(this.interactions[i], this.outside(m))
    })
  }

  private async load(): Promise<void> {
    this.loading = true
    try {
      const { makePeople } = await import('./people.ts')
      const people = await makePeople(this.faction, this.seed, this.routine.minds.map((m) => m.person.role), this.quality, this.options.shadows ?? true)
      if (this.disposed) return people?.dispose()
      if (!people) return
      this.people = people
      this.group.add(people.group)
      people.update(1e-3, this.shown)
      for (const p of this.interactions) p.enabled = true
    } catch (e) {
      console.warn('city people: could not be made', e)
    } finally {
      this.loading = false
      this.retry = NPC_LIFE.retry
    }
  }

  /** What is drawn now, for checks. */
  info(): { people: number; draws: number; triangles: number; loaded: boolean } {
    return { people: this.routine.minds.length, loaded: !!this.people, ...(this.people?.info() ?? { draws: 0, triangles: 0 }) }
  }

  dispose(): void {
    if (this.disposed) return
    this.endTalk()
    this.disposed = true
    this.panel?.dispose()
    this.people?.dispose()
    this.people = null
    this.group.removeFromParent()
  }
}

const info = (m: Mind): NpcInfo => ({ id: m.person.id, name: m.person.name, role: m.person.role })

export const interactWithNpc = (city: CityNpcLifeController, npcId: string): NpcTalk | null => city.interactWithNpc(npcId)
export const getActiveBaseBounties = (city: CityNpcLifeController): BaseBounty[] => city.getActiveBaseBounties()
export const claimBountyReward = (city: CityNpcLifeController, bountyId: string): ClaimResult => city.claimBountyReward(bountyId)
