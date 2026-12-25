// Charged techniques: hold a move's button as ever, and the element gathers round both fists while a tone climbs; let go, and
// besides the move itself the element's own technique goes off (rules.ts). In every match with the player's moves, one on one
// and in sieges, and in the throws from a city's wall. No button, nothing on the page. See README.md.
import type * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { WallDefense, type ShotSpec } from '../../bases/city-expansion/wall-defense/index.ts'
import { AudioBus } from '../../game/audio.ts'
import { chargeNow, type ChargeView } from '../../game/hold-charge.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { TechniqueLooks } from './looks.ts'
import { Release } from './release.ts'
import { WALL_TECHNIQUES, strength } from './rules.ts'
import { FieldWays, MoveRunner, inside } from './seam.ts'
import { RisingTone } from './sound.ts'

/** Screens without a hero of the player's own in a fight. */
const ELSEWHERE: readonly string[] = ['menu', 'base', 'visit']

/** A charged throw as it goes off: told once, however many pieces it leaves the hands in. */
export class Loosed {
  private throws: number
  private blows: number
  private readonly view: ChargeView
  constructor(view: ChargeView) {
    this.view = view
    this.throws = view.throws
    this.blows = view.blows
  }
  /** Its charge, or 0. */
  take(): number {
    const { view } = this
    if (view.blows === this.blows) return 0
    this.blows = view.blows
    if (view.throws === this.throws) return 0
    this.throws = view.throws
    return view.thrown
  }
}

/** What a charged throw of `level` leaves where it comes down; it flies the arc of the throw itself. */
export function wallShot(faction: WallDefense['faction'], level: number, gravity: number): ShotSpec | null {
  const k = strength(level)
  if (k <= 0) return null
  const o = WALL_TECHNIQUES[faction]
  return { ...o, faction, source: 'player', gravity, damage: o.damage * k, ...(o.knock ? { knock: o.knock * k } : null), ...(o.launch ? { launch: o.launch * k } : null) }
}

/** The game's own sound: no hook hands it out, but one asks it for its mixer. */
function busOf(ctx: FeatureContext): AudioBus | null {
  const proto = AudioBus.prototype
  const own = proto.getMixer
  let found: AudioBus | null = null
  proto.getMixer = function (this: AudioBus) {
    found = this
    return own.call(this)
  }
  try {
    ctx.hook('audioDebug')
  } catch {
    // (then it is silent)
  } finally {
    proto.getMixer = own
  }
  return found
}

/** The hero of the walkable city: other rooms have one of their own, in a scene without a city. */
const walksInCity = (hero: BaseHero): boolean => !!hero.root.parent?.children.some((o) => o.name === 'outpost' || o.name === 'city' || o.name === 'defend')

export interface ChargedTechniques extends FeaturePlugin {
  /** for checks */
  readonly now: { readonly release: Release; readonly looks: TechniqueLooks | null; readonly tone: RisingTone | null }
}

