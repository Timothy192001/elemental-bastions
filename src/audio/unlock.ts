// Getting sound allowed. A browser keeps an AudioContext silent until the person touches the page, and iPhone Safari
// is the strictest: it accepts only the END of a touch (touchend / click, not touchstart or pointerdown), and it
// takes sound away again after a phone call, Siri or a locked screen (state 'interrupted'). So every gesture is
// listened to for as long as the page lives, and a gesture on a context that runs costs nothing.

/** What unlocking needs of an AudioContext (Safari's 'interrupted' is not in TypeScript's own list). */
export interface Wakeable {
  readonly state: string
  readonly destination: AudioNode
  readonly currentTime: number
  resume(): Promise<void>
  suspend(): Promise<void>
  createBuffer(channels: number, length: number, rate: number): AudioBuffer
  createBufferSource(): AudioBufferSourceNode
}

/** The page's events, as much as is used here (a stand-in in the tests). */
export interface GesturePage {
  addEventListener(type: string, fn: () => void, options?: AddEventListenerOptions): void
  removeEventListener(type: string, fn: () => void, options?: EventListenerOptions): void
}

export const GESTURES = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown'] as const

/** The page is looked at again: a running game may have its sound back without a tap. */
export const RETURNS = ['visibilitychange', 'pageshow', 'focus'] as const

/** s a context that says it runs may stand still between two gestures before it is started anew. */
export const STUCK = 0.4

type AudioContextClass = new () => AudioContext

/** This browser's AudioContext, old Safari's prefixed one included; null where there is none. */
export function audioContextClass(): AudioContextClass | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { AudioContext?: AudioContextClass; webkitAudioContext?: AudioContextClass }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

/** Ask a sleeping context to run; call it inside a gesture. True when it runs already. */
export function wake(ctx: Wakeable): boolean {
  if (ctx.state === 'running') return true
  if (ctx.state === 'closed') return false
  // a refusal (not a real gesture, or a call still going on) is no error: the next gesture asks again
  void ctx.resume().catch(() => undefined)
  // older iPhones open up only once something has been started inside the gesture: one silent sample
  const src = ctx.createBufferSource()
  src.buffer = ctx.createBuffer(1, 1, 22050)
  src.connect(ctx.destination)
  src.start(0)
  return false
}

/** Calls `open` (make the context if there is none, and return it) on gestures until it runs, and again whenever the
 *  system has taken sound away. Returns a function that stops listening. `clock`: seconds, for the tests. */
export function unlockOnGesture(
  page: GesturePage, open: () => Wakeable | null, now: () => Wakeable | null, clock: () => number = () => performance.now() / 1000,
): () => void {
  let last: { ctx: Wakeable; audio: number; at: number } | null = null
  // iPhone Safari, back from another app, may say 'running' while its clock stands still, and stays silent for good:
  // if two gestures find the same moment on it, it is put to sleep and woken
  const stands = (ctx: Wakeable): boolean => {
    const at = clock()
    if (!last || last.ctx !== ctx || last.audio !== ctx.currentTime) {
      last = { ctx, audio: ctx.currentTime, at }
      return false
    }
    return at - last.at > STUCK
  }
  const on = (): void => {
    const had = now()
    if (had?.state === 'running') {
      if (!stands(had)) return
      last = null
      // (both are asked for inside the gesture)
      void had.suspend().catch(() => undefined)
      void had.resume().catch(() => undefined)
      return
    }
    const ctx = open()
    if (ctx) wake(ctx)
  }
  const back = (): void => {
    last = null
    // only what a gesture has opened before; if the system wants a tap first, the next one does it
    const ctx = now()
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => undefined)
  }
  // capture: the game's own buttons may stop an event before it gets back up to the page
  const how = { capture: true, passive: true }
  for (const g of GESTURES) page.addEventListener(g, on, how)
  for (const r of RETURNS) page.addEventListener(r, back, how)
  return () => {
    for (const g of GESTURES) page.removeEventListener(g, on, how)
    for (const r of RETURNS) page.removeEventListener(r, back, how)
  }
}
