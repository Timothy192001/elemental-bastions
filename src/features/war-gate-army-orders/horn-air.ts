// The one AudioContext all horns of a raid sound in. A feature cannot reach the game's mixer, and each horn had a context
// and a set of listeners of its own: three at once in one raid, where a phone allows few and runs a thread for each. Made
// at a tap, closed when the last horn has gone.
import { audioContextClass, unlockOnGesture, type GesturePage } from '../../audio/unlock.ts'

interface Air {
  ctx: AudioContext | null
  horns: number
  deaf: () => void
}
const airs = new Map<GesturePage, Air>()

function airOf(page: GesturePage): Air {
  let air = airs.get(page)
  if (!air) {
    const mine: Air = (air = { ctx: null, horns: 0, deaf: () => undefined })
    const open = (): AudioContext | null => {
      const Ctx = audioContextClass()
      if (!mine.ctx && Ctx) mine.ctx = new Ctx()
      return mine.ctx
    }
    mine.deaf = unlockOnGesture(page, open, () => mine.ctx)
    airs.set(page, mine)
  }
  return air
}

/** One horn's share of it. */
export class HornAir {
  private readonly page: GesturePage
  private air: Air | null

  constructor(page: GesturePage) {
    this.page = page
    this.air = airOf(page)
    this.air.horns++
  }

  /** Null: no tap yet, no sound here, or left already. */
  get ctx(): AudioContext | null {
    return this.air?.ctx ?? null
  }

  /** What this horn still has connected is its own to take away. */
  leave(): void {
    const { air } = this
    this.air = null
    if (!air || --air.horns > 0) return
    airs.delete(this.page)
    air.deaf()
    if (air.ctx && air.ctx.state !== 'closed') void air.ctx.close().catch(() => undefined)
  }
}
