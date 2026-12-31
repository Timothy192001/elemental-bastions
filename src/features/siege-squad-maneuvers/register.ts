import type { Drawer } from '../siege-bf-lane-orders/drawer.ts'
import type { names, Action } from '../siege-bf-lane-orders/orders.ts'
import type { FeaturePlugin } from '../types.ts'

const drawers = import.meta.env
  ? import.meta.glob<{ Drawer: typeof Drawer }>('../siege-bf-lane-orders/drawer.ts', { eager: true }) : {}
const orders = import.meta.env
  ? import.meta.glob<{ names: typeof names }>('../siege-bf-lane-orders/orders.ts', { eager: true }) : {}

// Fit the squad number, maneuver and road inside the existing 44 px target.
const css = `
.ebod.eblo-on .eblo-grid button[data-ebqm-paired]{padding:0;gap:1px;line-height:12px}
.eblo-grid button[data-ebqm-paired] span{white-space:pre-line}
`

function showManeuvers(drawer: Drawer, labels: typeof names): void {
  const parties = drawer['orders'].parties
  const selected = drawer['selected']
  let common: Action | null | undefined
  for (let i = 0; i < parties.length; i++) {
    const p = parties[i]
    const tile = drawer['choices'][i + 1]
    // A detached squad can keep its road on Hold or acquire one on Charge.
    // The original paint restores the ordinary labels, including empty slots.
    if (p.id && p.lane && (p.action === 'hold' || p.action === 'charge')) {
      tile.setAttribute('data-ebqm-paired', '')
      tile.lastElementChild!.textContent = labels[p.action] + '\n' + labels[p.lane]
      tile.setAttribute('aria-label', 'Squad ' + p.number + ', ' + labels[p.action] + ', ' + labels[p.lane])
    } else tile.removeAttribute('data-ebqm-paired')

    if (!p.id || (selected && p.id !== selected)) continue
    if (common === undefined) common = p.action
    else if (common !== p.action) common = null
  }

  for (const button of drawer['grid'].querySelectorAll<HTMLElement>('[data-maneuver]')) {
    button.setAttribute('aria-pressed', String(button.dataset.maneuver === common))
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-squad-maneuvers',
  label: 'Show squad maneuvers alongside their roads',
  modes: ['siege'],
  mount() {
    const proto = drawers['../siege-bf-lane-orders/drawer.ts']?.Drawer?.prototype
    const labels = orders['../siege-bf-lane-orders/orders.ts']?.names
    if (!proto?.['paint'] || !labels || typeof document === 'undefined') return
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)

    // Paint only on selection or order changes. Do not retain a finished match.
    let current: WeakRef<Drawer> | undefined
    let live = true
    const paint = proto['paint']
    const ours = proto['paint'] = function (this: Drawer) {
      paint.call(this)
      if (!live) return
      if (typeof WeakRef !== 'undefined' && current?.deref() !== this) current = new WeakRef(this)
      showManeuvers(this, labels)
    }
    return () => {
      live = false
      if (proto['paint'] === ours) proto['paint'] = paint
      style.remove()
      const drawer = current?.deref()
      if (!drawer) return
      for (const tile of drawer['choices']) tile.removeAttribute('data-ebqm-paired')
      for (const button of drawer['grid'].querySelectorAll('[data-maneuver]')) button.removeAttribute('aria-pressed')
      drawer['paint']()
    }
  },
}

export default plugin
