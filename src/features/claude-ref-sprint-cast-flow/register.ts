// Out of a run into a move and on again, without a stop between: the run goes on under a cast and out as the feet are set,
// two buttons pressed one after the other both come, and at home a walk stays a walk until a sprint is held. In the walkable
// Base and in every match. No button, nothing on the page, nothing drawn. See README.md.
import { BaseWalker } from '../../bases/walker/index.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import { MoveRunner, inside } from '../charged-techniques/seam.ts'
import type { FeaturePlugin } from '../types.ts'
import { Chain, Deliberate, FLOW, Glide, Late, Memory, heavyTime, legsAt, plantTime, type Hands } from './rules.ts'

/** The player's fighter: the game's own object. */
interface Actor {
  readonly x: number
  readonly z: number
  readonly kx?: number
  readonly kz?: number
  readonly alive: boolean
  readonly stunT: number
  readonly combo?: { readonly step: number }
  readonly mv: { vx: number; vz: number; readonly grounded: boolean }
}
interface Stick {
  readonly x: number
  readonly z: number
  readonly sprint: boolean
  readonly riding: boolean
}
/** What the runner tells the game to do with the body in this tick (the same object every time). */
interface Drive {
  readonly free: boolean
  readonly jump: boolean
  readonly guard: boolean
  readonly started: string | null
  readonly y: number
  vx: number
  vz: number
}
type Plan = { readonly marks: readonly (readonly [string, number])[]; readonly cancel: number; readonly rate: number }
/** The runner's own fighter: the move under way, the walk it allows and how far the legs run on under it. */
interface Mover {
  readonly state: Hands & { readonly plan: Plan | null; readonly yaw: number; readonly frozen: number }
  readonly walkX: number
  readonly walkZ: number
  legs: number
}

/** Moves with a way of their own: what carries the body has one of these marks. */
const carries = (p: Plan): boolean => {
  for (let i = 0; i < p.marks.length; i++) if (p.marks[i][0] === 'go' || p.marks[i][0] === 'ride') return true
  return false
}

export class CastFlow {
  readonly glide = new Glide()
  readonly chain = new Chain()
  readonly home = new Deliberate()
  /** for checks: runs carried into a move of each kind */
  readonly made = { heavy: 0, light: 0, strike: 0, dodge: 0, '': 0 }
  on = true
  private readonly memory = new Memory()
  private readonly late = new Late()
  private me: Actor | null = null
  private wasFree = true
  private wasStriking = false
  /** where the body stood at the last tick, and the speed it was told to go at from there */
  private x = 0
  private z = 0
  private told = 0
  /** seconds without a tick of the player's */
  private idle = 0

  reset(): void {
    this.glide.stop()
    this.chain.reset()
    this.memory.reset()
    this.late.reset()
    this.home.reset()
    this.me = null
    this.wasFree = true
    this.wasStriking = false
    this.told = this.idle = 0
  }

  /** Before the runner's own tick. */
  before(r: MoveRunner, a: Actor, dt: number): void {
    this.idle = 0
    if (this.me !== a) {
      this.reset()
      this.me = a
      this.x = a.x
      this.z = a.z
    }
    this.chain.before(moverOf(r).state)
    // how fast it really goes: a wall in the way leaves nothing to carry on
    const { mv } = a
    const dx = a.x - this.x
    const dz = a.z - this.z
    this.x = a.x
    this.z = a.z
    if (!(dt > 0)) return
    const real = Math.sqrt(dx * dx + dz * dz) / dt + 0.6
    const k = this.told > real ? real / this.told : 1
    this.memory.step(dt, (mv.vx + this.glideX) * k, (mv.vz + this.glideZ) * k, Math.sqrt(mv.vx * mv.vx + mv.vz * mv.vz) * k)
  }
  /** what the runner and we gave the body in the last tick, besides its own legs */
  private glideX = 0
  private glideZ = 0

  /** ... and after it, before the game moves the body by what it says. */
  after(r: MoveRunner, a: Actor, stick: Stick, live: boolean, dt: number, d: Drive): void {
    const { glide, memory } = this
    const me = moverOf(r)
    const { state } = me
    const { mv } = a
    const held = !live || !a.alive || a.stunT > 0 || state.frozen > 0
    this.chain.after(state, dt, d.started, !held && !d.guard && !stick.riding)
    const sprint = this.late.step(dt, stick.sprint)
    const striking = !!a.combo && a.combo.step >= 0
    const { wasFree, wasStriking } = this
    this.wasFree = d.free
    this.wasStriking = striking

    if (held || d.guard || d.jump || stick.riding || !mv.grounded || d.y >= 0) {
      if (d.free) this.letGo(a)
      glide.stop()
    } else if (d.started) this.takes(me, a)
    else if (wasFree && !d.free) {
      // the feet are taken without a move: a held button charges
      if (chargeNow.match.on && glide.begin('heavy', memory.x, memory.z, FLOW.charge, chargeNow.match.yaw)) this.plant(a)
    } else if (d.free && !wasFree) this.letGo(a)
    else if (d.free && striking && !wasStriking) {
      if (glide.begin('strike', memory.x, memory.z, 0, 0)) this.made.strike++
    } else if (d.free && !striking) glide.stop()

    if (glide.kind) this.carry(r, me, a, stick, sprint, dt, d)
    this.glideX = d.vx
    this.glideZ = d.vz
    this.told = Math.sqrt((mv.vx + d.vx) * (mv.vx + d.vx) + (mv.vz + d.vz) * (mv.vz + d.vz))
  }

