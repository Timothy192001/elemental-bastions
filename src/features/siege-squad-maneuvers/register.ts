import { cooldownLeft, type CommandId } from '../../bases/siege/commands/index.ts'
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
.eblo-grid [data-ebqm-wait] span{display:none}
.eblo-grid [data-ebqm-wait]::after{content:attr(data-ebqm-wait);color:#ffda91;font-size:11px;font-variant-numeric:tabular-nums}
`

// Mirror Orders.give. A detached Charge shares Gate's timer, whereas
// charging with several squads uses Scatter. Center and Hold both regroup.
const commands: Record<Action, CommandId> = {
  left: 'flank-left', right: 'flank-right', center: 'regroup', gate: 'attack-wall',
  hold: 'regroup', rally: 'follow-hero', charge: 'attack-wall',
}

class Timers {
  private readonly ids: string[] = []
  private readonly tiles: { button: HTMLElement; action: Action; seconds: number }[]
  private clock = -1

  constructor(drawer: Drawer) {
    const actions = drawer['grid'].querySelectorAll<HTMLElement>('[data-maneuver]')
    this.tiles = [...drawer['lanes'], ...actions].map(button => ({
      button, action: (button.dataset.lane ?? button.dataset.maneuver) as Action, seconds: 0,
    }))
  }

  refresh(drawer: Drawer, paint = false): void {
    const { commander, scene } = drawer['orders'].match
    if (!paint && this.clock === commander.clock) return
    this.clock = commander.clock
    const selected = drawer['selected']
    let count = 0
    for (let i = 0; i < scene.squads.length; i++) {
      const squad = scene.squads[i]
      if (squad.soldiers > 0 && (!selected || selected === squad.id)) this.ids[count++] = squad.id
    }
    if (this.ids.length !== count) this.ids.length = count
    for (let i = 0; i < this.tiles.length; i++) {
      const tile = this.tiles[i]
      const id = tile.action === 'charge' && !selected && scene.squads.length > 1 ? 'scatter' : commands[tile.action]
      const wait = cooldownLeft(commander, id, this.ids)
      // Subtracting match times can leave a 3 s wait just above 3.
      // Keep the final fraction visible until the command is available.
      const seconds = wait > 0 ? Math.max(1, Math.ceil(wait - 1e-9)) : 0
      if (tile.seconds === seconds) continue
      tile.seconds = seconds
      if (seconds) {
        tile.button.setAttribute('data-ebqm-wait', seconds + 's')
        tile.button.setAttribute('aria-description', 'Ready in ' + seconds + 's')
      } else this.clear(tile.button)
    }
    // A refused tap writes a fixed estimate. The tile now counts it down.
    if (paint && /^Ready in [0-9]+s$/.test(drawer['note'].textContent ?? '')) drawer['note'].textContent = ''
  }

  private clear(button: HTMLElement): void {
    button.removeAttribute('data-ebqm-wait')
    button.removeAttribute('aria-description')
  }

  dispose(): void {
    for (const tile of this.tiles) if (tile.seconds) this.clear(tile.button)
  }
}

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

    // Cache the buttons on first open. Only the visible page needs clock updates.
    const timers = new WeakMap<Drawer, Timers>()
    let current: WeakRef<Drawer> | undefined
    let live = true
    const paint = proto['paint']
    const ours = proto['paint'] = function (this: Drawer) {
      paint.call(this)
      if (!live) return
      if (typeof WeakRef !== 'undefined' && current?.deref() !== this) current = new WeakRef(this)
      showManeuvers(this, labels)
      let view = timers.get(this)
      if (!view) timers.set(this, view = new Timers(this))
      view.refresh(this, true)
    }
    const update = proto.update
    const tick = proto.update = function (this: Drawer) {
      update.call(this)
      if (live && this['page']) timers.get(this)?.refresh(this)
    }
    return () => {
      live = false
      if (proto['paint'] === ours) proto['paint'] = paint
      if (proto.update === tick) proto.update = update
      style.remove()
      const drawer = current?.deref()
      if (!drawer) return
      timers.get(drawer)?.dispose()
      for (const tile of drawer['choices']) tile.removeAttribute('data-ebqm-paired')
      for (const button of drawer['grid'].querySelectorAll('[data-maneuver]')) button.removeAttribute('aria-pressed')
      drawer['paint']()
    }
  },
}

export default plugin
