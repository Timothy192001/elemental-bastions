// Keeps the city open to a second visit. Several features listen to `Scene.onBeforeRender` while the city is shown, one
// wrapped round the other. The one that lets go first can be put back afterwards by one that had wrapped it (after a fight
// from the War Gate: `faction-atmosphere`, by `base-customization-props`); on the next visit it then wrapped itself, and
// the city could not be built any more. So: what came with a visit, and is there again outside the city, comes off.
import * as THREE from 'three'

type Hooks = Partial<Pick<THREE.Scene, 'onBeforeRender' | 'onAfterRender'>>
type Key = keyof Hooks
const KEYS: readonly Key[] = ['onBeforeRender', 'onAfterRender']

export class WayBack {
  /** what three.js calls while no city is shown (undefined: nothing of its own) */
  private readonly usual: Hooks = {}
  /** what was put there as the city opened */
  private readonly guest: Hooks = {}
  private readonly proto: Hooks

  constructor(proto: Hooks = THREE.Scene.prototype) {
    this.proto = proto
  }

  private own(k: Key): Hooks[Key] {
    return Object.hasOwn(this.proto, k) ? this.proto[k] : undefined
  }

  /** The city has just opened, and the features before this one have heard of it. */
  opened(): void {
    for (const k of KEYS) {
      const now = this.own(k)
      this.guest[k] = now === this.usual[k] ? undefined : now
    }
  }

  /** Every frame outside the city. Whatever else is there is somebody's own business. */
  outside(): void {
    for (const k of KEYS) {
      const now = this.own(k)
      if (!now || now !== this.guest[k]) this.usual[k] = now
      else if (this.usual[k]) this.proto[k] = this.usual[k]
      else delete this.proto[k]
    }
  }
}