export function createChargedTechniques(): ChargedTechniques {
  const release = new Release()
  const ways = new FieldWays()
  const aim = { yaw: 0, far: -1 }
  const flat = (): number => 0
  let looks: TechniqueLooks | null = null
  let tone: RisingTone | null = null
  let mine: THREE.Object3D | null = null
  let cityHero: BaseHero | null = null
  let on = false

  const forget = (): void => {
    release.stop()
    looks?.clear()
    mine = null
    cityHero = null
  }
  /** These run inside the game's own calls: they must never stop them. */
  const fail = (e: unknown): void => {
    on = false
    forget()
    if (looks) looks.mesh.visible = false
    console.error('charged-techniques is switched off', e)
  }

  return {
    id: 'charged-techniques',
    label: 'Charged techniques',

    mount(ctx) {
      on = true
      looks = new TechniqueLooks()
      looks.stand(ctx.scene) // (its one program is made behind the loading screen)
      tone = new RisingTone(busOf(ctx))
      const match = new Loosed(chargeNow.match)
      const wall = new Loosed(chargeNow.wall)

      const moves = MoveRunner.prototype
      const drive = MotionDrive.prototype
      const base = BaseHero.prototype
      const walls = WallDefense.prototype
      const was = { drive: moves.drive, step: moves.step, pose: drive.update, hero: base.update, gone: base.dispose, wall: walls.update }

      const driven = (moves.drive = function (this: MoveRunner, a, stick, live, dt) {
        const out = was.drive.call(this, a, stick, live, dt)
        if (on && stick) try {
          const level = match.take()
          if (!live) release.stop()
          else if (level > 0 && ways.at(this)) {
            ways.move = inside(this).sides[0].f.state.id ?? 'ground-pound'
            ways.aim(aim)
            release.begin(ways, chargeNow.match.thrownEl, level, aim.yaw, aim.far)
          }
        } catch (e) {
          fail(e)
        }
        return out
      })
      const stepped = (moves.step = function (this: MoveRunner, dt) {
        // (before the game's own step, which deals out whatever has been struck by then)
        if (on && release.on) try {
          if (ways.at(this)) release.step(dt, ways)
          else release.stop()
        } catch (e) {
          fail(e)
        }
        was.step.call(this, dt)
      })
      const posed = (drive.update = function (this: MotionDrive, dt, s) {
        was.pose.call(this, dt, s)
        // (asked only while something charges and it is not known yet: a figure stands where its fighter does)
        if (!on || mine || !chargeNow.match.on || !(dt > 0) || ELSEWHERE.includes(ctx.mode) || ctx.mode === 'city') return
        const at = ctx.player()
        const e = this.body.root.parent?.matrixWorld.elements
        if (at && e && Math.hypot(e[12] - at.x, e[14] - at.z) < 0.02) mine = this.body.root
      })
      const trod = (base.update = function (this: BaseHero, dt, level) {
        was.hero.call(this, dt, level)
        if (!on || this === cityHero || ctx.mode !== 'city' || !walksInCity(this)) return
        cityHero = this
        mine = this.captain.root
        looks?.stand(this.root.parent!)
      })
      const left = (base.dispose = function (this: BaseHero) {
        if (this === cityHero) {
          forget()
          looks?.stand(ctx.scene)
        }
        was.gone.call(this)
      })
      const held = (walls.update = function (this: WallDefense, dt, f) {
        was.wall.call(this, dt, f)
        if (on) try {
          const level = wall.take()
          if (level <= 0) return
          // the throw that has just left the hands
          const { flying } = this.shots
          let main = null
          for (let i = flying.length - 1; i >= 0 && !main; i--) if (flying[i].spec.source === 'player') main = flying[i]
          const spec = main && wallShot(this.faction, level, main.spec.gravity)
          if (main && spec) this.shots.fire(spec, main.p, main.v)
        } catch (e) {
          fail(e)
        }
      })

      return () => {
        on = false
        forget()
        looks?.dispose()
        looks = null
        tone = null
        // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
        if (moves.drive === driven) moves.drive = was.drive
        if (moves.step === stepped) moves.step = was.step
        if (drive.update === posed) drive.update = was.pose
        if (base.update === trod) base.update = was.hero
        if (base.dispose === left) base.dispose = was.gone
        if (walls.update === held) walls.update = was.wall
      }
    },

    update(ctx, dt) {
      if (!on || !looks || !tone || ELSEWHERE.includes(ctx.mode)) return
      const city = ctx.mode === 'city'
      if (!city && ctx.paused) return
      const v = city ? chargeNow.wall : chargeNow.match
      tone.update(v.on, v.el, v.level)
      if (v.on || looks.shown > 0) looks.body(mine)
      // (a match's body may be another one the next time: it is looked for anew at each charge)
      else if (!city) mine = null
      looks.update(dt, v.on, v.el, v.level, release, city ? flat : surfaceAt, getSettings().reduceMotion)
    },

    onModeChange(ctx, mode) {
      if (mode !== 'city' || !cityHero) forget()
      if (mode !== 'city') looks?.stand(ctx.scene)
    },

    get now() {
      return { release, looks, tone }
    },
  }
}

export default createChargedTechniques()
