// OV-85: sculpted gates of stone and bronze, one a faction, round the three daylight arenas, with a pair of landmarks before
// each. Nothing on the page, nothing to press. See README.md.
import { currentMap } from '../../game/maps.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ArenaGates } from './gates.ts'
import { MODES } from './plan.ts'

let gates: ArenaGates | null = null
let live = false

function end(): void {
  gates?.dispose()
  gates = null
}

const plugin: FeaturePlugin & { readonly gates: ArenaGates | null } = {
  id: 'ov85-faction-gate-arches',
  label: 'Sculpted arena gates',
  modes: MODES,

  mount() {
    live = true
    return () => {
      live = false
      end()
    }
  },

  // From the first frame of a match, behind its loading screen, where shaders are made; to the last of its end screen.
  update(ctx: FeatureContext) {
    if (!live) return
    if (ctx.phase === 'menu' || !(MODES as readonly string[]).includes(ctx.mode)) return end()
    const map = currentMap()
    if (gates?.map === map.id) return
    end()
    gates = new ArenaGates(ctx.scene, map, ctx.hook<{ tier: string } | null>('perfInfo')?.tier === 'low')
  },

  onModeChange: end,

  /** What stands now, for checks. */
  get gates() {
    return gates
  },
}

export default plugin
