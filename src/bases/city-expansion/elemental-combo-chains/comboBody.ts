// Shows a chain on a fighter's body: the strike's recorded clip on the chain's own clock, laid into `CaptainState.bend`
// (the way every bending move is shown), so the game's blends, planted feet, cloth and living arms all go on working.
// Call `update` once a tick after the chain has stepped and before the body's own update.
import * as THREE from 'three'
import type { Captain, CaptainState } from '../../../game/captain.ts'
import { rootStep } from '../../../game/motion-clip.ts'
import { strikePlan, strikeTime, type StrikePlan } from '../../../game/motion-drive.ts'
import type { MotionClip, MotionLibrary } from '../../../game/motion-types.ts'
import type { ChainStrike } from './comboChains.ts'
import type { ComboChain } from './comboStateMachine.ts'

/** What of a library a chain needs. */
type Clips = Pick<MotionLibrary, 'named'>

/** The clip a strike plays and how it is fitted to the strike's time; null when the library has neither of its two. */
export function planStrike(lib: Clips, s: ChainStrike): { name: string; clip: MotionClip; plan: StrikePlan } | null {
  const own = lib.named(s.clip)
  const clip = own ?? lib.named(s.orElse)
  if (!clip) return null
  // the blow by its name; a stand-in clip has no such mark, only the moment it reaches furthest
  const at = clip.fx.find((e) => e.name === s.mark)?.t ?? clip.strike
  return { name: own ? s.clip : s.orElse, clip, plan: strikePlan(at, clip.clip.duration, s.hitAt, s.dur) }
}

let serials = 0

export class ComboBody {
  /** how far the strike carried the fighter this tick, in the way they faced (m): left, and ahead. The host moves them. */
  readonly step = { left: 0, ahead: 0 }

  private readonly show = { clip: '', t: 0, serial: 0, lift: 0, legs: 0 }
  private playing: ReturnType<typeof planStrike> = null
  private last = -1
  private lib: Clips | null = null
  private readonly travel = [0, 0, 0, 0]

  constructor(private readonly captain: Pick<Captain, 'animator' | 'root'>, private readonly state: CaptainState) {}

  /** The body has the motion library's clips: without them nothing is shown (rules and effects still run). */
  get ready(): boolean {
    return !!this.captain.animator.motion
  }

  update(chain: ComboChain): void {
    this.step.left = this.step.ahead = 0
    const lib = this.captain.animator.motion?.body.lib ?? null
    const s = chain.strike
    if (!lib || !s || !chain.striking) return this.release()
    const fresh = chain.serial !== this.last
    // (a pack that arrives in the middle of a match brings better clips: they are taken up with the next strike)
    if (fresh || this.lib !== lib) {
      this.lib = lib
      this.last = chain.serial
      this.playing = planStrike(lib, s)
      this.show.serial = ++serials
      if (this.playing) {
        this.show.clip = this.playing.name
        this.show.t = this.playing.plan.from
      }
    }
    if (!this.playing) return this.release()
    const was = this.show.t
    this.show.t = strikeTime(this.playing.plan, chain.time)
    if (this.show.t > was) {
      rootStep(this.travel, this.playing.clip.clip, was, this.show.t)
      this.step.left = this.travel[0]
      this.step.ahead = this.travel[2]
    }
    this.state.bend = this.show
  }

  /** Give the body back (the strike is over, or something else needs it). */
  release(): void {
    if (this.state.bend === this.show) this.state.bend = null
    this.step.left = this.step.ahead = 0
    this.playing = null
    this.last = -1
  }

  /** Where the striking hand or foot is, in the world: for the finisher, a trail, a sound. False if the body has no such bone. */
  limb(name: ChainStrike['limb'], out: THREE.Vector3): boolean {
    const bone = this.captain.root.getObjectByName(name)
    if (!bone) return false
    bone.updateWorldMatrix(true, false)
    out.setFromMatrixPosition(bone.matrixWorld)
    return true
  }
}