  /** A move begins. */
  private takes(me: Mover, a: Actor): void {
    const { glide, memory } = this
    const { id, plan, yaw } = me.state
    if (!id || !plan || id === 'break-free' || carries(plan)) return glide.stop()
    if (id === 'dodge') {
      glide.begin('dodge', 0, 0, 0, yaw)
      this.made.dodge++
      return
    }
    // (the runner hands the run over to the legs of a move that walks; one that plants the feet leaves it to die away)
    const walks = me.walkX * me.walkX + me.walkZ * me.walkZ > 0.09
    const kind = walks ? 'light' : 'heavy'
    if (!glide.begin(kind, memory.x, memory.z, walks ? 0 : heavyTime(plantTime(plan.marks, plan.rate)), yaw)) return
    this.made[kind]++
    if (!walks) this.plant(a)
  }

  /** The run is ours from here: the game's own brake would take it off a second time. */
  private plant(a: Actor): void {
    a.mv.vx = a.mv.vz = 0
  }

  /** The move lets go of the feet: the legs go on with what there still is. */
  private letGo(a: Actor): void {
    const { glide } = this
    if (glide.kind === 'strike' || !glide.kind) return
    const { mv } = a
    const v = glide.speed
    const m = glide.missing(mv.vx, mv.vz)
    if (m > 0) {
      mv.vx += (glide.x / v) * m
      mv.vz += (glide.z / v) * m
    }
    glide.stop()
  }

  private carry(r: MoveRunner, me: Mover, a: Actor, stick: Stick, sprint: boolean, dt: number, d: Drive): void {
    const { glide } = this
    const { plan, frame } = me.state
    glide.step(dt, stick.x, stick.z, me.walkX, me.walkZ, sprint, plan ? frame / plan.cancel : 1)
    const { bodies } = inside(r)
    for (let i = 1; i < bodies.length; i++) {
      const b = bodies[i]
      if (b.alive) glide.mind(b.x - a.x, b.z - a.z, b.r + bodies[0].r + FLOW.gap)
    }
    const v = glide.speed
    if (v < 0.05) return
    const m = glide.missing(a.mv.vx + d.vx + (a.kx ?? 0), a.mv.vz + d.vz + (a.kz ?? 0))
    d.vx += (glide.x / v) * m
    d.vz += (glide.z / v) * m
    // (the legs run on for as long as the body does, and stand when it stands)
    if (!d.free) {
      const legs = legsAt(v)
      if (legs > me.legs) me.legs = legs
    }
  }

  /** Every frame. */
  frame(dt: number): void {
    if (this.me && (this.idle += dt) > 0.25) this.reset()
  }
}

const moverOf = (r: MoveRunner): Mover => inside(r).sides[0].f as unknown as Mover

export interface SprintCastFlow extends FeaturePlugin {
  /** for checks */
  readonly now: CastFlow | null
}

export function createSprintCastFlow(): SprintCastFlow {
  let now: CastFlow | null = null
  let offs: (() => void)[] | null = null

  /** Round everything the others have put round the same functions: what they do to the body comes first. */
  const stand = (flow: CastFlow): (() => void)[] => {
    /** This runs inside the game's own calls: what goes wrong here must not stop them. */
    const fail = (e: unknown): void => {
      flow.on = false
      console.error('claude-ref-sprint-cast-flow is switched off', e)
    }
    return [
      swap(MoveRunner.prototype, 'drive', (own) => function (this: MoveRunner, a, stick, live, dt) {
        const mine = flow.on && stick !== null
        if (mine) try {
          flow.before(this, a, dt)
        } catch (e) {
          fail(e)
        }
        const d = own.call(this, a, stick, live, dt)
        if (mine && flow.on) try {
          flow.after(this, a, stick, live, dt, d)
        } catch (e) {
          fail(e)
        }
        return d
      }),
      swap(BaseWalker.prototype, 'update', (own) => function (this: BaseWalker, dt, input) {
        const { sprint } = input
        if (flow.on) input.sprint = flow.home.step(dt, sprint && (input.moveX !== 0 || input.moveY !== 0))
        try {
          own.call(this, dt, input)
        } finally {
          input.sprint = sprint
        }
      }),
    ]
  }

  return {
    id: 'claude-ref-sprint-cast-flow',
    label: 'Run into a cast',

    mount() {
      const mine = (now = new CastFlow())
      return () => {
        mine.on = false
        for (const off of (offs ?? []).reverse()) off()
        offs = null
        if (now === mine) now = null
      }
    },

    update(_ctx, dt) {
      if (!now) return
      // (at the first frame, once every other feature has been mounted)
      offs ??= stand(now)
      now.frame(dt)
    },

    onModeChange() {
      now?.reset()
    },

    get now() {
      return now
    },
  }
}

export default createSprintCastFlow()
