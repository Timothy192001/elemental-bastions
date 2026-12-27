// A sprint that answers at once, in the walkable Base and in every match: a Base walk that breaks into a sprint, a body that
// knows where the stick points and goes into its cuts, and dust and a low beat that come as the boots land and push off.
// No buttons, nothing on the page, no picture of its own. See README.md.
import { CityStand } from '../../bases/integration/city-defense/index.ts'
import { BaseWalker, WALKER } from '../../bases/walker/index.ts'
import { AudioBus } from '../../game/audio.ts'
import type { CaptainState } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { StepDust, type Stand } from './dust.ts'
import { layCut } from './lean.ts'
import { StepPulse } from './pulse.ts'
import { Boot, Cut, SPRINT, beatOf, free, hurryUp, loudness } from './rules.ts'

/** Screens without a hero of the player's own to steer. */
const ELSEWHERE: ReadonlySet<string> = new Set(['menu', 'base', 'visit'])
/** The scene a hero of the Base walks in has one of these; a portrait's or the Wardrobe's has none. */
const YARD: ReadonlySet<string> = new Set(['outpost', 'city', 'defend'])
const TOP = WALKER.speed * WALKER.sprint

/** The game's sound, which nobody hands out: whoever is asked for its mixer while the hook runs. */
function findBus(ctx: FeatureContext): AudioBus | null {
  const proto = AudioBus.prototype
  const { getMixer } = proto
  let bus: AudioBus | null = null
  const asked: AudioBus['getMixer'] = function (this: AudioBus) {
    bus = this
    return getMixer.call(this)
  }
  proto.getMixer = asked
  try {
    ctx.hook('audioDebug')
  } catch {
    // (then the steps have no beat under them)
  }
  if (proto.getMixer === asked) proto.getMixer = getMixer
  return bus
}

