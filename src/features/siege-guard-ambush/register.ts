// Ambush: a fourth order for the guard a player keeps outside the wall of a base they defend at the War Gate. Its squads leave
// the road, hide behind the ends of the ridges beside it, let the enemy walk past and fall upon their flank. The order lies in
// the Orders tray beside the guard's other three, behind More: nothing is added to the screen. README.md.
import type { FeaturePlugin } from '../types.ts'
import type { OuterGuard } from '../siege-outer-guard/siege.ts'
import { GuardTiles } from '../siege-outer-guard/tiles.ts'
import { ID, ORDER, ambushOf, teach } from './ambush.ts'

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 20c1-6 3-9 5-9s4 3 5 9M8 11V7M12 5h9M17 1l4 4-4 4M16 20h5M16 15h5"/></svg>'

export const CSS = `
/* (four in a row: the longest name, Hold Roads, gets the most room) */
.ebou-row:has(>[data-guard=ambush]){grid-template-columns:minmax(0,1.32fr) minmax(0,1fr) minmax(0,1.1fr) minmax(0,1fr);column-gap:4px}
.ebou-row>[data-guard=ambush].ebgx-wait{border-color:rgba(243,230,200,.16);background:transparent}
.ebou-row>[data-guard=ambush].ebgx-wait :is(b,small){color:#b0a68f}
body .ebod.ebod-siege .ebou-row.ebou-row>.ebgx-wait>small{display:block}
`

/** What is used of the tiles that is private there (the test says so if it changes). */
interface Tiles {
  guard: OuterGuard
  tiles: Map<string, HTMLButtonElement>
  show(): void
}

/** The guard's row makes a tile for each of its orders by itself; ours gets its picture, and says how long it needs to rest. */
export function dress(): () => void {
  const proto = GuardTiles.prototype as unknown as Tiles
  const own = proto.show
  const drawn = new WeakSet<HTMLElement>()
  const mine = function (this: Tiles): void {
    own.call(this)
    const b = this.tiles.get(ID)
    if (!b) return
    if (!drawn.has(b)) {
      drawn.add(b)
      b.innerHTML = `${ICON}<b>${ORDER.name}</b><small>${ORDER.does}</small>`
    }
    const s = this.guard.shut || this.guard.order === ID ? 0 : Math.ceil(ambushOf(this.guard).wait)
    const small = b.lastElementChild!
    const words = s ? `In ${s} s` : ORDER.does
    if (small.textContent !== words) small.textContent = words
    if (b.classList.contains('ebgx-wait') !== s > 0) b.classList.toggle('ebgx-wait')
  }
  proto.show = mine
  return () => {
    if (proto.show === mine) proto.show = own
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-guard-ambush',
  label: 'Ambush: an order for the outer guard',

  mount() {
    const forget = teach()
    const undress = dress()
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    return () => {
      style.remove()
      undress()
      forget()
    }
  },
}

export default plugin
