// A one-on-one match as `src/features/registry.ts` lets a feature see it: the context, and the game's hooks by name
// (AGENTS.md: never `game.ts` itself). It keeps the few numbers `arena-duel.ts` reads, each asked for as seldom as it can
// be, and hands blows back through `labStrike` and `knockFoe`.
//
// What no hook tells: which way the foe faces (they face the player, who is all there is to face), a flip of the foe's
// (theirs has no ribbon), and the game's sounds and pools of particles (an ultimate brings its own particles and no sound).
import * as THREE from 'three'
import type { ElementId } from '../../game/elements.ts'
import type { FeatureContext } from '../types.ts'
import { isDuel, type GameFighter, type GameLike } from './host.ts'

export const LOOK = {
  /** what costs more than a glance: so often (s) */
  every: 0.05,
  /** the picture's quality: so often (s) */
  tier: 2,
  /** nobody strikes from farther than this (m) */
  reach: 7,
  /** less health than this lost at once is a burn, not a blow */
  blow: 1.5,
  /** a stun that comes to more than this at once is a stagger (s) */
  stagger: 0.3,
  /** a body farther than this from its fighter is somebody else's (m) */
  body: 1.6,
} as const

interface DuelInfo {
  active: boolean
  player?: { id: number; alive: boolean }
  foe?: { id: number; x: number; z: number; hp: number; alive: boolean }
}
interface PunchInfo { step: number; foes: { id: number; step: number }[] }
interface UnitInfo { y: number; stunT: number; grounded: boolean }
interface Seen extends GameFighter { stun: number }

const LIMBS = [['foot_l', 'calf_l'], ['foot_r', 'calf_r'], ['hand_l', 'lowerarm_l'], ['hand_r', 'lowerarm_r']] as const
/** `strikeFor` (sim.ts): what a blow of fire goes on burning, as a share of it. An ultimate's damage is all of it. */
const BURNS = 0.64
const OVERLAYS = ['ebs-settings-overlay', 'ebt-tutorial', 'eba-overlay', 'ebcd-overlay'] as const

const V = new THREE.Vector3()

/** The bones of one fighter, found in the field by where they stand. */
class Body {
  private pelvis: THREE.Object3D | null = null
  private limbs: (THREE.Object3D | undefined)[][] = []
  private looked = -1

  constructor(private readonly scene: THREE.Scene, private readonly of: { x: number; z: number }) {}

  limbEnd(i: number, out: THREE.Vector3, now: number): boolean {
    if (!this.near(this.pelvis)) {
      // (not again at once: a body out of view, or one still being made)
      if (now - this.looked < 0.5 && this.looked >= 0) return false
      this.looked = now
      this.find()
    }
    const [end, from] = this.limbs[i] ?? []
    if (!this.pelvis || !end || !from) return false
    end.updateWorldMatrix(true, false)
    out.setFromMatrixPosition(end.matrixWorld)
    V.setFromMatrixPosition(from.matrixWorld)
    // (a little past the wrist or the ankle, as the game's own `limbEnd` has it)
    out.addScaledVector(V.subVectors(out, V), 0.3)
    return true
  }

  private near(o: THREE.Object3D | null): boolean {
    if (!o) return false
    let top: THREE.Object3D = o
    while (top.parent) {
      if (!top.visible) return false
      top = top.parent
    }
    if (top !== this.scene) return false
    V.setFromMatrixPosition(o.matrixWorld)
    return Math.hypot(V.x - this.of.x, V.z - this.of.z) < LOOK.body
  }

  private find(): void {
    this.pelvis = null
    this.limbs = []
    this.scene.traverseVisible((o) => {
      if (!this.pelvis && o.name === 'pelvis' && this.near(o)) this.pelvis = o
    })
    const p = this.pelvis as THREE.Object3D | null
    const root = p?.parent
    if (root) this.limbs = LIMBS.map((pair) => pair.map((n) => root.getObjectByName(n)))
  }
}

