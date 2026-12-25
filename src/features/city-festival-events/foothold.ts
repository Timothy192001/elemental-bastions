// The festival as the city's walker finds it: solid, and with a prompt at the chest. The city tells its walker anew what
// stands about whenever that changes, and other features add to it, each in their own way. So nothing is wrapped here: once a
// frame it is seen whether the walker's lists are still the ones we added to, and if not we are added again.
import { buildShapes, type BaseCollider, type BaseWalker, type InteractionPoint, type Shape } from '../../bases/walker/index.ts'

export const ZONE = 'festival-chest'

export class Foothold {
  readonly walker: BaseWalker
  private mine: readonly Shape[] = []
  private point: InteractionPoint | null = null
  private shapes: readonly Shape[] | null = null
  private points: readonly InteractionPoint[] | null = null

  constructor(walker: BaseWalker) {
    this.walker = walker
  }

  /** What stands there without us, if that may have changed since the last `put`; else null. */
  changed(): readonly Shape[] | null {
    return this.walker['shapes'] === this.shapes ? null : this.others()
  }

  others(): readonly Shape[] {
    const { mine } = this
    return mine.length ? this.walker['shapes'].filter((s) => !mine.includes(s)) : this.walker['shapes']
  }

  /** Everybody else's prompts. */
  prompts(): readonly InteractionPoint[] {
    return this.walker.interactions['points'].filter((p) => p.zoneId !== ZONE)
  }

  /** `solids` in place of the last ones; without them the same again. */
  put(solids?: readonly BaseCollider[]): void {
    const others = this.others()
    if (solids) this.mine = buildShapes(solids)
    this.shapes = this.walker['shapes'] = [...this.mine, ...others]
  }

  /** Once a frame: the prompt as it should be, or none. */
  offer(point: InteractionPoint | null): void {
    const i = this.walker.interactions
    if (i['points'] === this.points && point === this.point) return
    this.point = point
    this.points = i['points'] = [...this.prompts(), ...(point ? [point] : [])]
  }

  end(): void {
    this.walker['shapes'] = [...this.others()]
    this.walker.interactions['points'] = this.prompts()
    this.mine = []
  }
}
