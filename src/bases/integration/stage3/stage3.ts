// The base siege in the running game: a small stage controller. game.ts calls `init` when a siege match starts,
// `update` once a tick, `draw` once a frame and `dispose` when it is left; everything else it needs comes through
// `Stage3Host`. The rules are match.ts, the pictures siege-world.ts, the buttons and read-outs the siege HUD's.
import * as THREE from 'three'
import * as YUKA from 'yuka'
import type { CrowdLook } from '../../../game/army.ts'
import { crowdPose, gaitCycles } from '../../../game/army.ts'
import type { AudioBus } from '../../../game/audio.ts'
import type { Crowd } from '../../../game/crowd.ts'
import type { ElementId } from '../../../game/elements.ts'
import { REACT } from '../../../game/react.ts'
import type { Mood } from '../../../game/score.ts'
import { BASE_THEMES } from '../../layout/index.ts'
import { FACTION_NAMES, makeRng, toElement, type FactionId } from '../../core/index.ts'
import type { TroopCounts } from '../../army/roster/index.ts'
import type { SiegeFight } from '../stage2/fights.ts'
import { STANCE_IDS, type StanceId } from '../../war-gate/index.ts'
import { SiegeAudio, siegeMood, HEARD, type HeardFrom, type SiegePlace } from '../../siege/audio/index.ts'
import { PROBLEM_TEXT, commandProblem, cooldownLeft } from '../../siege/commands/index.ts'
import { SiegeCutscene } from '../../siege/cutscene/index.ts'
import { stacksOf } from '../../siege/defense/lanes/index.ts'
import { TRAPS } from '../../siege/defense/traps/index.ts'
import { createSiegeHud, type SiegeHud } from '../../siege/hud/index.ts'
import { soldierLook, yukaSteering, type YukaLib } from '../../siege/squads/index.ts'
import { followersOf, type Followers } from './followers.ts'
import { FACE, FROM_BASE, TO_BASE, fixedCircles, type Circle } from './ground.ts'
import { HudView, objective } from './hud-view.ts'
import { SiegeMatch } from './match.ts'
import { SiegeWorld, siegeCircles, type Tier, type WorldDeps } from './siege-world.ts'
import type { Figure, HeroTarget, MatchOptions, MatchResult, SiegeSide } from './types.ts'

/** The player's fighter, as far as the siege needs it (the game's `Fighter` fits). */
export interface Stage3Hero {
  x: number
  z: number
  yaw: number
  alive: boolean
  hp: number
  maxHp: number
  mv: { vx: number; vz: number; y: number }
  figure: { ring?: THREE.Object3D | null; barGroup?: THREE.Object3D }
}

export interface Stage3Host extends Omit<WorldDeps, 'tier'> {
  camera: THREE.PerspectiveCamera
  crowd: Crowd
  audio: AudioBus
  music: { setMood(mood: Mood): void }
  hud: HTMLElement
  tier(): Tier
  hero(): Stage3Hero | undefined
  hurtHero(damage: number, x: number, z: number, knock: number): void
  /** Put the hero down here (when the fight moves inside the walls). */
  placeHero(x: number, z: number, yaw: number): void
  announce(text: string): void
  shake(x: number, z: number, strength: number): void
  popup(x: number, y: number, z: number, damage: number): void
  reduceMotion(): boolean
  speaks(): boolean
  keysFree(): boolean
  /** The game's own camera behind the hero, for the last shot of the walk-up. */
  gameCamera(eye: THREE.Vector3, look: THREE.Vector3): void
  /** The walk-up is over: the player has the hero. */
  play(): void
}

export interface Stage3Start {
  options: MatchOptions
  baseName: string
}

