// Elemental guard and parry: a blow caught on a guard sends a ripple over a shield of the defender's faction, one caught
// just in time throws sparks and leaves whoever struck open for a moment. One-on-one matches and the raid on the walkable
// city ("Defend"). No button, nothing on the page. See README.md.
import type * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { MatchGuards } from './match.ts'
import { RaidGuards, raidOf } from './raid.ts'
import { tierFrom } from './rules.ts'
import { Show } from './show.ts'

interface Running { readonly fight: MatchGuards | RaidGuards; readonly show: Show }

let on: Running | null = null
let live = false

function end(): void {
  on?.show.dispose()
  on = null
}

function find(ctx: FeatureContext): Running | null {
  const raid = raidOf(ctx)
  if (raid) {
    let top: THREE.Object3D = raid.group
    while (top.parent) top = top.parent
    const city = ctx.hook<{ faction: FactionId; quality?: string }>('cityInfo')
    const show = new Show(top, tierFrom(city.quality))
    return { fight: new RaidGuards(ctx, raid, city.faction, show), show }
  }
  let show: Show | null = null
  const fight = MatchGuards.find(ctx, () => (show = new Show(ctx.scene, tierFrom(ctx.hook<{ tier: string }>('perfInfo').tier))))
  return fight && show && { fight, show }
}

const plugin: FeaturePlugin & { readonly now: Show | null } = {
  id: 'elemental-guard-parry',
  label: 'Elemental guard and parry',

  mount() {
    live = true
    return () => {
      live = false
      end()
    }
  },

  update(ctx, dt) {
    if (!live || !(on ??= find(ctx))) return
    if (!on.fight.update(dt)) end()
  },

  onModeChange() {
    end()
  },

  /** What is shown now, for tests. */
  get now() {
    return on?.show ?? null
  },
}

export default plugin
