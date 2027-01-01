import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import type { Drawer } from '../siege-bf-lane-orders/drawer.ts'
import type { Party } from '../siege-bf-lane-orders/orders.ts'
import type { FeaturePlugin } from '../types.ts'

const drawers = import.meta.env
  ? import.meta.glob<{ Drawer: typeof Drawer }>('../siege-bf-lane-orders/drawer.ts', { eager: true }) : {}

// Hold, Retreat and a plan forming up all use regroup. Their choice of
// meeting points is only available while the command is being issued.
function gathering(m: SiegeMatch): string {
  const { rally } = m.commander.ground
  if (!rally?.length) return 'Hold'
  const points = m.ground.field.waypoints
  if (rally.every(id => points.some(p => p.id === id && p.kind === 'muster'))) return 'Retreat'
  if (rally.length === 1) {
    switch (m.commander.nodes.get(rally[0])?.lane) {
      case 'left': return 'Form\nLeft'
      case 'right': return 'Form\nRight'
      case 'center': return 'Form\nCenter'
    }
  }
  return 'Regroup'
}

// A lane selected here already has its own caption. For the army's
// orders read each squad's actual target, including a split Charge.
function objective(m: SiegeMatch, p: Party, groups: WeakMap<CommandRequest, string>): string {
  if (!p.id || p.lane || (p.action && p.action !== 'charge')) return ''
  const order = m.commander.orders.get(p.id)
  if (!order) return ''
  const { command, target } = order
  if (!command) return m['told'].get(p.id)?.command === 'regroup' ? 'Hold' : ''
  switch (command) {
    case 'regroup': {
      const request = m['told'].get(p.id)
      return (request && groups.get(request)) ?? 'Regroup'
    }
    case 'follow-hero': return 'Rally'
    case 'focus-turrets': return 'Turret'
    case 'flank-left': return 'Flank\nLeft'
    case 'flank-right': return 'Flank\nRight'
  }
  const { lanes } = m.ground.field
  const shield = command === 'shield-march'
  if (target?.id === lanes.left.goal) return shield ? 'Shield\nLeft' : 'Charge\nLeft'
  if (target?.id === lanes.right.goal) return shield ? 'Shield\nRight' : 'Charge\nRight'
  if (target?.id === lanes.center.goal) return shield ? 'Shield\nGate' : 'Charge\nGate'
  return shield ? 'Shield' : 'Charge'
}

const plugin: FeaturePlugin = {
  id: 'siege-squad-objectives',
  label: 'Show army orders on squad selectors',
  mount() {
    const proto = drawers['../siege-bf-lane-orders/drawer.ts']?.Drawer?.prototype
    if (!proto?.['paint'] || typeof document === 'undefined') return
    const style = document.createElement('style')
    style.textContent = `
.ebod.eblo-on .eblo-grid button[data-ebsq-order]{gap:1px;padding:0;line-height:12px}
.eblo-grid [data-ebsq-order] span{white-space:pre-line}
`
    document.head.append(style)
    let live = true
    const groups = new WeakMap<CommandRequest, string>()
    const command = SiegeMatch.prototype.command
    const observe = SiegeMatch.prototype.command = function (this: SiegeMatch, request) {
      const result = command.call(this, request)
      if (live && result.ok && request.command === 'regroup' && this.stage === 'outer' && this.o.player === 'attacker') {
        groups.set(request, gathering(this))
      }
      return result
    }

    let current: WeakRef<Drawer> | undefined
    const shown: string[] = []
    const paint = proto['paint']
    const label = proto['paint'] = function (this: Drawer) {
      paint.call(this)
      if (!live) return
      if (typeof WeakRef !== 'undefined' && current?.deref() !== this) current = new WeakRef(this)
      const { match, parties } = this['orders']
      for (let i = 0; i < parties.length; i++) {
        const p = parties[i]
        const tile = this['choices'][i + 1]
        const text = shown[i] = objective(match, p, groups)
        tile.toggleAttribute('data-ebsq-order', !!text)
        if (!text) continue
        tile.lastElementChild!.textContent = text
        tile.setAttribute('aria-label', 'Squad ' + p.number + ', ' + text.replace('\n', ' '))
      }
    }

    // Battle plans can move from gathering to striking without changing
    // the drawer's roster revision. Only repaint on a visible change.
    const update = proto.update
    const tick = proto.update = function (this: Drawer) {
      update.call(this)
      if (!live || !this['page']) return
      const { match, parties } = this['orders']
      for (let i = 0; i < parties.length; i++) {
        if (shown[i] !== objective(match, parties[i], groups)) {
          this['paint']()
          break
        }
      }
    }
    return () => {
      live = false
      if (SiegeMatch.prototype.command === observe) SiegeMatch.prototype.command = command
      if (proto['paint'] === label) proto['paint'] = paint
      if (proto.update === tick) proto.update = update
      style.remove()
      const drawer = current?.deref()
      if (drawer) {
        for (const tile of drawer['choices']) tile.removeAttribute('data-ebsq-order')
        drawer['paint']()
      }
    }
  },
}

export default plugin