export class MatchView implements GameLike {
  readonly fighters: Seen[] = []
  readonly mode: { readonly id: string }
  readonly perf = { tier: 'medium' }
  readonly post: { sceneTarget(): THREE.WebGLRenderTarget }
  countT = -1
  private readonly ctx: FeatureContext
  private target: THREE.WebGLRenderTarget | null = null
  private clock = 0
  private polled = -1
  private tiered = -1
  /** counters of the game's as they last stood; -1: not looked at yet */
  private struck = -1
  private parried = -1
  private perfectAt = -1

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.mode = { get id() { return ctx.mode } }
    // (a match is drawn into a texture; any texture makes the same shaders as the game's own)
    this.post = { sceneTarget: () => (this.target ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })) }
  }

  get scene(): THREE.Scene { return this.ctx.scene }
  get camera(): THREE.Camera { return this.ctx.camera }
  get renderer(): THREE.WebGLRenderer { return this.ctx.renderer }
  get hud(): HTMLElement { return this.ctx.hud }
  get phase(): string { return this.ctx.phase }
  get paused(): boolean { return this.ctx.paused }

  overlayOpen(): boolean {
    return OVERLAYS.some((id) => !!document.getElementById(id))
  }

  /** Who is there. Once a frame, before anything else is read. */
  look(dt: number): void {
    this.clock += dt
    const d = this.ctx.hook<DuelInfo>('duelInfo')
    const p = this.ctx.player()
    if (!d.active || !d.player || !d.foe || !p) {
      this.fighters.length = 0
      return
    }
    let [me, foe] = this.fighters
    if (me?.id !== d.player.id || foe?.id !== d.foe.id) {
      const el = this.ctx.element
      const theirs = this.ctx.hook<{ id: number; f: ElementId }[]>('fighterSpots').find((f) => f.id === d.foe!.id)?.f ?? el
      me = this.fighter(d.player.id, 'player', el, p.hp)
      foe = this.fighter(d.foe.id, 'captain', theirs, d.foe.hp)
      this.fighters.splice(0, this.fighters.length, me, foe)
      this.polled = this.struck = this.parried = this.perfectAt = -1
    }
    me.bendEl = this.ctx.element // (the Harmonist's changes)
    me.x = p.x
    me.z = p.z
    me.yaw = p.yaw
    me.mv.y = p.y
    foe.x = d.foe.x
    foe.z = d.foe.z
    foe.yaw = Math.atan2(me.x - foe.x, me.z - foe.z)
    this.health(me, p.hp, d.player.alive)
    this.health(foe, d.foe.hp, d.foe.alive)
    if (me.combo.step >= 0) me.combo.t += dt
    if (foe.swing >= 0) foe.swing += dt
    if (this.clock - this.polled < LOOK.every && this.polled >= 0) return
    this.polled = this.clock
    this.blows(me, foe)
    this.standing(me)
    this.standing(foe)
    this.flip(me)
    this.parries(me, foe)
  }

  private fighter(id: number, role: string, el: ElementId, hp: number): Seen {
    const at = { x: 0, z: 0 }
    const body = new Body(this.ctx.scene, at)
    const f: Seen = {
      id, role, faction: el, bendEl: el, x: 0, z: 0, yaw: 0, hp, damage: 1, radius: 0.5, alive: true, kx: 0, kz: 0, hitsN: 0, staggersN: 0, parries: 0,
      swing: -1, swingStep: -1, combo: { step: -1, t: 0 }, mv: { y: 0, grounded: true, flipT: -1, flipDir: 'front' }, stun: 0,
      figure: { anim: { animator: { limbEnd: (i, out) => {
        at.x = f.x
        at.z = f.z
        return body.limbEnd(i, out, this.clock)
      } } } },
    }
    return f
  }

  private health(f: Seen, hp: number, alive: boolean): void {
    if (f.hp - hp > LOOK.blow) f.hitsN++
    f.hp = hp
    f.alive = alive
  }

  /** How far each is in their chain of five; the time between two looks is counted on. */
  private blows(me: Seen, foe: Seen): void {
    const close = Math.hypot(foe.x - me.x, foe.z - me.z) < LOOK.reach
    const p = close ? this.ctx.hook<PunchInfo>('punchInfo') : null
    const mine = p?.step ?? -1
    if (mine !== me.combo.step) me.combo = { step: mine, t: 0 }
    const theirs = p?.foes.find((f) => f.id === foe.id)?.step ?? -1
    if (theirs !== foe.swingStep || theirs < 0) foe.swing = theirs < 0 ? -1 : 0
    foe.swingStep = theirs
  }

  private standing(f: Seen): void {
    const u = this.ctx.hook<UnitInfo | null>('unit', f.id)
    if (!u) return
    if (u.stunT > f.stun + LOOK.stagger) f.staggersN++
    f.stun = u.stunT
    f.mv.y = u.y
    f.mv.grounded = u.grounded
  }

  /** (It turns whole skeletons over: only asked while the player is in the air.) */
  private flip(me: Seen): void {
    if (me.mv.grounded) {
      me.mv.flipT = -1
      return
    }
    const f = this.ctx.hook<{ going?: boolean; dir: GameFighter['mv']['flipDir'] | null }>('flipInfo')
    me.mv.flipT = f.going ? Math.max(0, me.mv.flipT) + LOOK.every : -1
    if (f.dir) me.mv.flipDir = f.dir
  }

  private parries(me: Seen, foe: Seen): void {
    const { ctx } = this
    if (ctx.mode !== 'trial2') {
      // (there a tight parry is an event of its own, and no other shows)
      const { last } = ctx.hook<{ last: { t: number; kind: string; by: number }[] }>('fightInfo')
      let at = this.perfectAt
      for (const e of last) {
        if (e.kind !== 'perfect-parry') continue
        if (this.perfectAt >= 0 && e.t > this.perfectAt) this.parry(e.by === me.id ? me : foe)
        at = Math.max(at, e.t)
      }
      this.perfectAt = Math.max(0, at)
      return
    }
    const { made } = ctx.hook<{ made: { struck: number } }>('guardInfo')
    if (made.struck === this.struck) return
    this.struck = made.struck
    let n = 0
    const { sounds } = ctx.hook<{ sounds: Record<string, number> }>('mixInfo')
    for (const k in sounds) if (k.startsWith('hit:parried')) n += sounds[k]
    // (whose: the one with the guard up)
    if (this.parried >= 0 && n > this.parried) this.parry(ctx.hook<{ me?: { guard?: boolean } | null }>('trial2Info').me?.guard ? me : foe)
    this.parried = n
  }

  private parry(f: Seen): void {
    f.parries++
    f.grd = { perfect: true }
  }

  /** The quality the game draws with now. */
  readTier(): string {
    if (this.tiered < 0 || this.clock - this.tiered > LOOK.tier) {
      this.tiered = this.clock
      this.perf.tier = this.ctx.hook<{ tier: string }>('perfInfo').tier
    }
    return this.perf.tier
  }

  hurtFighter(victim: GameFighter, attacker: GameFighter | null, strike: { damage: number; knock: number }, from?: { x: number; z: number } | null): void {
    if (!attacker || strike.damage <= 0) return
    const el = attacker.bendEl
    this.ctx.hook('labStrike', victim.id, el, false, strike.damage / (el === 'fire' && victim.faction !== 'fire' ? 1 + BURNS : 1))
    if (!from || strike.knock <= 0) return
    const dx = victim.x - from.x
    const dz = victim.z - from.z
    const d = Math.hypot(dx, dz) || 1
    this.pull((dx / d) * strike.knock, (dz / d) * strike.knock)
  }

  /** Sets the foe going (m/s): in these modes there is one, so the nearest is the one. */
  pull(vx: number, vz: number): void {
    this.ctx.hook('knockFoe', vx, vz)
  }

  drop(): void {
    this.target?.dispose()
    this.target = null
    this.fighters.length = 0
  }
}

const views = new WeakMap<object, MatchView>()

/** The match under way as the registry's context shows it, or null (another host, another mode). */
export function matchView(ctx: unknown): MatchView | null {
  const c = ctx as Partial<FeatureContext> | null | undefined
  if (!c || typeof c.hook !== 'function' || typeof c.player !== 'function' || !c.mode || !isDuel(c.mode)) return null
  let v = views.get(c)
  if (!v) views.set(c, (v = new MatchView(c as FeatureContext)))
  if (!v.fighters.length && (c.phase === 'play' || c.phase === 'intro')) v.look(0)
  return v
}
