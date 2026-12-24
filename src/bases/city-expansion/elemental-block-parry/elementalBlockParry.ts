// The front door: one defender's rules, body and burst tied together. The bursts of everybody go through one shared
// `ParryCounterVfx`; the parts also work on their own (`guardParryController.ts` needs no scene).
import type * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { GuardBody } from './guardBody.ts'
import { GuardParryController, type DefenceResult, type DefenderInput, type GuardCallbacks, type IncomingAttack } from './guardParryController.ts'
import { GuardStance, makeGuardPose } from './guardStance.ts'
import type { ParryCounterVfx } from './parryCounterVfx.ts'

export interface BlockParryOptions extends GuardCallbacks {
  /** the shared bursts (none: rules and body only) */
  vfx?: ParryCounterVfx | null
  /** damage that presses a guard in as far as it goes */
  heavy?: number
}

const pose = makeGuardPose()

export class ElementalBlockParry {
  readonly controller: GuardParryController
  readonly stance: GuardStance
  /** null when the body has not the game's skeleton: the rules and the bursts still work */
  readonly body: GuardBody | null
  private readonly heavy: number

  /** `root`: the fighter's own root, feet at its origin, facing +Z (a captain's `root`). */
  constructor(element: FactionId, root: THREE.Object3D | null, options: BlockParryOptions = {}) {
    const { vfx, heavy = 30, ...on } = options
    this.heavy = heavy
    this.stance = new GuardStance(element)
    this.body = root && GuardBody.of(root)
    this.controller = new GuardParryController(element, {
      ...on,
      onCounter: (b) => {
        vfx?.burst(b)
        on.onCounter?.(b)
      },
    })
  }

  setElement(element: FactionId): void {
    this.controller.element = this.stance.element = element
  }

  /** First thing in a frame, before the clip moves the body. */
  before(): void {
    this.body?.undo()
  }

  /** The rules' tick; `receive` whatever lands after it. */
  step(dt: number, me: DefenderInput): void {
    this.controller.step(dt, me)
    this.stance.step(dt, this.controller.guarding, this.controller.countering)
  }

  receive(attack: IncomingAttack): DefenceResult {
    const r = this.controller.receive(attack)
    if (r.kind === 'blocked') this.stance.blocked(attack.damage / this.heavy)
    else if (r.kind !== 'hit') this.stance.parried(this.controller.sweep)
    return r
  }

  /** Last thing in a frame, over the clip. `planted`: the feet are on the ground. */
  after(planted = true): void {
    this.body?.apply(this.stance.read(pose), planted)
  }

  /** The strike out of the counter-stance, once; null when there is none. */
  takeCounter(): ReturnType<GuardParryController['takeCounter']> {
    return this.controller.takeCounter()
  }

  /** New match, another body, or fallen: nothing is left on the bones. */
  clear(): void {
    this.body?.undo()
    this.controller.drop()
    this.stance.clear()
  }
}
