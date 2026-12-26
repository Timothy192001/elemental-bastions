// Footsteps that go with the feet. The game asks for a step at every 0.8 m of ground, which at a sprint is twelve a second
// under legs that take three. In a match the player's own steps are heard when their boots come down (seen on the body,
// just posed), at the loudness of that speed; everybody else's prints are thinned to the stride of a person that fast.
// In the walkable city the steps are timed by `hero-impact-weight` already: they get the same heel and toes.
import type * as THREE from 'three'
import { WALKER } from '../../bases/walker/index.ts'
import { AudioBus } from '../../game/audio.ts'
import type { FootSound, Surface } from '../../game/footsteps.ts'
import { FoleySound, isHard } from './foley.ts'
import type { Bus } from './sound.ts'
import { Contact, Prints, STEP, newTread, treadAt } from './steps.ts'

/** The player's body, as much as is used of game/captain.ts's `Captain`. */
export interface Body {
  readonly root: THREE.Object3D
  readonly animator: {
    touching(): { readonly boots: readonly { readonly ball: THREE.Object3D }[] }
  }
}

/** `hero-impact-weight`'s sound of a step in the city. */
interface CitySteps { step(on: 'dirt' | 'stone' | 'wood', s: { hard: number; loud: number }): void }

/** s between two looks for the body: it changes with a match, an outfit, a respawn */
const LOOK = 0.5
type Step = (this: AudioBus, fs: FootSound, at?: Parameters<AudioBus['footstep']>[1]) => void

export class Footfalls {
  readonly sound: FoleySound
  readonly made = { boots: 0, prints: 0, others: 0, left: 0 }
  private readonly find: () => Body | null
  private readonly offs: (() => void)[] = []
  private readonly tread = newTread()
  private readonly boots = [new Contact(), new Contact()] as const
  private readonly own = new Prints(1)
  private readonly others = new Prints(24)
  private readonly fs: FootSound = { surface: 'grass', pace: 'walk', step: 0, armour: 0, cloth: 0, wet: false }
  private body: Body | null = null
  private feet: ReturnType<Body['animator']['touching']>['boots'] = []
  private bus: AudioBus | null = null
  private play: Step
  private clock = 0
  private look = 0
  private quiet = 0
  private since = 0
  /** the game's prints since a boot was last seen coming down */
  private blind: number = STEP.patience
  /** m gone since the game's last print */
  private way = 0
  private x = NaN
  private z = NaN
  private vx = 0
  private vz = 0

  /** `find`: the player's body in a match, or null. `city`: whatever makes the steps of the walkable city, if there. */
  constructor(bus: Bus, find: () => Body | null, city: { prototype: CitySteps } | null = null) {
    this.sound = new FoleySound(bus)
    this.find = find
    const proto = AudioBus.prototype
    const step = (this.play = proto.footstep)
    const self = this
    const mine: Step = function (fs, at) {
      self.bus = this
      if (self.told(fs, at)) step.call(this, fs, at)
    }
    proto.footstep = mine
    this.offs.push(() => {
      if (proto.footstep === mine) proto.footstep = step
    })
    if (!city) return
    const { prototype } = city
    const was = prototype.step
    const ours: CitySteps['step'] = function (this: CitySteps, on, s) {
      const loud = s.loud
      const t = treadAt(s.hard * WALKER.speed * WALKER.sprint, false, self.tread)
      // (theirs has three loudnesses, one a pace; a slow walk is softer still)
      s.loud = Math.min(loud, loud * (t.step / 0.55))
      was.call(this, on, s)
      s.loud = loud
      self.foley(on)
    }
    prototype.step = ours
    this.offs.push(() => {
      if (prototype.step === ours) prototype.step = was
    })
  }

  private get speed(): number {
    return Math.sqrt(this.vx * this.vx + this.vz * this.vz)
  }

