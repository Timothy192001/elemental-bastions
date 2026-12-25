// The other fighters of a match: the duel's foe, allies, the captains near you. They are the same bodies the player's own
// fighter has; what they lacked is what a dozen features give to that one alone. Whoever is near gets the same layers here:
// skin with blood under it, robes that fold and swing, a living face, hands, weight in the run, breath.
//
// Bodies are met where the game poses them, as those features do; the methods wrapped here are given back at the end.
import type * as THREE from 'three'
import { Surfaces } from '../../art/astra-3d/surfaces.ts'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import { SecondaryRig } from '../../character/secondary-motion/index.ts'
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings } from '../../game/settings.ts'
import { Layer } from '../hero-breathing-micro-motion/layer.ts'
import { HeroRobe, type Figure } from '../hero-cloth-folds-physics/robe.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { NO_CUE } from '../hero-facial-expressions/mood.ts'
import { HeroHands } from '../hero-hand-detail/hands.ts'
import { LocomotionLayer } from '../hero-locomotion-polish/layer.ts'
import { ToneShapes } from '../hero-skin-shading/bake.ts'
import { Body as Skin } from '../hero-skin-shading/wearers.ts'
import type { FeatureContext } from '../types.ts'
import { OFF_FIELD, cared, shaded, type Tier } from './rules.ts'

/** Nearer to the player's place than this a body is the player's own (m). */
const SAME = 0.02
/** s without being posed before somebody is let go of, and between two looks at who is near */
const AWAY = 0.6, LOOK = 0.25
/** So many frames a face is looked for. */
const TRIES = 30

/** One fighter who is not the player. */
interface Person {
  root: THREE.Object3D
  seed: number
  faction: FactionId | null
  away: number
  idle: number
  cared: boolean
  /** looks for a face that found none */
  tries: number
  /** a layer that failed once is not tried again on this body */
  off: Set<string>
  skin: Skin | null
  robe: HeroRobe | null
  face: HeroFace | null
  hands: HeroHands | null
  walk: LocomotionLayer | null
  breath: Layer | null
}

export interface CareInfo { away: number; cared: boolean; skin: boolean; robe: boolean; face: boolean; hands: boolean; walk: boolean; breath: boolean; failed: string[] }

