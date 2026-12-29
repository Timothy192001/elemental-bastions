// Which of several robes moves a body. Pure bookkeeping, nothing made in a frame.
//
// `RobeMotion` turns the coat's bones over the clip's pose, and each frame first takes back what it did the frame before: it
// knows its own numbers again. Two of them on one body do not know each other's. Each takes what the other left for the
// clip's pose and swings from there, and since no clip ever writes where a hem's bone hangs, that place walks off for good.

/** What is needed of a `RobeMotion`. */
export interface Robe {
  /** off, it moves nothing */
  enabled: boolean
  /** every bone back where the clip has it */
  reset(): void
}

/** A robe that has not moved while another was asked this many times has let go of the body (a frame asks once). */
export const SILENT = 3

interface Body {
  robe: Robe
  /** how often others have been turned down since it last moved */
  waited: number
}

export class OneRobe {
  private readonly bodies = new WeakMap<object, Body>()
  private readonly known = new WeakSet<Robe>()

  /** May `robe` move this body now? A robe that comes new to a body takes it over; the one before waits until it has gone. */
  mayMove(body: object, robe: Robe): boolean {
    const fresh = !this.known.has(robe)
    if (fresh) this.known.add(robe)
    const b = this.bodies.get(body)
    if (!b) {
      this.bodies.set(body, { robe, waited: 0 })
      return true
    }
    if (b.robe !== robe) {
      if (!fresh && b.robe.enabled && ++b.waited < SILENT) return false
      // (it takes back what it did, so that the next one begins from the clip's own pose)
      b.robe.reset()
      b.robe = robe
    }
    b.waited = 0
    return true
  }
}