  /** The game asks for a step. True: as it asked. */
  private told(fs: FootSound, at: { x: number; z: number } | undefined): boolean {
    const walked = fs.pace === 'walk' || fs.pace === 'run' || fs.pace === 'sprint'
    if (at) {
      if (!walked || this.others.heard(at.x, at.z, this.clock)) return ++this.made.others > 0
      this.made.left++
      return false
    }
    if (!walked) {
      this.quiet = Math.max(this.quiet, fs.pace === 'roll' ? STEP.rolled : STEP.landed)
      return true
    }
    // (nobody is on the way anywhere: a turn on the spot, a foot set down in a stance. That is the game's to time)
    if (!this.body || this.speed < STEP.still) return true
    this.way = 0
    this.fs.surface = fs.surface
    this.fs.wet = fs.wet
    this.fs.pace = fs.pace
    if (this.blind < STEP.patience) {
      this.blind++
      this.made.left++
      return false
    }
    // no boot to be seen, or none that comes down: every so many prints
    if (this.quiet > 0 || !this.own.heard(this.x, this.z, this.clock)) {
      this.made.left++
      return false
    }
    this.made.prints++
    this.fall()
    return false
  }

  /** One foot comes down. */
  private fall(): void {
    const { fs, bus } = this
    const t = treadAt(this.speed, fs.pace === 'sprint', this.tread)
    const water = fs.surface === 'water'
    fs.step = t.step
    fs.armour = t.armour * (water ? 0.7 : 1)
    fs.cloth = t.cloth * (water ? 0.5 : 1)
    if (bus) this.play.call(bus, fs)
    this.foley(fs.surface)
    this.since = 0
  }

  private foley(on: Surface): void {
    const { tread: t, sound } = this
    // (water closes over a foot: no heel, no edge)
    if (on === 'water') return
    const hard = isHard(on)
    sound.play(hard ? 'roll-hard' : 'roll-soft', t.roll, t.rollAt)
    sound.play(hard ? 'tap-hard' : 'tap-soft', t.tap)
    sound.play('push', t.push, t.pushAt)
  }

  /** Every frame. `on`: a match is running and not held. Allocates nothing but when it looks for the body. */
  update(dt: number, on: boolean): void {
    this.clock += dt
    if (!this.sound.ready) this.sound.prepare()
    if (!on || !(dt > 0)) {
      this.x = NaN
      return
    }
    this.quiet -= dt
    this.since += dt
    this.look -= dt
    if (this.look <= 0) {
      this.look = LOOK
      this.seek()
    }
    const { body, feet } = this
    if (!body) return
    const e = body.root.matrixWorld.elements
    const dx = e[12] - this.x
    const dz = e[14] - this.z
    this.x = e[12]
    this.z = e[14]
    // (the first look, a respawn)
    if (!(Math.abs(dx) + Math.abs(dz) < 3)) {
      this.vx = this.vz = 0
      return
    }
    const k = Math.min(1, dt * 14)
    this.vx += (dx / dt - this.vx) * k
    this.vz += (dz / dt - this.vz) * k
    const v = this.speed
    this.way += v * dt
    // (standing about: a foot that is moved then is no step)
    if (v < STEP.still) {
      for (const b of this.boots) b.reset()
      return
    }
    for (let i = 0; i < feet.length; i++) {
      const at = feet[i].ball.matrixWorld.elements
      if (!this.boots[i].step(dt, at[12], at[14], v) || this.way > STEP.aloft) continue
      this.blind = 0
      if (v > STEP.dash || this.quiet > 0 || this.since < STEP.rest) continue
      this.made.boots++
      this.fall()
    }
  }

  private seek(): void {
    const body = this.find()
    if (body === this.body) return
    this.body = body
    this.feet = body ? body.animator.touching().boots.slice(0, 2) : []
    this.x = NaN
    this.blind = STEP.patience
    for (const b of this.boots) b.reset()
  }

  onModeChange(): void {
    this.body = null
    this.feet = []
    this.look = 0
    this.own.clear()
    this.others.clear()
    this.sound.clear()
  }

  dispose(): void {
    for (const off of this.offs) off()
    this.offs.length = 0
    this.onModeChange()
  }
}
