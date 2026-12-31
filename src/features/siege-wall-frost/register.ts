// A wall frozen by Tide in a base siege is covered with rime instead of a sheet of white ripples. Looks only: nothing on the
// page, no rule of the siege is touched. README.md.
import * as THREE from 'three'
import { BreachVisuals } from '../../bases/siege/breach-visuals/index.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeaturePlugin } from '../types.ts'
import { frostOver } from './frost.ts'

/** The breach looks' mesh over every part of the walls. */
export const SKIN = 'breach-skin'

const plugin: FeaturePlugin = {
  id: 'siege-wall-frost',
  label: 'Rime on frozen siege walls',
  // (a siege begins behind the loading screen: the program is made there. `siege-gate-marks` copies the skin's after this,
  // so the gate has the same frost)
  mount: () => around(BreachVisuals.prototype, 'begin', (begin, on) => function (this: BreachVisuals, ...a) {
    begin.apply(this, a)
    if (!on()) return
    const skin = this.group.children.find((o) => o.name === SKIN)
    try {
      if (skin instanceof THREE.Mesh) frostOver(skin)
    } catch (e) {
      console.warn('siege-wall-frost: these walls keep the ice they had.', e)
    }
  }),
}

export default plugin