export class Fighters {
  private readonly people = new Map<THREE.Object3D, Person>()
  private readonly order: Person[] = []
  private readonly tones = new ToneShapes()
  private surfaces: Surfaces | null = null
  private readonly ctx: FeatureContext
  private me: { x: number; z: number } | null = null
  private fresh = false
  private now: HeroRobe | null = null
  private tier: Tier = 'medium'
  private calm = false
  private look = 0
  private seeds = 100
  private on = true
  private readonly undo: (() => void)[] = []

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    const mine = this
    const wrap = <T extends object, K extends keyof T>(proto: T, key: K, make: (was: T[K]) => T[K]): void => {
      const was = proto[key], now = (proto[key] = make(was))
      this.undo.push(() => {
        if (proto[key] === now) proto[key] = was
      })
    }
    wrap(MotionDrive.prototype, 'update', (was) => function (this: MotionDrive, dt, s) {
      was.call(this, dt, s)
      if (mine.on && dt > 0) mine.moved(this, dt, s)
    })
    wrap(CaptainAnimator.prototype, 'update', (was) => function (this: CaptainAnimator, dt, s) {
      was.call(this, dt, s)
      if (mine.on && dt > 0) mine.posed(this, dt, s)
    })
    wrap(CharacterFlair.prototype, 'body', (was) => function (this: CharacterFlair, cap, element, dt, s, yaw) {
      const before = mine.now
      mine.now = mine.on ? mine.robed(cap, element) : null
      try {
        was.call(this, cap, element, dt, s, yaw)
      } finally {
        mine.now = before
      }
    })
    wrap(SecondaryRig.prototype, 'update', (was) => function (this: SecondaryRig, dt, wind) {
      const r = mine.now
      if (!r) return was.call(this, dt, wind)
      mine.now = null // (it may ask the rig itself, on a body without a robe)
      r.wind.reduceMotion = mine.calm
      r.move(this, dt, wind)
    })
  }

  /** Where the player is, asked for once a frame: bodies are posed after everybody has moved. */
  private player(again = false): { x: number; z: number } | null {
    if (this.fresh && !again) return this.me
    this.fresh = true
    const at = this.ctx.player()
    // (a new object each time from the game: only its numbers are kept)
    if (at) {
      this.me ??= { x: 0, z: 0 }
      this.me.x = at.x
      this.me.z = at.z
    } else this.me = null
    return this.me
  }

  private person(root: THREE.Object3D): Person | null {
    if (OFF_FIELD.has(this.ctx.mode)) return null
    let me = this.player()
    if (!me) return null
    // (figures hang right under the field; the body is somewhere in one)
    let x = 0, z = 0, top: THREE.Object3D = root
    for (; top.parent; top = top.parent) {
      x += top.position.x
      z += top.position.z
    }
    if (top !== this.ctx.scene) return null
    let away = Math.hypot(x - me.x, z - me.z)
    const p = this.people.get(root)
    // (before somebody is taken for another: the test hooks step the game between two frames)
    if (!p && away >= SAME && (me = this.player(true))) away = Math.hypot(x - me.x, z - me.z)
    if (away < SAME) {
      // (a body that was somebody else's is the player's now)
      if (p) this.drop(p)
      return null
    }
    if (p) {
      p.away = away
      p.idle = 0
      return p
    }
    const made: Person = { root, seed: this.seeds++, faction: null, away, idle: 0, cared: false, tries: 0, off: new Set(), skin: null, robe: null, face: null, hands: null, walk: null, breath: null }
    this.people.set(root, made)
    this.look = 0
    return made
  }

  /** Never throws: this runs inside the game's own frame. */
  private safely(p: Person, what: 'skin' | 'robe' | 'face' | 'hands' | 'walk' | 'breath', f: () => void): void {
    if (p.off.has(what)) return
    try {
      f()
    } catch (e) {
      console.warn(`Realistic AI characters: a fighter goes on without ${what}:`, e)
      p.off.add(what)
      this.take(p, what)
    }
  }

  /** The library has posed a body: weight in the run, then breath. */
  private moved(drive: MotionDrive, dt: number, s: CaptainState): void {
    const p = this.person(drive.body.root)
    if (!p?.cared) return
    this.safely(p, 'walk', () => {
      p.walk ??= new LocomotionLayer()
      p.walk.update(dt, drive.body, drive.place)
    })
    this.safely(p, 'breath', () => {
      if (p.breath?.drive !== drive) {
        p.breath?.dispose()
        p.breath = new Layer(drive, p.seed)
      }
      p.breath!.update(dt, s, drive.place.x, drive.place.z, NOTHING)
    })
  }

  private posed(a: CaptainAnimator, dt: number, s: CaptainState): void {
    const p = this.person((a as unknown as { root: THREE.Object3D }).root)
    if (!p?.cared) return
    this.safely(p, 'face', () => {
      if (!p.face) {
        p.face = HeroFace.find(p.root, p.seed)
        // (its parts are named once the game has chosen a level of detail for it: a few frames may pass)
        if (!p.face) return void (++p.tries > TRIES && p.off.add('face'))
      }
      p.face.update(dt, s, NO_CUE)
    })
    if (!shaded(this.ctx.mode)) return
    if (p.faction && a.hands.length) this.safely(p, 'hands', () => {
      if (p.hands?.animator !== a) {
        p.hands?.dispose()
        p.hands = new HeroHands(p.root, a, p.faction!)
      }
      p.hands!.update(dt, s)
    })
    this.safely(p, 'skin', () => {
      p.skin ??= new Skin(p.root, this.tones)
      p.skin.tick(dt)
      p.skin.fit()
    })
  }

  private robed(cap: Figure, element: Parameters<CharacterFlair['body']>[1]): HeroRobe | null {
    const p = this.person(cap.root)
    if (!p) return null
    p.faction = toFaction(element)
    if (!p.cared || p.off.has('robe')) return null
    if (p.robe && (p.robe.faction !== p.faction || p.robe.figure !== cap)) this.take(p, 'robe')
    if (!p.robe) this.safely(p, 'robe', () => {
      p.robe = new HeroRobe(cap, p.faction!)
      // (threads and folds need a shader: only where it is made behind the loading screen, and not on the game's Low)
      if (shaded(this.ctx.mode) && this.tier !== 'low') p.robe.dress((this.surfaces ??= new Surfaces()).weave().normalMap)
    })
    return p.robe
  }

  private take(p: Person, what: 'skin' | 'robe' | 'face' | 'hands' | 'walk' | 'breath'): void {
    try {
      if (what === 'skin') p.skin?.off()
      else if (what === 'robe') p.robe?.undress()
      else if (what === 'walk') p.walk?.reset()
      else p[what]?.dispose()
    } catch (e) {
      console.warn('Realistic AI characters:', e)
    }
    p[what] = null
  }

  private strip(p: Person): void {
    // (skin over hands: the last on is the first off)
    for (const w of ['skin', 'hands', 'face', 'robe', 'breath', 'walk'] as const) this.take(p, w)
    p.cared = false
  }

  private drop(p: Person): void {
    this.strip(p)
    this.people.delete(p.root)
  }

  /** Once a frame. */
  update(dt: number): void {
    const { ctx } = this
    if (OFF_FIELD.has(ctx.mode) || ctx.phase === 'menu') {
      this.me = null
      if (this.people.size) this.leave()
      return
    }
    this.fresh = false
    if (!ctx.paused) for (const p of this.people.values()) if ((p.idle += dt) > AWAY && !within(p.root, ctx.scene)) this.drop(p)
    if ((this.look -= dt) > 0) return
    this.look = LOOK
    this.tier = ctx.hook<{ tier: Tier }>('perfInfo').tier
    this.calm = getSettings().reduceMotion
    this.order.length = 0
    for (const p of this.people.values()) this.order.push(p)
    this.order.sort(byDistance)
    for (let i = 0; i < this.order.length; i++) {
      const p = this.order[i], want = p.idle < AWAY && cared(ctx.mode, this.tier, i, p.away, p.cared)
      if (want === p.cared) continue
      if (want) p.cared = true
      else this.strip(p)
    }
  }

  /** The match is over: the bodies go back to a pool that anybody may be dressed from. */
  leave(): void {
    for (const p of [...this.people.values()]) this.drop(p)
  }

  info(): CareInfo[] {
    return [...this.people.values()].map((p) => ({ away: +p.away.toFixed(1), cared: p.cared, skin: !!p.skin, robe: !!p.robe, face: !!p.face, hands: !!p.hands, walk: !!p.walk, breath: !!p.breath, failed: [...p.off] }))
  }

  dispose(): void {
    this.on = false
    this.leave()
    for (const f of this.undo) f()
    this.tones.dispose()
    this.surfaces?.dispose()
  }
}

const NOTHING: readonly never[] = []
const byDistance = (a: Person, b: Person): number => a.away - b.away
function within(o: THREE.Object3D, scene: THREE.Object3D): boolean {
  let top = o
  while (top.parent) top = top.parent
  return top === scene
}
