import type { Drawer } from '../siege-bf-lane-orders/drawer.ts'
import type { FeaturePlugin } from '../types.ts'

const drawers = import.meta.env
  ? import.meta.glob<{ Drawer: typeof Drawer }>('../siege-bf-lane-orders/drawer.ts', { eager: true }) : {}
const lost = 'Squad lost · Choose a squad or All'

function guard(drawer: Drawer) {
  const grid = drawer['grid']
  const commands = grid.querySelectorAll<HTMLButtonElement>('[data-lane], [data-maneuver]')
  const held = new Map<number, string>()
  const disabled = new Set<HTMLButtonElement>()

  // A vacant slot and All both have an empty id. A reserve can also take
  // over a numbered button between a finger landing and lifting.
  function target(e: PointerEvent): HTMLButtonElement | null {
    return (e.target as Element).closest('button[data-squad], button[data-lane], button[data-maneuver]')
  }

  function down(e: PointerEvent): void {
    const tile = target(e)
    if (tile && !tile.disabled && e.button === 0) held.set(e.pointerId, tile.dataset.squad ?? drawer['selected'])
  }

  function cancel(e: PointerEvent): void {
    held.delete(e.pointerId)
  }

  function up(e: PointerEvent): void {
    const tile = target(e)
    const id = held.get(e.pointerId)
    held.delete(e.pointerId)
    if (!tile) return
    if (drawer['page'] && !drawer['drawer'].hidden && !tile.disabled &&
        id === (tile.dataset.squad ?? drawer['selected'])) return

    // onTap listens to raw pointer events even on disabled buttons. Let
    // both it and the enclosing tray release this finger without acting.
    e.stopPropagation()
    tile.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, bubbles: true }))
  }

  grid.addEventListener('pointerdown', down, true)
  grid.addEventListener('pointerup', up, true)
  grid.addEventListener('pointercancel', cancel, true)

  function restore(): void {
    for (const tile of disabled) tile.disabled = false
    disabled.clear()
    if (drawer['note'].textContent === lost) drawer['note'].textContent = ''
  }

  return {
    refresh() {
      const selected = drawer['selected']
      if (!selected || drawer['orders'].find(selected)) return restore()
      // Keep the old id so shortcuts cannot silently expand to the army.
      for (const tile of commands) {
        if (tile.disabled) continue
        tile.disabled = true
        disabled.add(tile)
      }
      drawer['note'].textContent = lost
    },
    dispose() {
      grid.removeEventListener('pointerdown', down, true)
      grid.removeEventListener('pointerup', up, true)
      grid.removeEventListener('pointercancel', cancel, true)
      restore()
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-squad-selection',
  label: 'Keep Siege taps on the chosen squad',
  modes: ['siege'],
  mount() {
    const proto = drawers['../siege-bf-lane-orders/drawer.ts']?.Drawer?.prototype
    if (!proto?.['paint']) return
    const guards = new Map<Drawer, ReturnType<typeof guard>>()
    let live = true
    const paint = proto['paint']
    const show = proto['paint'] = function (this: Drawer) {
      paint.call(this)
      if (!live) return
      let view = guards.get(this)
      if (!view) guards.set(this, view = guard(this))
      view.refresh()
    }
    const dispose = proto.dispose
    const close = proto.dispose = function (this: Drawer) {
      guards.get(this)?.dispose()
      guards.delete(this)
      dispose.call(this)
    }
    return () => {
      live = false
      if (proto['paint'] === show) proto['paint'] = paint
      if (proto.dispose === close) proto.dispose = dispose
      for (const view of guards.values()) view.dispose()
      guards.clear()
    }
  },
}

export default plugin
