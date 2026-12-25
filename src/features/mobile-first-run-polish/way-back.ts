// The way back into the base when it went away in the middle of something: the player left while it still loaded, or the
// phone took the page's picture (its WebGL context), as it may at any time, most of all while another app is looked at.
// Two things used to stay behind until the page was reloaded:
//  - a listener on every scene's drawing, put back after its owner had let go: on the next visit it was wrapped round
//    itself, and the city could not be built ("Maximum call stack size exceeded")
//  - a question of the War Gate's that nobody could answer any more: the gate waited for it and never opened again
import * as THREE from 'three'

type Hook = THREE.Scene['onBeforeRender']
type Hooks = Partial<Record<'onBeforeRender' | 'onAfterRender', Hook>>
const KEYS = ['onBeforeRender', 'onAfterRender'] as const

/** Remembers how three.js was outside the base, and sees to it that a visit leaves nothing that breaks the next one. */
export class DrawHooks {
  private readonly proto: Hooks
  /** as it is while no base is shown (undefined: nothing of its own) */
  private readonly usual: Hooks = {}
  /** what was put up as the base opened: the first of the visit's, the others are wrapped round it */
  private readonly opener: Hooks = {}
  /** a visit is on, or has just ended */
  private visit = false

  constructor(proto: Hooks = THREE.Scene.prototype) {
    this.proto = proto
  }

  private now(k: (typeof KEYS)[number]): Hook | undefined {
    return Object.hasOwn(this.proto, k) ? this.proto[k] : undefined
  }

  /** The base has just opened, and the features before this one have heard of it. */
  opened(): void {
    this.visit = true
    for (const k of KEYS) {
      const now = this.now(k)
      this.opener[k] = now === this.usual[k] ? undefined : now
    }
  }

  /** Every frame outside. What is there in the first one came with the visit; later on it is somebody's own business. */
  outside(): void {
    const ended = this.visit
    this.visit = false
    for (const k of KEYS) {
      const now = this.now(k)
      const usual = this.usual[k]
      if (now === usual) continue
      if (now && now === this.opener[k]) {
        // its owner has let go of it: nobody counts on it any more
        if (usual) this.proto[k] = usual
        else delete this.proto[k]
      } else if (now && ended) {
        // one that was wrapped round it. Its owner still counts on being called here on the next visit, so it stays,
        // but it may not come round to itself
        this.usual[k] = this.proto[k] = once(now, usual)
      } else this.usual[k] = now
    }
  }
}

/** `hook`, which may have kept another that wraps this one by now: then `usual` is called and it ends there. */
function once(hook: Hook, usual: Hook | undefined): Hook {
  let within = false
  let reached = false
  return function (this: THREE.Scene, ...args: Parameters<Hook>) {
    if (within) {
      reached = true
      usual?.apply(this, args)
      return
    }
    within = true
    reached = false
    try {
      hook.apply(this, args)
    } finally {
      within = false
    }
    // (let go of, it leads nowhere: what was there before the visit is still owed its turn)
    if (!reached) usual?.apply(this, args)
  }
}

/** "Not now" for the War Gate's question if it went off the page with its city. (Its own button: it tells its owner.) */
export function answerLost(city: Pick<HTMLElement, 'isConnected' | 'querySelector'> | null): boolean {
  const no = city && !city.isConnected ? city.querySelector<HTMLElement>('.ebga-gate .ebga-x') : null
  no?.click()
  return !!no
}