export class Responsive {
  readonly cut = new Cut()
  readonly dust: StepDust
  readonly pulse: StepPulse | null
  /** for checks: boots seen coming down and pushing off */
  readonly made = { down: 0, off: 0, digs: 0 }
  private readonly ctx: FeatureContext
  private readonly offs: (() => void)[] = []
  private readonly boots = [new Boot(), new Boot()] as const
  private readonly at: Stand = { x: 0, z: 0, ux: 0, uz: 1, speed: 0, boots: new Float64Array(6), seen: Infinity }
  private hero: MotionDrive | null = null
  /** the Base: which way the stick points (a unit vector, world), and seconds for which that still holds */
  private wishX = 0
  private wishZ = 0
  private sprint = false
  private heard = 0
  private launch = 0
  private calm = false
  private live = true
  /** the tick that is being posed */
  private state: CaptainState | null = null
  private dt = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    const bus = findBus(ctx)
    this.pulse = bus && new StepPulse(bus)
    this.dust = new StepDust(this.at)
    const read = (): void => {
      this.calm = getSettings().reduceMotion
      if (this.calm) this.cut.reset()
    }
    read()
    this.offs.push(onSettingsChange(read), () => this.dust.dispose(), this.steer(), this.pose())
  }

  // ---- what the hands ask for in the Base ----

  /** Both ways of walking about there: the yard, and the walls in Defend. */
  private steer(): () => void {
    const self = this
    const yard = BaseWalker.prototype
    const walls = CityStand.prototype
    const { update } = yard
    const { step } = walls
    const walked: BaseWalker['update'] = function (this: BaseWalker, dt, input) {
      const { state } = this
      // (never slower than the walker's own ramp, and never past the sprint it has; a stick at rest sprints nowhere)
      if (self.live && input.sprint && dt > 0 && input.moveX * input.moveX + input.moveY * input.moveY > SPRINT.stick * SPRINT.stick)
        state.pace = hurryUp(state.pace, TOP, dt < WALKER.frameMost ? dt : WALKER.frameMost)
      update.call(this, dt, input)
      self.ask(input.moveX, input.moveY, input.sprint, this.orbit.yaw, state.mv.vx, state.mv.vz, dt)
    }
    const stood: CityStand['step'] = function (this: CityStand, dt, input, hero, camera, pinned) {
      const { state, orbit } = this.walker
      // (at a cannon the stick turns the barrel, a throw that charges plants the feet, and a raid that is over holds them)
      const { walls: w, raid } = this.defense
      const mans = w.manning !== null || w.charging || raid.over
      self.ask(mans ? 0 : input.moveX, mans ? 0 : input.moveY, input.sprint, orbit.yaw, state.mv.vx, state.mv.vz, dt)
      step.call(this, dt, input, hero, camera, pinned)
    }
    yard.update = walked
    walls.step = stood
    return () => {
      if (yard.update === walked) yard.update = update
      if (walls.step === stood) walls.step = step
    }
  }

  private ask(x: number, y: number, sprint: boolean, camYaw: number, vx: number, vz: number, dt: number): void {
    this.heard = vx * vx + vz * vz > SPRINT.moving * SPRINT.moving ? SPRINT.heard : this.heard - dt
    const l = Math.sqrt(x * x + y * y)
    if (l < SPRINT.stick) {
      this.wishX = this.wishZ = 0
      return
    }
    const sin = Math.sin(camYaw)
    const cos = Math.cos(camYaw)
    this.wishX = (y * sin - x * cos) / l
    this.wishZ = (y * cos + x * sin) / l
    this.sprint = sprint
  }

  // ---- the body ----

  private pose(): () => void {
    const self = this
    const drive = MotionDrive.prototype
    const body = MotionBody.prototype
    const { update, reset } = drive
    const { write } = body
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (!self.live || !(dt > 0) || !self.isHero(this)) return update.call(this, dt, s)
      // A match tells its fighters where the stick points; the Base does not, and a body that has to guess takes every
      // cut for a stop.
      if (self.ctx.mode === 'city' && self.heard > 0 && (self.wishX !== 0 || self.wishZ !== 0)) this.wish(self.wishX, self.wishZ, self.sprint)
      self.state = s
      self.dt = dt
      try {
        update.call(this, dt, s)
      } finally {
        self.state = null
      }
      self.tread(this, dt, s)
    }
    // (into the graph's own write, before the arms are eased and kept off the robe; later ones write the same pose again)
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      const s = self.state
      if (s && self.hero?.body === this && pose === this.graph.pose) {
        self.state = null
        if (!s.alive || s.downT >= 0) self.cut.reset()
        else if (!self.calm) {
          self.cut.step(self.dt, self.hero.place, free(this.graph.state, s))
          layCut(pose, self.cut, self.hero.place.yaw)
        }
      }
      write.call(this, pose, loose)
    }
    const restarted: MotionDrive['reset'] = function (this: MotionDrive) {
      if (this === self.hero) self.settle()
      reset.call(this)
    }
    drive.update = moved
    drive.reset = restarted
    body.write = posed
    return () => {
      if (drive.update === moved) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
      if (body.write === posed) body.write = write
    }
  }

  /** The player's own body. In a match everybody is moved the same way: theirs is the one that stands where the player does. */
  private isHero(drive: MotionDrive): boolean {
    if (drive === this.hero) return true
    const { ctx } = this
    const { mode } = ctx
    const holder = drive.body.root.parent
    if (!holder?.parent || ELSEWHERE.has(mode)) return false
    if (mode === 'city') {
      const { parent } = holder
      if (!holder.name.startsWith('base-hero-') || !parent.children.some((o) => YARD.has(o.name))) return false
    } else {
      // (while the one it has is on the field, nobody else is asked)
      const owner = this.hero?.body.root.parent?.parent
      if (owner && (owner === ctx.scene || owner.parent === ctx.scene)) return false
      if (holder.parent !== ctx.scene && holder.parent.children[1]?.name !== 'ring') return false
      const p = ctx.player()
      const e = holder.matrixWorld.elements
      if (!p || Math.abs(e[12] - p.x) > 0.06 || Math.abs(e[14] - p.z) > 0.06) return false
    }
    this.settle()
    this.dust.forget()
    this.hero = drive
    return true
  }

  /** The body has been posed: which boot came down, which one pushed off. */
  private tread(drive: MotionDrive, dt: number, s: CaptainState): void {
    const { at, boots, dust, hero } = this
    if (hero !== drive) return
    const { graph, root } = drive.body
    const { legs } = graph as FullGraph
    const e = root.parent!.matrixWorld.elements
    const p = drive.place
    const speed = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
    // (the library works in the figure's own metres)
    const size = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2])
    at.x = e[12]
    at.z = e[14]
    at.seen += dt
    dust.update(dt)
    if (speed > SPRINT.foot.still) {
      at.ux = p.vx / speed
      at.uz = p.vz / speed
    }
    at.speed = speed
    if (speed < SPRINT.foot.run || !p.sprint) this.launch = SPRINT.foot.launch
    if (!legs || !free(graph.state, s)) {
      boots[0].reset()
      boots[1].reset()
      return
    }
    for (let i = 0; i < 2; i++) {
      const foot = legs.feet[i]
      const b = i * 3
      at.boots[b] = foot.x * size
      at.boots[b + 1] = foot.z * size
      at.boots[b + 2] = foot.gy * size
      const how = boots[i].step(dt, foot.held, at.boots[b], at.boots[b + 1])
      if (how === 0 || speed < SPRINT.foot.still) continue
      if (how > 0) {
        this.made.down++
        at.seen = 0
      } else this.made.off++
      const launch = how < 0 && speed >= SPRINT.foot.sprint && this.launch > 0
      if (launch) this.launch--
      dust.step(i, how, launch)
      const beat = beatOf(how, speed)
      if (beat) this.pulse?.play(beat, loudness(beat, speed))
    }
    const { dig } = this.cut
    if (dig > 0) {
      this.cut.dig = 0
      this.made.digs++
      dust.dig(dig, boots[0].stands ? 0 : 1)
      this.pulse?.play('plant', 0.6 + 0.4 * dig)
    }
  }

  private settle(): void {
    this.cut.reset()
    this.boots[0].reset()
    this.boots[1].reset()
    this.at.seen = Infinity
    this.launch = 0
  }

  // ---- the clock ----

  /** Every frame, on every screen. */
  update(): void {
    if (!ELSEWHERE.has(this.ctx.mode)) this.pulse?.prepare()
    // (a hero that was taken out of its scene is nobody's any more)
    if (this.hero && !this.hero.body.root.parent?.parent) this.forget()
  }

  forget(): void {
    this.hero = null
    this.heard = 0
    this.wishX = this.wishZ = 0
    this.settle()
    this.dust.forget()
  }

  dispose(): void {
    this.live = false
    for (const off of this.offs) off()
    this.offs.length = 0
    this.forget()
  }
}

let on: Responsive | null = null

const plugin: FeaturePlugin & { readonly now: Responsive | null } = {
  id: 'ref-sprint-responsiveness',
  label: 'Sprint response',

  mount(ctx) {
    const mine = (on = new Responsive(ctx))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update() {
    on?.update()
  },

  onModeChange() {
    on?.forget()
  },

  get now() {
    return on
  },
}

export default plugin