const seedOf = (id: string): number => [...id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0

/** The stance picked at the War Gate. (Stage 2's fight does not carry it, so it is read off the gate's own buttons.) */
export function gateStance(): StanceId {
  const i = [...document.querySelectorAll('.ebwg-stance')].findIndex((b) => b.getAttribute('aria-pressed') === 'true')
  return STANCE_IDS[i] ?? 'lockdown'
}

/** A fight of the War Gate as a siege. `levels`: the player's own walls and turrets. */
export function siegeOf(f: SiegeFight, levels: { walls: number; turrets: number }, stance: StanceId): Stage3Start {
  const own = f.squads.map((s, i) => ({ id: `own-${i}`, troops: stacksOf(s.troops) }))
  const foe = f.opponent
  const attack = f.side === 'attacker'
  return {
    baseName: attack ? f.name || BASE_THEMES[foe.faction].baseName : BASE_THEMES[f.faction].baseName,
    options: {
      seed: seedOf(foe.id),
      attacker: attack ? f.faction : foe.faction,
      defender: attack ? foe.faction : f.faction,
      attackers: attack ? own : foe.garrison,
      defenders: attack ? foe.garrison : own,
      wallLevel: attack ? foe.wallLevel : levels.walls,
      turretLevel: attack ? foe.turretLevel : levels.turrets,
      player: f.side,
      trophies: { attack: foe.trophies, defend: foe.trophies },
      stance: attack ? (foe.stance === 'forward-sally' ? 'sally' : 'lockdown') : stance,
    },
  }
}

/** A turret's shot is made for a squad: what of a blow the player's hero feels, and the most of their health at once. */
export const HERO = { taken: 0.35, most: 0.18 } as const

export interface EndPage { kicker: string; title: string; body: string; rows: { label: string; value: string }[] }

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const sum = (c: TroopCounts): number => Object.values(c).reduce((n, t) => n + Object.values(t).reduce((k: number, x) => k + (x as number), 0), 0)

export class Stage3 {
  readonly match: SiegeMatch
  readonly side: SiegeSide
  readonly baseName: string
  private world!: SiegeWorld
  private hud!: SiegeHud
  private sound!: SiegeAudio
  private cut: SiegeCutscene | null = null
  private followers: Followers[] = []
  private readonly h: Stage3Host
  private readonly hudView: HudView
  private readonly fixed: Circle[]
  private readonly strides = new Map<number, number>()
  private readonly look: CrowdLook = { alive: true, deadT: 0, downT: -1, fall: REACT.down.fall, lie: REACT.down.lie, rise: REACT.down.rise, sinceStagger: 99, staggerLen: 0, hitT: 9, swing: -1, speed: 0, stride: 0, idle: 0 }
  private time = 0
  private slowed = false
  private heat = 0
  private tierNow: Tier
  kills = 0

  constructor(s: Stage3Start, host: Stage3Host) {
    this.h = host
    this.side = s.options.player ?? 'attacker'
    this.baseName = s.baseName
    this.tierNow = host.tier()
    this.match = new SiegeMatch({ steering: yukaSteering(YUKA as unknown as YukaLib), ...s.options })
    this.hudView = new HudView(this.match)
    this.fixed = fixedCircles(this.match.ground)
  }

  /** Where the hero starts, and where they come back to. */
  get spawn(): { x: number; z: number; yaw: number } {
    const inside = this.match.stage === 'inner'
    if (this.side === 'attacker') {
      const at = this.match.opening
      return inside && at ? { x: at.x, z: FACE - 4, yaw: TO_BASE } : { x: 0, z: this.match.ground.field.camp.maxZ + 6, yaw: TO_BASE }
    }
    return inside ? { x: 0, z: 14, yaw: FROM_BASE } : { x: 0, z: FACE + 9, yaw: FROM_BASE }
  }

  // ---- init / update / draw / dispose ----

  /** Builds everything, behind the loading screen, and starts the walk-up. */
  init(): void {
    const { h, match: m } = this
    this.world = new SiegeWorld(m, { scene: h.scene, heightAt: h.heightAt, surfaceAt: h.surfaceAt, fx: h.fx, smoke: h.smoke, earth: h.earth, air: h.air, tier: h.tier() })
    m.onWall = (part, element) => this.world.wallHit(part, element)
    m.onHero = (damage, x, z, knock) => h.hurtHero(Math.min(damage * HERO.taken, (h.hero()?.maxHp ?? 100) * HERO.most), x, z, knock)
    this.sound = new SiegeAudio({
      audio: h.audio, side: this.side, attackers: m.o.attacker, defenders: m.o.defender,
      where: (kind, id) => this.place(kind, id),
      onCallout: (c) => h.announce(c.text),
      speaks: () => h.speaks(),
    })
    this.hud = createSiegeHud({
      parent: h.hud,
      act: (a) => {
        if (a.type === 'order') {
          const r = m.command(a.request)
          if (r.ok) this.sound.order(a.request.command)
          return r.ok ? null : PROBLEM_TEXT[r.reason]
        }
        if (a.type === 'deploy') return m.send(a.squad, a.lane as 'left')
        if (a.type === 'trap') return m.layTrap(a.trap, a.lane as 'left')
        return m.setStance(a.stance)
      },
      orderState: (r) => {
        if (m.stage === 'inner') return { wait: 0, problem: null }
        const why = commandProblem(m.commander, m.scene, r)
        return { wait: cooldownLeft(m.commander, r.command, r.squads ?? m.scene.squads.map((s) => s.id)), problem: why && why !== 'cooldown' ? PROBLEM_TEXT[why] : null }
      },
      onWheel: (open) => (this.slowed = open),
      keysFree: () => h.keysFree(),
    })
    this.hud.show(false)
    this.followers = followersOf(m)
    this.walkUp()
  }

  /** Everything that is fetched on its own is there. */
  async ready(): Promise<void> {
    await Promise.all([this.world.ready, this.cut?.ready])
  }

  private walkUp(): void {
    const { h, match: m } = this
    const hero = h.hero()
    if (!hero) return
    const f = m.ground.field
    // (a defender watches the enemy come: somebody else walks at their head)
    const lead = this.side === 'attacker' ? hero : { x: 0, z: f.camp.maxZ + 8, yaw: 0, mv: { vx: 0, vz: 0 } }
    this.leader = this.side === 'attacker' ? null : lead
    const army = [m.figures(), ...this.followers.map((q) => q.figures)].flat().filter((q) => q.side === 'attacker' && q.key > 0).map((q) => ({ x: q.x, z: q.z }))
    const end = { x: 0, z: this.side === 'attacker' ? hero.z : lead.z }
    this.cut = new SiegeCutscene({
      scene: h.scene, camera: h.camera, crowd: h.crowd, hero: lead, faction: m.o.attacker, baseName: this.baseName,
      stage: { hero: end, gate: { x: 0, z: FACE }, wallHeight: f.wall.height, turrets: m.turrets.turrets.map((t) => ({ x: t.x, y: t.y, z: t.z })) },
      ground: h.surfaceAt, army, audio: h.audio, music: h.music, reduceMotion: h.reduceMotion(),
      gameCamera: this.side === 'attacker' ? (eye, look) => h.gameCamera(eye, look) : undefined,
      onEnd: () => this.go(),
    })
  }

  /** The walk-up is over (or, for a rematch, left out): the siege begins. */
  go(): void {
    this.cut?.dispose()
    this.cut = null
    this.leader = null
    this.match.begin()
    this.hud.show(true)
    this.h.play()
  }

  /** What Stone has to know (a gate is timber, its breach is for stone walls), once its captain has spoken. */
  private tipT = 6

  private tip(dt: number): void {
    if (this.tipT <= 0 || this.cut || this.side !== 'attacker' || this.match.o.attacker !== 'stone') return
    if ((this.tipT -= dt) <= 0) this.h.announce('Stone cracks walls, not the gate: send them left or right.')
  }

  private leader: { x: number; z: number; yaw: number; mv: { vx: number; vz: number } } | null = null

  /** The walk-up is playing: it has the camera. */
  get cutscene(): SiegeCutscene | null {
    return this.cut
  }

  update(dt: number): void {
    this.tip(dt)
    const m = this.match
    const p = this.h.hero()
    if (p) {
      const f = m.ground.field.bounds
      p.x = Math.min(f.maxX - 0.6, Math.max(f.minX + 0.6, p.x))
      p.z = Math.min(42.4, Math.max(f.minZ + 0.6, p.z))
      const v = (m.hero ??= { x: 0, z: 0, yaw: 0, up: true })
      v.x = p.x
      v.z = p.z
      v.yaw = p.yaw
      v.up = p.alive
    }
    const was = m.phase
    m.step(dt)
    for (const f of this.followers) f.step(dt)
    if (m.phase !== was) this.turn(p)
    this.heat = Math.max(0, this.heat - dt * 0.25)
    for (const e of m.events) this.hear(e)
    m.events.length = 0
    if (p) this.sound.step(dt, p)
  }

  /** A new phase: what is said, and where the hero stands. */
  private turn(p: Stage3Hero | undefined): void {
    const m = this.match
    const attack = this.side === 'attacker'
    if (m.phase === 'breach_transition') this.h.announce(attack ? 'The wall is down! Storm the base!' : 'The wall is breached! Fall back to the Plaza!')
    if (m.phase !== 'stage2_inner_citadel') return
    this.h.announce(attack ? 'Take the Spawn Plaza, then the Inner Citadel.' : 'Hold the Spawn Plaza and the Inner Citadel.')
    const at = this.spawn
    // (nobody has to run the whole field again: a hero who is far off comes in with the squads)
    if (p?.alive && (attack ? p.z < FACE - 16 : p.z < FACE)) this.h.placeHero(at.x, at.z, at.yaw)
  }

  private hear(x: { from: string; e: { type: string } }): void {
    const { h } = this
    this.world.show(x as never)
    const e = x.e as { type: string; x?: number; y?: number; z?: number; kind?: string; damage?: number }
    const at = e.x !== undefined && e.z !== undefined ? { x: e.x, y: e.y ?? 1, z: e.z } : null
    if (e.type === 'hit' || e.type === 'soldiers-fell') this.heat = Math.min(1, this.heat + 0.04)
    if (x.from in HEARD) this.sound.hear(x.from as HeardFrom, x.e as never, at)
    else if (x.from === 'shield') this.sound.moment('shieldHit', at)
    else if (x.from === 'inner') {
      if (e.type === 'soldiers-fell') this.sound.moment('soldiersFell', at)
      else if (e.type === 'turret-fired') this.sound.moment('turretFire', at, this.match.o.defender)
      else if (e.type === 'turret-down') this.sound.moment('turretDown', at)
      else if (e.type === 'zone-taken') this.sound.moment('postCleared', at)
      if (e.type === 'citadel-open') h.announce(this.side === 'attacker' ? 'The Citadel is open!' : 'The Plaza is lost. Hold the Citadel!')
    } else if (x.from === 'traps') {
      const t = TRAPS[e.kind as keyof typeof TRAPS]
      if (t && at && (e.type === 'triggered' || e.type === 'burst')) h.audio.element(e.type === 'burst' ? t.sounds.burst : t.sounds.trigger, 0.7, at)
    } else if (x.from === 'champion' && e.type === 'fell') h.announce(e.kind === this.side ? 'Your champion is down!' : 'The enemy champion has fallen!')
    else if (x.from === 'stances') {
      if (e.type === 'barrier-raising') h.audio.element('groan', 0.8, { x: 0, y: 1, z: FACE - 10 })
      else if (e.type === 'barrier-up' && this.side === 'attacker') h.announce('They sally out behind a barrier!')
    }
    if (!at) return
    if (x.from === 'walls' && e.type === 'breach') h.shake(at.x, at.z, 0.9)
    else if (x.from === 'turrets' && e.type === 'impact') h.shake(at.x, at.z, 0.14)
    else if (x.from === 'stone' && e.type === 'slam') h.shake(at.x, at.z, 0.3)
    else if (x.from === 'traps' && e.type === 'burst') h.shake(at.x, at.z, 0.3)
  }

  private place(kind: string, id: string): SiegePlace | null {
    const m = this.match
    if (kind === 'turret') {
      const t = m.turrets.turrets.find((q) => q.id === id)
      return t ? { x: t.x, y: t.y, z: t.z } : null
    }
    if (kind === 'squad') {
      const b = m.bands.get(id)
      return b ? { x: b.proxy.x, y: 1, z: b.proxy.z } : null
    }
    const p = m.walls.parts.find((q) => q.id === id)
    return p ? { x: (p.box.minX + p.box.maxX) / 2, y: 3, z: (p.box.minZ + p.box.maxZ) / 2, gate: p.kind === 'gate' } : null
  }

  /** Once a frame, between `crowd.begin` and `crowd.end`. `shadow` puts the soft shadow under somebody. */
  draw(dt: number, camera: THREE.Camera, playing: boolean, shadow: (x: number, z: number, size: number, up: number) => void): void {
    const { h, match: m } = this
    this.time += dt
    const tier = h.tier()
    if (tier !== this.tierNow) this.world.setTier((this.tierNow = tier))
    this.world.update(dt, camera, this.side === 'defender' && !!m.hero && m.hero.up && Math.hypot(m.hero.x, m.hero.z - FACE) < 11)
    this.cut?.draw()
    for (const f of m.figures()) {
      if (this.cut && f.side === 'attacker' && (f.key > 0 || !this.leader)) continue
      this.figure(f, dt)
      if (f.alive) shadow(f.x, f.z, f.scale, f.lift)
    }
    // (in the walk-up they march with the rest of its army)
    if (!this.cut) for (const q of this.followers) for (const f of q.figures) {
      this.figure(f, dt)
      if (f.alive) shadow(f.x, f.z, f.scale, f.lift)
    }
    if (!playing) this.slowed = false
    if (this.hud.shown !== (playing && !this.cut)) this.hud.show(playing && !this.cut)
    if (this.hud.shown) this.hud.update(this.hudView.update(m))
  }

  private figure(f: Figure, dt: number): void {
    const { h, look: s } = this
    const el = this.element(f.side)
    const dur = h.crowd.clipLengths(el)
    if (!dur) return
    let x = f.x
    let z = f.z
    let yaw = f.yaw
    let pace = f.pace
    if (this.cut && this.leader && f.key < 0 && f.side === 'attacker') {
      x = this.leader.x
      z = this.leader.z
      yaw = this.leader.yaw
      pace = Math.hypot(this.leader.mv.vx, this.leader.mv.vz)
    }
    let stride = this.strides.get(f.key) ?? (f.key * 0.37) % 1
    if (dt > 0 && pace > 0.6) this.strides.set(f.key, (stride += gaitCycles(pace, dt, dur)))
    const idle = this.time + (Math.abs(f.key) % 97) * 0.37
    if (f.soldier) soldierLook(f.soldier, stride, idle, s)
    else {
      s.downT = -1
      s.sinceStagger = 99
      s.staggerLen = 0
      s.stride = stride
      s.idle = idle
    }
    s.alive = f.alive
    s.deadT = f.deadT
    s.hitT = f.hitT
    s.speed = pace
    s.swing = f.swing >= 0 ? Math.min(1, f.swing / 0.6) : -1
    const pose = crowdPose(s, dur)
    // a champion glows in their element; anybody pales for a moment when struck
    const champ = f.key < 0
    const k = f.alive && f.hitT < 0.12 ? 0.35 : champ && f.alive ? 0.05 + 0.02 * Math.sin(this.time * 3) : 0
    const c = GLOW[f.side === 'attacker' ? this.match.o.attacker : this.match.o.defender]
    const sink = f.alive ? 0 : Math.max(0, f.deadT - 3.8) * 1.1
    h.crowd.add(el, x, h.heightAt(x, z) + f.lift - sink, z, yaw, f.scale * (f.role === 'shieldbearer' && !champ ? 1.05 : 1), pose.clip, pose.t, c[0] * k, c[1] * k, c[2] * k, 0, (Math.abs(f.key) * 0.6180339) % 1, 0)
  }

  private element(side: SiegeSide): ElementId {
    return toElement(side === 'attacker' ? this.match.o.attacker : this.match.o.defender)
  }

  dispose(): void {
    this.cut?.dispose()
    this.cut = null
    this.world.dispose()
    this.hud.destroy()
  }

  // ---- what the game asks ----

  get slow(): boolean {
    return this.slowed
  }

  /** Changes when the solid things do. */
  get solidsKey(): number {
    const p = this.match.hero
    // (the gate opens for its own side unless it is sealed, and always lets somebody back in)
    const gate = this.side === 'defender' && (this.match.stances.gate === 'guarded' || (!!p && p.z < FACE + 1))
    return this.match.solidsKey * 2 + (gate ? 1 : 0)
  }

  circles(): Circle[] {
    const open = this.solidsKey % 2 === 1
    return siegeCircles(this.match, this.fixed, this.side, open)
  }

  /** What the hero can strike. */
  targets(): readonly HeroTarget[] {
    return this.match.phase === 'stage1_outer_siege' || this.match.phase === 'stage2_inner_citadel' ? this.match.heroTargets(this.side) : []
  }

  strike(t: HeroTarget | number, damage: number, knock: number, x: number, z: number, stun = 0): boolean {
    const id = typeof t === 'number' ? t : t.id
    const at = this.targets().find((q) => q.id === id)
    if (!at) return false
    const y = at.thing ? 2.4 : 1.9
    const { x: ax, z: az } = at
    const other = this.side === 'attacker' ? 'defender' : 'attacker'
    const before = this.match.own(other).left
    if (!this.match.strikeAt(this.side, id, damage, knock, x, z, stun)) return false
    this.h.popup(ax, this.h.heightAt(ax, az) + y, az, damage)
    this.kills += Math.max(0, before - this.match.own(other).left)
    return true
  }

  /** A punch or kick: everybody in its arc, the nearest first. Returns how many it met. */
  blow(x: number, z: number, yaw: number, reach: number, minDot: number, damage: number, knock: number, most: number): number {
    const sx = Math.sin(yaw)
    const sz = Math.cos(yaw)
    const list = this.targets().flatMap((t) => {
      const dx = t.x - x
      const dz = t.z - z
      const d = Math.hypot(dx, dz)
      return d - t.r <= reach && (d < 0.6 || (dx * sx + dz * sz) / d >= minDot) ? [{ id: t.id, thing: t.thing, d: d - t.r }] : []
    }).sort((a, b) => a.d - b.d)
    // (a wall is one thing, however many of its stretches are in reach)
    let wall = false
    let n = 0
    for (const t of list) {
      if (n >= most) break
      if (t.thing && wall) continue
      if (this.strike(t.id, damage, knock, x, z)) n++
      if (t.thing) wall = true
    }
    return n
  }

  /** The enemy's champion, for the bar at the top. */
  get foe(): { hp: number; maxHp: number; el: ElementId; name: string } | null {
    const c = this.match.champions.find((q) => q.side !== this.side && q.up)
    const p = this.match.hero
    if (!c || !p || this.cut || Math.hypot(c.x - p.x, c.z - p.z) > 24) return null
    return { hp: c.hp, maxHp: c.maxHp, el: this.element(c.side), name: `${FACTION_NAMES[c.side === 'attacker' ? this.match.o.attacker : this.match.o.defender]} champion` }
  }

  get objective(): string {
    return objective(this.match)
  }

  mood(fight: number, losing: boolean): Mood {
    return siegeMood({ phase: this.match.phase, fight: Math.max(fight, this.heat), losing })
  }

  /** Won or lost, once it is over. */
  get over(): 'win' | 'lose' | null {
    const r = this.match.result
    return r ? (r.winner === this.side ? 'win' : 'lose') : null
  }

  retreat(): void {
    this.match.retreat()
  }

  /** For the payout: how much of the base went down, and who of the player's own soldiers fell. */
  get outcome(): { destroyed: number; fallen: TroopCounts | undefined } {
    // (leaving the walk-up is no lost battle for anybody's soldiers)
    if (!this.match.result) this.match.retreat()
    const r = this.match.result as MatchResult
    return { destroyed: r.destroyed, fallen: r.fallen[this.side] }
  }

  get page(): EndPage {
    const r = this.match.result as MatchResult
    const win = r.winner === this.side
    const attack = this.side === 'attacker'
    const why: Record<string, string> = {
      'citadel-captured': attack ? 'The Citadel is yours.' : 'The Citadel was taken.',
      'core-destroyed': attack ? 'You broke the Citadel\u2019s core.' : 'The Citadel\u2019s core was broken.',
      'troops-lost': attack ? 'Your army is spent.' : 'Their army is spent.',
      'time-up': attack ? 'The defenders held until the time ran out.' : 'You held until their time ran out.',
      retreat: attack ? 'You called the retreat.' : 'You gave up the base.',
    }
    const mine = this.side
    return {
      kicker: attack ? 'Base siege' : 'Base defense',
      title: win ? (attack ? 'Base taken' : 'Base held') : attack ? 'Siege broken' : 'Base lost',
      body: why[r.reason] ?? '',
      rows: [
        { label: 'Outer siege', value: clock(r.stage1Time) },
        { label: 'Inside the walls', value: r.stage2Time ? clock(r.stage2Time) : 'Never breached' },
        { label: 'Destruction', value: `${Math.round(r.destroyed * 100)}%` },
        { label: 'Turrets down', value: String(r.turretsDestroyed) },
        { label: 'Your foes felled', value: String(this.kills) },
        { label: 'Soldiers lost', value: `${sum(r.fallen[mine])} of ${r.deployed[mine]}` },
      ],
    }
  }

  info(): Record<string, unknown> {
    const m = this.match
    return {
      phase: m.phase, t: m.t, timeLeft: m.timeLeft, side: this.side, attacker: m.o.attacker, defender: m.o.defender, cut: this.cut?.shot ?? null,
      own: m.own(this.side), foes: m.own(this.side === 'attacker' ? 'defender' : 'attacker'), stance: m.stances.stance, stancePhase: m.stances.phase, barrier: m.stances.barrier.phase,
      walls: Object.fromEntries(m.scene.sections.map((s) => [s.id, +m.sectionShare(s.id).toFixed(3)])), turrets: m.turrets.turrets.map((t) => ({ id: t.id, hp: Math.round(t.hp) })),
      traps: m.traps.traps.map((t) => ({ kind: t.kind, x: t.x, z: t.z, phase: t.phase })),
      squads: [...m.bands.values()].map((b) => ({ id: b.id, side: b.q.side, n: b.q.members.length, x: +b.proxy.x.toFixed(1), z: +b.proxy.z.toFixed(1), task: m.commander.orders.get(b.id)?.task ?? null, shield: b.march.up, pool: Math.round(b.pool), channel: b.channel })),
      inner: m.inner && { zones: m.inner.zones.map((z) => ({ id: z.id, taken: z.taken, progress: +z.progress.toFixed(2) })), core: m.inner.core.hp, units: m.inner.units.filter((u) => u.soldiers).map((u) => ({ id: u.id, side: u.side, n: u.soldiers, x: -u.x, z: -u.z })) },
      result: m.result, world: this.world.info(), kills: this.kills, followers: this.followers.map((f) => f.info?.() ?? { figures: f.figures.length }),
    }
  }
}

const GLOW: Readonly<Record<FactionId, readonly [number, number, number]>> = { stone: [0.55, 1, 0.45], tide: [0.4, 0.8, 1], flame: [1, 0.45, 0.2], gale: [1, 0.95, 0.75] }

/** A siege made up on the spot, for the test hook and the pictures. */
export function madeUp(side: SiegeSide, own: FactionId, foe: FactionId, o: Partial<MatchOptions> = {}): Stage3Start {
  const rng = makeRng(o.seed ?? 7)
  const men = (id: string): MatchOptions['attackers'][number] => ({ id, troops: [{ role: 'vanguard', tier: 1, count: 2 + Math.floor(rng() * 2) }, { role: 'ranged', tier: 1, count: 2 }, { role: 'breacher', tier: 1, count: 1 }] })
  return {
    baseName: BASE_THEMES[side === 'attacker' ? foe : own].baseName,
    options: {
      seed: 7, attacker: side === 'attacker' ? own : foe, defender: side === 'attacker' ? foe : own,
      attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['e', 'f', 'g'].map(men), wallLevel: 2, turretLevel: 2, player: side, trophies: { attack: 700, defend: 700 }, ...o,
    },
  }
}

