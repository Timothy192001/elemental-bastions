import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Army } from './army.ts'
import type { Equipment } from './equipment.ts'
import type { Drawer } from './drawer.ts'

let army: Army | null = null
let gear: Equipment | null = null
let drawer: Drawer | null = null
let unscreen: (() => void) | null = null
let seen = false
let wait = 0

function leave(): void {
  if (army) army.afterStep = null
  unscreen?.()
  unscreen = null
  drawer?.dispose()
  gear?.dispose()
  army = gear = drawer = null
  seen = false
  wait = 0
}

const plugin: FeaturePlugin = {
  id: 'astra-siege-grand-army-tactics',
  label: 'Grand army and siege tactics',
  mount(ctx) {
    const settings = onSettingsChange(s => { if (army) army.still = s.reduceMotion })
    const stop = joinSieges(m => {
      leave()
      if (m.o.player !== 'attacker') return null
      const s = getSettings()
      const quality = s.quality === 'auto' ? ctx.hook<{ tier: 'high' | 'medium' | 'low' }>('perfInfo').tier : s.quality
      const mine = army = new Army(m, quality)
      mine.still = s.reduceMotion
      unscreen = mine.screen()
      void import('./equipment.ts').then(({ Equipment }) => {
        if (mine !== army) return
        const kit = gear = new Equipment(mine)
        mine.afterStep = () => kit.update()
        kit.update()
        ctx.scene.add(kit.group)
      }).catch(error => console.warn('Siege equipment unavailable', error))
      return mine
    })
    return () => {
      settings()
      stop()
      leave()
    }
  },
  update(ctx, dt) {
    if (!army) return
    const m = ctx.mode === 'siege' && ctx.phase !== 'menu' ? ctx.hook<SiegeMatch | null>('siegeMatch') : null
    if (m !== army.match) {
      if (seen) leave()
      return
    }
    seen = true
    if (gear && !gear.group.visible && m.stage === 'outer') gear.update()
    if (drawer) drawer.update()
    else if (m.stage === 'outer' && (wait -= dt) <= 0) {
      wait = 0.25
      const root = document.querySelector<HTMLElement>('.ebod-siege')
      if (!root) return
      const mine = army
      wait = Infinity
      void import('./drawer.ts').then(({ Drawer }) => {
        if (mine !== army) return
        if (root.isConnected) drawer = new Drawer(root, mine)
        else wait = 0
      }).catch(error => console.warn('Siege tactics unavailable', error))
    }
  },
}

export default plugin
