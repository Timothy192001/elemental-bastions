// City paving detail: cracks, wear, packed earth and soft contact shade on the walkable city's floors. No controls.
// See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'
import type { WornFloor } from './floor.ts'

let floor: WornFloor | null = null

const plugin: FeaturePlugin & { readonly floor: WornFloor | null } = {
  id: 'city-paving-stone-detail',
  label: 'City paving stone detail',

  mount() {
    // Every walkable city is met as it is built: before its shaders are compiled, so nothing is compiled twice. Features
    // mounted earlier have wrapped `build` too and have dressed the floors by the time theirs returns.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const prepare: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = import('./floor.ts').then(async (m) => ({ m, detail: await m.paintFor(this) })).catch((e) => {
        console.warn('city paving detail', e)
        return null
      })
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      if (whole && made && live && this.scene.children.length) {
        floor?.dispose()
        try {
          const mine: WornFloor = (floor = new made.m.WornFloor(this, made.detail, () => {
            if (floor === mine) floor = null
          }))
        } catch (e) {
          // (the city opens with its plain floors)
          console.warn('city paving detail', e)
        }
      }
      return whole
    }
    proto.build = prepare
    return () => {
      live = false
      if (proto.build === prepare) proto.build = build
      floor?.dispose()
    }
  },

  /** The floor being walked on, for checks. */
  get floor() {
    return floor
  },
}

export default plugin
