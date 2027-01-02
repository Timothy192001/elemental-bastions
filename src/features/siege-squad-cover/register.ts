import { FACE } from '../../bases/integration/stage3/ground.ts'
import { MATCH } from '../../bases/integration/stage3/match.ts'
import { TROOPS } from '../../bases/integration/stage3/troops.ts'
import { isFit } from '../../bases/siege/squads/index.ts'
import type { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { onTap } from '../clean-hud-orders/tap.ts'
import type { Drawer } from '../siege-bf-lane-orders/drawer.ts'
import type { FeaturePlugin } from '../types.ts'

type Parts = { Army?: typeof Army; Drawer?: typeof Drawer; onTap?: typeof onTap }
const parts: Record<string, Parts> = import.meta.env ? import.meta.glob<Parts>([
  '../astra-siege-grand-army-tactics/army.ts', '../siege-bf-lane-orders/drawer.ts', '../clean-hud-orders/tap.ts',
], { eager: true }) : {}

// A flank can be under fire well away from the lead archer. Check the
// exposed edges of the selected squad, including archers beyond melee contact.
export function cover(army: Army, id: string): string | null {
  const m = army.match
  const squad = m.bands.get(id)?.q
  if (m.o.player !== 'attacker' || m.stage !== 'outer' || m.result
    || squad?.side !== 'attack' || !squad.members.length) return 'Select a live squad.'
  if (army.reload > 0) return 'Volley ready in ' + Math.ceil(army.reload) + 's'

  let target = -1, nearest = Infinity, fresh = false
  for (const band of m.bands.values()) {
    if (band.q.side !== 'defend' || band.onWall || band.q.broken) continue
    for (const foe of band.q.members) {
      if (!isFit(foe)) continue
      // The arrows take nearly three seconds to arrive. Prefer an
      // untouched threat over one already being cut down by friendly fire.
      const full = foe.hp >= foe.maxHp
      if (fresh && !full) continue
      const reach = band.bodies.get(foe.id)?.role === 'ranged' ? TROOPS.range : MATCH.notice
      for (const ally of squad.members) {
        if (!ally.alive || (ally.z > FACE) !== (foe.z > FACE)) continue
        const dx = foe.x - ally.x, dz = foe.z - ally.z
        const distance = dx * dx + dz * dz
        if (distance >= reach * reach || (full === fresh && distance >= nearest)) continue
        fresh = full
        nearest = distance
        target = foe.id
      }
    }
  }
  if (target < 0) return 'No ground threats nearby.'

  // Commit one normal volley, then aim it using the launch snapshot.
  // The next ordinary shot still follows the army plan.
  const why = army.fire()
  if (why !== null) return why
  for (const hit of m['pool']) {
    if (hit.id !== target) continue
    army.target = hit.id
    army.tx = hit.x
    army.ty = hit.tall * 0.72
    army.tz = hit.z
    break
  }
  return null
}

const plugin: FeaturePlugin = {
  id: 'siege-squad-cover',
  label: 'Call a covering volley for one squad',
  modes: ['siege'],
  mount() {
    const ranks = parts['../astra-siege-grand-army-tactics/army.ts']?.Army?.prototype
    const lanes = parts['../siege-bf-lane-orders/drawer.ts']?.Drawer?.prototype
    const tap = parts['../clean-hud-orders/tap.ts']?.onTap
    if (!ranks || !lanes || !tap || typeof document === 'undefined') return

    // screen spans the attacking army's lifetime. Match by identity so
    // reopening Orders or starting a rematch cannot reuse the old archers.
    let live = true
    const armies = new WeakMap<Army['match'], Army>()
    const screen = ranks.screen
    const enter = ranks.screen = function (this: Army) {
      const leave = screen.call(this)
      if (!live) return leave
      armies.set(this.match, this)
      return () => {
        armies.delete(this.match)
        leave()
      }
    }

    const tile = document.createElement('button')
    tile.type = 'button'
    tile.className = 'ebod-tile ebqf-cover'
    tile.innerHTML = '<strong>Cover</strong><span>Volley</span>'
    let current: Drawer | undefined
    let selected = '', seconds = -1
    // The same tile serves every squad. Retire onTap's first finger
    // before relabelling or detaching it, while the drawer can hear
    // the cancellation and clear its own pressed state too.
    let held = -1
    tile.addEventListener('pointerdown', e => {
      if (held < 0 && e.button === 0) held = e.pointerId
    })
    function release(e: PointerEvent) {
      if (held === e.pointerId) held = -1
    }
    tile.addEventListener('pointerup', release)
    tile.addEventListener('pointercancel', release)
    function cancelPress() {
      if (held >= 0) tile.dispatchEvent(new PointerEvent('pointercancel', { pointerId: held, bubbles: true }))
    }
    function remove() {
      cancelPress()
      current = undefined
      tile.remove()
    }

    tap(tile, () => {
      if (!live || tile.disabled || !current || !current['page'] || current['drawer'].hidden || current['selected'] !== selected) return
      const orders = current['orders']
      const army = armies.get(orders.match)
      const squad = orders.find(selected)
      if (!army || !squad) return
      const why = cover(army, selected)
      current['note'].textContent = why ?? ''
      if (!why) orders.say('Volley covering Squad ' + squad.number)
    })

    const update = lanes.update
    const tick = lanes.update = function (this: Drawer) {
      update.call(this)
      if (!live) return
      const orders = this['orders']
      const id = this['selected']
      const squad = this['page'] && id ? orders.find(id) : undefined
      const army = squad && armies.get(orders.match)
      if (!army || !squad) {
        if (current === this) remove()
        return
      }
      const wait = Math.ceil(army.reload)
      if (current === this && selected === id && seconds === wait) return
      cancelPress()
      if (current !== this) this['grid'].lastElementChild!.append(tile)
      current = this
      selected = id
      seconds = wait
      tile.disabled = wait > 0
      tile.lastElementChild!.textContent = wait ? wait + 's' : 'Volley'
      tile.setAttribute('aria-label', 'Cover Squad ' + squad.number + ' with Volley Fire' + (wait ? ' in ' + wait + 's' : ''))
    }
    const dispose = lanes.dispose
    const close = lanes.dispose = function (this: Drawer) {
      if (current === this) remove()
      dispose.call(this)
    }
    return () => {
      live = false
      remove()
      if (ranks.screen === enter) ranks.screen = screen
      if (lanes.update === tick) lanes.update = update
      if (lanes.dispose === close) lanes.dispose = dispose
    }
  },
}

export default plugin
