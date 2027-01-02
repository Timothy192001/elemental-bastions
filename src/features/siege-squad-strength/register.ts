import type { Drawer } from '../siege-bf-lane-orders/drawer.ts'
import type { OrdersPanel } from '../siege-minimap-orders/panel.ts'
import type { DOING, SquadMark } from '../siege-minimap-orders/rules.ts'
import type { FeaturePlugin } from '../types.ts'

const drawers = import.meta.env
  ? import.meta.glob<{ Drawer: typeof Drawer }>('../siege-bf-lane-orders/drawer.ts', { eager: true }) : {}
const panels = import.meta.env
  ? import.meta.glob<{ OrdersPanel?: typeof OrdersPanel; DOING?: typeof DOING }>(
    ['../siege-minimap-orders/panel.ts', '../siege-minimap-orders/rules.ts'], { eager: true }) : {}
const states = panels['../siege-minimap-orders/rules.ts']?.DOING

// Only replace the duplicate strip on the phone's lane page. Keep the
// breach warning and leave room for two lines of orders, e.g. Hold / Left.
const page = 'body.eb-phone .ebod-siege.eblo-on.eblo-page.ebqv-ready:not(.ebho-2)'
const css = `
${page} .ebmo-squads { display:none }
${page} .eblo-grid button[data-ebqv-count] {
  display:grid; grid-template-columns:auto auto; gap:1px 4px; padding:0;
  align-content:center; justify-content:center; font-size:11px; line-height:12px
}
${page} [data-ebqv-count] strong { color:#ffdf9c }
${page} [data-ebqv-count]::after {
  content:attr(data-ebqv-count); font-size:11px; font-variant-numeric:tabular-nums; color:#faf1d9
}
${page} [data-ebqv-count] span { grid-column:1/-1; grid-row:2; white-space:pre-line }
${page} [data-ebqv-state] span::after {
  content:""; display:inline-block; margin-left:3px; width:7px; height:7px; border-radius:50%; background:#8fd48a
}
${page} [data-ebqv-state=moving] span::after {
  background:#ffc24f; border-radius:0; clip-path:polygon(0 0,100% 50%,0 100%)
}
${page} [data-ebqv-state=fighting] span::after {
  background:#ff8a5c; border-radius:0; clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)
}
${page} [data-ebqv-state=back] span::after {
  background:none; box-shadow:inset 0 0 0 2px #ff8a70
}
`

function clear(tile: HTMLElement): void {
  if (!tile.hasAttribute('data-ebqv-count')) return
  tile.removeAttribute('data-ebqv-count')
  tile.removeAttribute('data-ebqv-state')
  tile.removeAttribute('aria-description')
}

function refresh(root: HTMLElement, marks: readonly SquadMark[]): void {
  if (!states) return
  const tiles = root.querySelectorAll<HTMLElement>('.eblo-grid button[data-squad]')
  let shown = 0, complete = true
  for (const tile of tiles) {
    // Reserves fill vacant slots. The strip still lists them in arrival order.
    const id = tile.dataset.squad
    const row = id && marks.find(m => m.id === id)
    if (!row) {
      if (id) complete = false
      clear(tile)
      continue
    }
    shown++
    const description = row.men + ' of ' + row.of + ', ' + states[row.doing] + ', ' + row.place
    if (tile.getAttribute('aria-description') === description) continue
    tile.setAttribute('data-ebqv-count', row.men + '/' + row.of)
    tile.setAttribute('data-ebqv-state', row.doing)
    tile.setAttribute('aria-description', description)
  }
  // Keep the full strip during roster changes or if more squads are in play.
  root.classList.toggle('ebqv-ready', complete && shown > 0 && shown === marks.length)
}

const plugin: FeaturePlugin = {
  id: 'siege-squad-strength',
  label: 'See live squad strength where you choose a lane',
  modes: ['siege'],
  mount() {
    const panel = panels['../siege-minimap-orders/panel.ts']?.OrdersPanel?.prototype
    const drawer = drawers['../siege-bf-lane-orders/drawer.ts']?.Drawer?.prototype
    if (!panel?.squads || !drawer?.['paint'] || typeof document === 'undefined') return
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    let live = true
    const latest = new WeakMap<HTMLElement, readonly SquadMark[]>()
    const squads = panel.squads
    const show = panel.squads = function (this: OrdersPanel, marks) {
      squads.call(this, marks)
      const root = this.drawer
      if (!live || !root.classList.contains('eblo-on') || !document.body.classList.contains('eb-phone')) return
      latest.set(root, marks)
      if (root.classList.contains('eblo-page')) refresh(root, marks)
    }
    // Opening the page and changing slots both repaint between status samples.
    const paint = drawer['paint']
    const pick = drawer['paint'] = function (this: Drawer) {
      paint.call(this)
      const marks = live && latest.get(this.root)
      if (marks) refresh(this.root, marks)
    }
    return () => {
      live = false
      if (panel.squads === show) panel.squads = squads
      if (drawer['paint'] === pick) drawer['paint'] = paint
      style.remove()
      for (const root of document.querySelectorAll<HTMLElement>('.ebod-siege')) refresh(root, [])
    }
  },
}

export default plugin
