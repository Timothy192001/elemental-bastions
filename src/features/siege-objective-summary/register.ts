import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { zoneState, type InnerOrder, type InnerState, type InnerUnit } from '../../bases/siege/inner/index.ts'
import { OrdersPanel } from '../siege-minimap-orders/panel.ts'
import type { SquadMark } from '../siege-minimap-orders/rules.ts'
import type { FeaturePlugin } from '../types.ts'

type Goal = Exclude<InnerOrder, 'auto'>
const names: Record<Goal, string> = {
  'gate-court': 'Gate', plaza: 'Plaza', barracks: 'Barracks', forge: 'Forge', citadel: 'Citadel', core: 'Core',
}

// Match the street simulation's destination, even while a squad breaks off
// to fight. Guards leave a captured post for the Citadel.
function goal(s: InnerState, u: InnerUnit): Goal {
  if (u.post) return zoneState(s, u.post).taken ? 'citadel' : u.post
  if (u.order !== 'auto') return u.order
  return zoneState(s, 'plaza').taken ? 'citadel' : 'plaza'
}

// One slot per possible destination, including reserve squads that would
// otherwise fall beyond the end of the six-card strip.
class Objectives {
  private readonly slots = (Object.keys(names) as Goal[]).map<SquadMark & { count: number }>(id => ({
    id, name: names[id], men: 0, of: 0, place: '', doing: 'there', count: 0,
  }))
  private readonly visible: SquadMark[] = []

  read(s: InnerState, side: 'attacker' | 'defender', marks: readonly SquadMark[]): readonly SquadMark[] {
    const rows = this.visible
    rows.length = 0
    for (const row of this.slots) row.count = 0
    let i = 0
    for (const u of s.units) {
      if (u.side !== side || !u.soldiers) continue
      const mark = marks[i++]
      if (mark?.id !== u.id) return marks
      const id = goal(s, u)
      for (const row of this.slots) {
        if (row.id !== id) continue
        if (!row.count) {
          row.men = row.of = 0
          row.place = mark.name
          row.doing = 'there'
        }
        row.count++
        row.men += mark.men
        row.of += mark.of
        if (mark.doing === 'fighting' || row.doing === 'there') row.doing = mark.doing
        break
      }
    }
    if (i !== marks.length) return marks
    for (const row of this.slots) {
      if (!row.count) continue
      if (row.count > 1) row.place = row.count + ' squads'
      rows.push(row)
    }
    return rows
  }
}

// The capture counter is visible only inside the walls. Leave an 8px gap
// beside the 88px touch button and drop empty columns on upright phones.
const drawer = '.ebsg-root:has(.ebsg-taken:not([hidden])) .ebod-siege'
const CSS = `
@media (orientation:landscape) {
  body.ebsc-on.eb-phone.ebe-ontouch ${drawer} .ebmo { left:96px }
}
@media (orientation:portrait) and (max-width:675px) {
  ${drawer} .ebmo-squads:has(> li:nth-child(3)[hidden]) { grid-template-columns:repeat(2,minmax(0,1fr)); width:min(240px,calc(100vw - 24px)) }
  ${drawer} .ebmo-squads:has(> li:nth-child(2)[hidden]) { grid-template-columns:1fr; width:118px }
}`

const plugin: FeaturePlugin = {
  id: 'siege-objective-summary',
  label: 'Troops by objective inside the walls',
  mount(ctx) {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    const objectives = new Objectives()
    let live = true
    const squads = OrdersPanel.prototype.squads
    const show = OrdersPanel.prototype.squads = function (this: OrdersPanel, marks) {
      const match = live && marks.length && ctx.mode === 'siege' ? ctx.hook<SiegeMatch | null>('siegeMatch') : null
      const rows = match?.stage === 'inner' && match.inner && match.o.player
        ? objectives.read(match.inner, match.o.player, marks) : marks
      squads.call(this, rows)
    }
    return () => {
      live = false
      if (OrdersPanel.prototype.squads === show) OrdersPanel.prototype.squads = squads
      style.remove()
    }
  },
}

export default plugin
